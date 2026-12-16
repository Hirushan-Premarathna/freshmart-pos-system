import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';

export interface ReconciliationDiscrepancy {
  domain: 'stock' | 'supplier_payable' | 'customer_credit' | 'customer_loyalty';
  entityId: string;
  branchId?: string;
  cachedValue: string;
  ledgerSum: string;
}

export interface TenantReconciliationReport {
  tenantId: string;
  checkedAt: string;
  healthy: boolean;
  discrepancies: ReconciliationDiscrepancy[];
}

/**
 * Commercial Accounting & Stock Integrity Verifier.
 * Cross-checks every materialized/cached balance column against its immutable
 * append-only ledger sum inside PostgreSQL RLS.
 */
@Injectable()
export class LedgerReconciliationService {
  constructor(private readonly prisma: PrismaService) {}

  async reconcileTenant(tenantId: string): Promise<TenantReconciliationReport> {
    return this.prisma.runInTenantContext(tenantId, async (tx) => {
      const discrepancies: ReconciliationDiscrepancy[] = [];

      // 1. Stock Batches Sum vs. Stock Ledger Sum per (branch, product)
      const stockDiffs = await tx.$queryRaw<
        Array<{ branch_id: string; product_id: string; batch_sum: string; ledger_sum: string }>
      >`
        WITH batch_totals AS (
          SELECT branch_id, product_id, COALESCE(SUM(qty_on_hand), 0) AS batch_sum
          FROM stock_batches
          GROUP BY branch_id, product_id
        ),
        ledger_totals AS (
          SELECT branch_id, product_id, COALESCE(SUM(qty_change), 0) AS ledger_sum
          FROM stock_ledger
          GROUP BY branch_id, product_id
        )
        SELECT
          COALESCE(b.branch_id, l.branch_id)::text AS branch_id,
          COALESCE(b.product_id, l.product_id)::text AS product_id,
          COALESCE(b.batch_sum, 0)::text AS batch_sum,
          COALESCE(l.ledger_sum, 0)::text AS ledger_sum
        FROM batch_totals b
        FULL OUTER JOIN ledger_totals l
          ON b.branch_id = l.branch_id AND b.product_id = l.product_id
        WHERE COALESCE(b.batch_sum, 0) <> COALESCE(l.ledger_sum, 0)
      `;

      for (const row of stockDiffs) {
        discrepancies.push({
          domain: 'stock',
          entityId: row.product_id,
          branchId: row.branch_id,
          cachedValue: row.batch_sum,
          ledgerSum: row.ledger_sum,
        });
      }

      // 2. Supplier Payable Balance vs. Supplier Ledger Sum
      const supplierDiffs = await tx.$queryRaw<
        Array<{ supplier_id: string; cached_payable: string; ledger_sum: string }>
      >`
        SELECT
          s.id::text AS supplier_id,
          s.payable_balance_cents::text AS cached_payable,
          COALESCE(SUM(l.amount_delta_cents), 0)::text AS ledger_sum
        FROM suppliers s
        LEFT JOIN supplier_ledger l ON l.supplier_id = s.id
        GROUP BY s.id, s.payable_balance_cents
        HAVING s.payable_balance_cents <> GREATEST(0, COALESCE(SUM(l.amount_delta_cents), 0))
      `;

      for (const row of supplierDiffs) {
        discrepancies.push({
          domain: 'supplier_payable',
          entityId: row.supplier_id,
          cachedValue: row.cached_payable,
          ledgerSum: row.ledger_sum,
        });
      }

      // 3. Customer Credit Balance vs. Customer Credit Ledger Sum
      const creditDiffs = await tx.$queryRaw<
        Array<{ customer_id: string; cached_credit: string; ledger_sum: string }>
      >`
        SELECT
          c.id::text AS customer_id,
          c.credit_balance_cents::text AS cached_credit,
          COALESCE(SUM(l.amount_delta_cents), 0)::text AS ledger_sum
        FROM customers c
        LEFT JOIN customer_credit_ledger l ON l.customer_id = c.id
        GROUP BY c.id, c.credit_balance_cents
        HAVING c.credit_balance_cents <> GREATEST(0, COALESCE(SUM(l.amount_delta_cents), 0))
      `;

      for (const row of creditDiffs) {
        discrepancies.push({
          domain: 'customer_credit',
          entityId: row.customer_id,
          cachedValue: row.cached_credit,
          ledgerSum: row.ledger_sum,
        });
      }

      // 4. Customer Loyalty Points vs. Loyalty Ledger Sum
      const loyaltyDiffs = await tx.$queryRaw<
        Array<{ customer_id: string; cached_points: string; ledger_sum: string }>
      >`
        SELECT
          c.id::text AS customer_id,
          c.loyalty_points::text AS cached_points,
          COALESCE(SUM(l.points_delta), 0)::text AS ledger_sum
        FROM customers c
        LEFT JOIN loyalty_ledger l ON l.customer_id = c.id
        GROUP BY c.id, c.loyalty_points
        HAVING c.loyalty_points <> GREATEST(0, COALESCE(SUM(l.points_delta), 0))
      `;

      for (const row of loyaltyDiffs) {
        discrepancies.push({
          domain: 'customer_loyalty',
          entityId: row.customer_id,
          cachedValue: row.cached_points,
          ledgerSum: row.ledger_sum,
        });
      }

      return {
        tenantId,
        checkedAt: new Date().toISOString(),
        healthy: discrepancies.length === 0,
        discrepancies,
      };
    });
  }
}
