// Core POS Business Logic & Accounting Engine (Modules C, D, F, G, H, I, J, K, M)
// Implements exact integer-cent math, FEFO batch deduction, Negative Stock Auto-Clearance,
// Retroactive COGS Recalculation, GRN -> AP -> Debit Note, Blind Shift Variance, and Fraud Rules.

import { db } from '../db/database';
import {
  daysUntil,
  multiplyPriceByQty,
  todayIsoDate,
  uid,
} from '../lib/money';
import type {
  AuditLogEntry,
  Branch,
  BusinessSettings,
  CartItem,
  CashMovement,
  CashShift,
  CogsAdjustment,
  FraudAlert,
  GRN,
  Product,
  PurchaseReturn,
  ReturnRecord,
  Sale,
  SaleItem,
  SalePayment,
  StockBatch,
  StockLedgerEntry,
  StoreVoucher,
  SupplierPayment,
  User,
} from '../types/pos';

export interface ProductStockSummary {
  totalStock: number;
  sellableStock: number;
  expiredStock: number;
  nearExpiryStock: number;
  sellableBatches: StockBatch[];
  expiredBatches: StockBatch[];
  distinctPriceBatches: StockBatch[]; // One representative batch per unique selling price for Multi-MRP picker
}

export function isBatchExpired(batch: StockBatch): boolean {
  if (!batch.expiryDate) return false;
  const left = daysUntil(batch.expiryDate);
  return left !== null && left < 0;
}

export function isBatchNearExpiry(batch: StockBatch, withinDays = 14): boolean {
  if (!batch.expiryDate) return false;
  const left = daysUntil(batch.expiryDate);
  return left !== null && left >= 0 && left <= withinDays;
}

/**
 * 3-Tier Negative Stock Policy Resolution (I-01, Orig #82-#83):
 * Product Override -> Branch Override -> Business Default (and requires negativeStock module enabled)
 */
export function resolveNegativeStockAllowed(
  settings: BusinessSettings,
  branch: Branch | undefined,
  product: Product
): boolean {
  if (!settings.modules.negativeStock) return false;
  if (product.negativeStockPolicy === 'allow') return true;
  if (product.negativeStockPolicy === 'block') return false;
  if (branch?.negativeStockPolicy === 'allow') return true;
  if (branch?.negativeStockPolicy === 'block') return false;
  return settings.allowNegativeStockDefault;
}

/**
 * Computes branch stock & FEFO-sorted batches for a product.
 * Preserves true negative balances (I-02, Orig #84).
 */
export function summarizeProductStock(
  allBatches: StockBatch[],
  productId: string,
  branchId: string
): ProductStockSummary {
  const prodBatches = allBatches.filter(
    (b) => b.productId === productId && b.branchId === branchId
  );

  // Sort FEFO: earliest expiry date first, then oldest receivedAt
  const sorted = [...prodBatches].sort((a, b) => {
    if (a.expiryDate && b.expiryDate) {
      return a.expiryDate.localeCompare(b.expiryDate);
    }
    if (a.expiryDate) return -1;
    if (b.expiryDate) return 1;
    return a.receivedAt.localeCompare(b.receivedAt);
  });

  let totalStock = 0;
  let sellableStock = 0;
  let expiredStock = 0;
  let nearExpiryStock = 0;
  const sellableBatches: StockBatch[] = [];
  const expiredBatches: StockBatch[] = [];

  for (const b of sorted) {
    totalStock = Math.round((totalStock + b.qtyOnHand) * 1000) / 1000;
    if (b.qtyOnHand > 0 && isBatchExpired(b)) {
      expiredStock = Math.round((expiredStock + b.qtyOnHand) * 1000) / 1000;
      expiredBatches.push(b);
    } else if (b.qtyOnHand > 0) {
      sellableStock = Math.round((sellableStock + b.qtyOnHand) * 1000) / 1000;
      sellableBatches.push(b);
      if (isBatchNearExpiry(b, 14)) {
        nearExpiryStock = Math.round((nearExpiryStock + b.qtyOnHand) * 1000) / 1000;
      }
    }
  }

  // Distinct active selling prices for Multi-MRP Picker (B-09)
  const priceMap = new Map<number, StockBatch>();
  for (const b of sellableBatches) {
    if (!priceMap.has(b.sellingPriceCents)) {
      priceMap.set(b.sellingPriceCents, b);
    }
  }

  return {
    totalStock,
    sellableStock,
    expiredStock,
    nearExpiryStock,
    sellableBatches,
    expiredBatches,
    distinctPriceBatches: Array.from(priceMap.values()),
  };
}

export async function logAudit(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): Promise<void> {
  await db.auditLogs.add({
    ...entry,
    id: uid('aud'),
    createdAt: new Date().toISOString(),
  });
}

export async function createFraudAlert(alert: Omit<FraudAlert, 'id' | 'createdAt' | 'acknowledged'>): Promise<void> {
  await db.fraudAlerts.add({
    ...alert,
    id: uid('frd'),
    acknowledged: false,
    createdAt: new Date().toISOString(),
  });
}

export function computeCustomerTier(lifetimeSpendCents: number): 'Bronze' | 'Silver' | 'Gold' | 'Platinum' {
  if (lifetimeSpendCents >= 500000_00) return 'Platinum';
  if (lifetimeSpendCents >= 150000_00) return 'Gold';
  if (lifetimeSpendCents >= 40000_00) return 'Silver';
  return 'Bronze';
}

/**
 * Complete a POS / Kiosk / Quote / Order Sale Atomically (Modules C, E, F, I, J, K, M)
 */
export async function completeSaleTransaction(params: {
  branchId: string;
  counterId: string;
  user: User;
  customerId?: string;
  items: CartItem[];
  subtotalCents: number;
  itemDiscountTotalCents: number;
  promoDiscountTotalCents: number;
  billDiscountCents: number;
  bottleDepositTotalCents: number;
  taxTotalCents: number;
  grandTotalCents: number;
  payments: SalePayment[];
  couponCode?: string;
  isOfflineMode: boolean;
  source?: Sale['source'];
}): Promise<Sale> {
  const {
    branchId,
    counterId,
    user,
    customerId,
    items,
    subtotalCents,
    itemDiscountTotalCents,
    promoDiscountTotalCents,
    billDiscountCents,
    bottleDepositTotalCents,
    taxTotalCents,
    grandTotalCents,
    payments,
    couponCode,
    isOfflineMode,
    source = 'pos',
  } = params;

  const nowIso = new Date().toISOString();

  return db.transaction('rw', db.tables, async () => {
    const settings = (await db.settings.get('default'))!;
    const counter = await db.counters.get(counterId);
    const customer = customerId ? await db.customers.get(customerId) : undefined;
    const openShift = await db.cashShifts
      .where('branchId')
      .equals(branchId)
      .filter((s) => s.status === 'open' && s.counterId === counterId)
      .first();

    // Generate collision-proof sequential invoice number (C-13, M-04)
    let invoiceNo = `INV-${Date.now().toString().slice(-6)}`;
    let offlineInvoiceNo: string | undefined;
    if (counter) {
      if (isOfflineMode) {
        const offNo = `${counter.code}-OFF-${String(counter.offlineSeq).padStart(4, '0')}`;
        invoiceNo = offNo;
        offlineInvoiceNo = offNo;
        await db.counters.update(counter.id, { offlineSeq: counter.offlineSeq + 1 });
      } else {
        invoiceNo = `${counter.invoicePrefix}${String(counter.nextInvoiceSeq).padStart(6, '0')}`;
        await db.counters.update(counter.id, { nextInvoiceSeq: counter.nextInvoiceSeq + 1 });
      }
    }

    const saleId = uid('sale');
    const saleItems: SaleItem[] = [];
    let totalCostCents = 0;

    // Deduct stock per item using FEFO + Negative Stock tracking (F-03, I-02, I-08)
    for (const item of items) {
      const product = await db.products.get(item.productId);
      const prodBatches = await db.batches
        .where('[productId+branchId]')
        .equals([item.productId, branchId])
        .toArray();

      // Current total sellable stock before this sale
      const currentTotalStock = prodBatches.reduce((s, b) => s + b.qtyOnHand, 0);
      let remainingToDeduct = item.qty;
      let negativeQtyDeficit = 0;
      let itemTotalCostCents = 0;
      let usedBatchId = item.batchId;
      let usedBatchNumber = item.batchNumber;

      // Skip inventory deduction for pure services
      if (!product?.isService) {
        // Order: chosen batch first (if selected via Multi-MRP), then FEFO non-expired positive batches
        const candidates = prodBatches
          .filter((b) => b.qtyOnHand > 0 && !isBatchExpired(b))
          .sort((a, b) => {
            if (a.id === item.batchId) return -1;
            if (b.id === item.batchId) return 1;
            if (a.expiryDate && b.expiryDate) return a.expiryDate.localeCompare(b.expiryDate);
            if (a.expiryDate) return -1;
            if (b.expiryDate) return 1;
            return a.receivedAt.localeCompare(b.receivedAt);
          });

        for (const batch of candidates) {
          if (remainingToDeduct <= 0) break;
          const take = Math.min(batch.qtyOnHand, remainingToDeduct);
          const nextQty = Math.round((batch.qtyOnHand - take) * 1000) / 1000;
          await db.batches.update(batch.id, { qtyOnHand: nextQty });
          itemTotalCostCents += multiplyPriceByQty(batch.costCents, take);
          remainingToDeduct = Math.round((remainingToDeduct - take) * 1000) / 1000;
          if (!usedBatchId) {
            usedBatchId = batch.id;
            usedBatchNumber = batch.batchNumber;
          }
        }

        // Remaining qty goes into Negative Stock (Module I)!
        if (remainingToDeduct > 0) {
          negativeQtyDeficit = remainingToDeduct;
          const provisionalUnitCost = product?.costCents ?? item.unitCostCents;
          itemTotalCostCents += multiplyPriceByQty(provisionalUnitCost, remainingToDeduct);

          // Record deficit on existing negative/open batch or create a NEG tracking batch
          let negBatch = prodBatches.find((b) => b.batchNumber.startsWith('NEG-')) ?? prodBatches[0];
          if (negBatch) {
            const nextQty = Math.round((negBatch.qtyOnHand - remainingToDeduct) * 1000) / 1000;
            await db.batches.update(negBatch.id, { qtyOnHand: nextQty });
            usedBatchId = negBatch.id;
            usedBatchNumber = negBatch.batchNumber;
          } else {
            const newNegBatch: StockBatch = {
              id: uid('bat'),
              productId: item.productId,
              branchId,
              batchNumber: `NEG-${todayIsoDate()}`,
              costCents: provisionalUnitCost,
              mrpCents: item.mrpCents,
              sellingPriceCents: item.unitPriceCents,
              qtyOnHand: -remainingToDeduct,
              receivedAt: nowIso,
            };
            await db.batches.add(newNegBatch);
            usedBatchId = newNegBatch.id;
            usedBatchNumber = newNegBatch.batchNumber;
          }

          // Audit negative stock sale
          await db.auditLogs.add({
            id: uid('aud'),
            branchId,
            counterId,
            userId: user.id,
            userName: user.name,
            action: 'NEGATIVE_STOCK_SALE',
            entityType: 'Sale',
            entityId: invoiceNo,
            oldValue: `Stock: ${currentTotalStock}`,
            newValue: `Stock: ${Math.round((currentTotalStock - item.qty) * 1000) / 1000} (${item.name})`,
            severity: 'warning',
            createdAt: nowIso,
          });
        }

        const balanceAfter = Math.round((currentTotalStock - item.qty) * 1000) / 1000;
        const unitCostAvg = item.qty > 0 ? Math.round((itemTotalCostCents * 1000) / Math.round(item.qty * 1000)) : item.unitCostCents;

        await db.stockLedger.add({
          id: uid('sl'),
          productId: item.productId,
          branchId,
          batchId: usedBatchId,
          type: 'sale',
          qtyChange: -item.qty,
          balanceAfter,
          unitCostCents: unitCostAvg,
          referenceType: negativeQtyDeficit > 0 ? 'Sale (Negative Stock)' : 'POS Sale',
          referenceId: saleId,
          referenceNo: invoiceNo,
          reason:
            negativeQtyDeficit > 0
              ? `Sold ${item.qty} (${negativeQtyDeficit} negative deficit pending GRN)`
              : undefined,
          userId: user.id,
          userName: user.name,
          createdAt: nowIso,
        });
      }

      const avgUnitCostCents =
        item.qty > 0 ? Math.round((itemTotalCostCents * 1000) / Math.round(item.qty * 1000)) : item.unitCostCents;
      totalCostCents += itemTotalCostCents;

      saleItems.push({
        id: uid('si'),
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        unit: item.unit,
        qty: item.qty,
        returnedQty: 0,
        batchId: usedBatchId,
        batchNumber: usedBatchNumber,
        mrpCents: item.mrpCents,
        unitPriceCents: item.unitPriceCents,
        discountCents: item.manualDiscountCents + item.promoDiscountCents,
        promoLabel: item.promoLabel,
        taxClass: item.taxClass,
        taxRate: item.taxRate,
        taxAmountCents: item.taxAmountCents,
        lineTotalCents: item.lineTotalCents,
        unitCostCents: avgUnitCostCents,
        settledUnitCostCents: avgUnitCostCents,
        negativeQtyDeficit,
        clearedNegativeQty: 0,
        cogsStatus: negativeQtyDeficit > 0 ? 'provisional' : 'settled',
      });
    }

    // Payment & Tender aggregation
    let paidCents = 0;
    let changeCents = 0;
    let creditAmountCents = 0;
    let loyaltyPointsRedeemed = 0;
    let cashPortionCents = 0;
    let cardPortionCents = 0;
    let digitalPortionCents = 0;

    for (const p of payments) {
      paidCents += p.amountCents;
      if (p.changeCents) changeCents += p.changeCents;
      if (p.method === 'cash') cashPortionCents += p.amountCents;
      else if (p.method === 'card') cardPortionCents += p.amountCents;
      else if (p.method === 'store_credit') creditAmountCents += p.amountCents;
      else if (p.method === 'loyalty_points') {
        loyaltyPointsRedeemed += Math.round(p.amountCents / Math.max(1, settings.loyaltyRedeemValueCents));
        digitalPortionCents += p.amountCents;
      } else if (p.method === 'voucher' && p.voucherCode) {
        const voucher = await db.vouchers.get(p.voucherCode.toUpperCase());
        if (voucher) {
          const nextBal = Math.max(0, voucher.balanceCents - p.amountCents);
          await db.vouchers.update(voucher.code, {
            balanceCents: nextBal,
            active: nextBal > 0,
          });
        }
        digitalPortionCents += p.amountCents;
      } else {
        digitalPortionCents += p.amountCents;
      }
    }

    // Loyalty Points Earned (E-03)
    const loyaltyPointsEarned =
      settings.modules.loyalty && customer && settings.loyaltyEarnPerCents > 0
        ? Math.floor(grandTotalCents / settings.loyaltyEarnPerCents)
        : 0;

    if (customer) {
      const nextLifetime = customer.lifetimeSpendCents + grandTotalCents;
      const nextPoints = Math.max(0, customer.loyaltyPoints - loyaltyPointsRedeemed + loyaltyPointsEarned);
      await db.customers.update(customer.id, {
        loyaltyPoints: nextPoints,
        lifetimeSpendCents: nextLifetime,
        visitCount: customer.visitCount + 1,
        tier: computeCustomerTier(nextLifetime),
        creditBalanceCents: customer.creditBalanceCents + creditAmountCents,
      });
    }

    // Update Active Cash Shift (J-01)
    if (openShift) {
      const nextCashSales = openShift.cashSalesCents + cashPortionCents;
      const nextExpected =
        openShift.openingFloatCents +
        nextCashSales +
        openShift.cashCreditCollectionsCents +
        openShift.cashInTotalCents -
        openShift.safeDropsTotalCents -
        openShift.cashRefundsCents;

      await db.cashShifts.update(openShift.id, {
        cashSalesCents: nextCashSales,
        cardSalesCents: openShift.cardSalesCents + cardPortionCents,
        digitalSalesCents: openShift.digitalSalesCents + digitalPortionCents,
        creditSalesCents: openShift.creditSalesCents + creditAmountCents,
        expectedCashCents: nextExpected,
      });
    }

    const sale: Sale = {
      id: saleId,
      invoiceNo,
      offlineInvoiceNo,
      branchId,
      counterId,
      shiftId: openShift?.id,
      cashierId: user.id,
      cashierName: user.name,
      customerId: customer?.id,
      customerName: customer?.name ?? 'Walk-in Customer',
      items: saleItems,
      subtotalCents,
      itemDiscountTotalCents,
      promoDiscountTotalCents,
      billDiscountCents,
      bottleDepositTotalCents,
      taxTotalCents,
      grandTotalCents,
      totalCostCents,
      payments,
      paidCents,
      changeCents,
      creditAmountCents,
      loyaltyPointsEarned,
      loyaltyPointsRedeemed,
      couponCode,
      status: 'completed',
      isOfflineCreated: isOfflineMode,
      synced: !isOfflineMode,
      source,
      createdAt: nowIso,
    };

    await db.sales.add(sale);

    // Queue for Offline Sync if offline mode active (M-04)
    if (isOfflineMode) {
      await db.offlineSyncQueue.add({
        id: uid('sync'),
        entityType: 'sale',
        entityId: sale.id,
        summary: `Offline Sale ${sale.invoiceNo} (${sale.items.length} items)`,
        status: 'queued',
        createdAt: nowIso,
      });
    }

    // Fraud Rule Check: Excessive Manual Discount (M-03)
    const manualDiscTotal = itemDiscountTotalCents + billDiscountCents;
    if (subtotalCents > 0) {
      const manualPct = (manualDiscTotal / subtotalCents) * 100;
      if (manualPct > settings.fraudMaxDiscountPercent) {
        await db.fraudAlerts.add({
          id: uid('frd'),
          branchId,
          rule: 'HIGH_DISCOUNT',
          title: `High Manual Discount (${manualPct.toFixed(1)}%) on ${invoiceNo}`,
          details: `Manual discount exceeded threshold of ${settings.fraudMaxDiscountPercent}% by ${user.name}.`,
          cashierId: user.id,
          cashierName: user.name,
          severity: 'warning',
          acknowledged: false,
          createdAt: nowIso,
        });
      }
    }

    return sale;
  });
}

/**
 * Approve GRN -> Update Stock -> Auto-Clear Negative Stock -> Retroactive COGS Recalculation -> Create Supplier Payable
 * Implements Workflow 2 & Workflow 3 (Modules G, H, I; Orig #69-#70, #74, #88-#90)!
 */
export async function approveGrnTransaction(
  grnId: string,
  approver: User
): Promise<{
  grn: GRN;
  clearedSummaries: string[];
  cogsSummaries: string[];
  totalCogsDeltaCents: number;
}> {
  const nowIso = new Date().toISOString();

  return db.transaction('rw', db.tables, async () => {
    const grn = await db.grns.get(grnId);
    if (!grn) throw new Error('GRN not found');
    if (grn.status === 'approved') throw new Error('GRN is already approved');

    const clearedSummaries: string[] = [];
    const cogsSummaries: string[] = [];
    let totalCogsDeltaCents = 0;

    for (const item of grn.items) {
      const totalIncomingQty = Math.round((item.receivedQty + item.freeBonusQty) * 1000) / 1000;
      if (totalIncomingQty <= 0) continue;

      // Effective unit cost considering free bonus units (paid cost spread across total received units)
      const effectiveUnitCostCents =
        item.freeBonusQty > 0
          ? Math.round((item.unitCostCents * item.receivedQty) / totalIncomingQty)
          : item.unitCostCents;

      const existingBatches = await db.batches
        .where('[productId+branchId]')
        .equals([item.productId, grn.branchId])
        .toArray();

      const currentStock = Math.round(existingBatches.reduce((s, b) => s + b.qtyOnHand, 0) * 1000) / 1000;
      let clearedNegativeQty = 0;
      let addedAvailableQty = totalIncomingQty;

      if (currentStock < 0) {
        const deficit = Math.abs(currentStock);
        clearedNegativeQty = Math.round(Math.min(deficit, totalIncomingQty) * 1000) / 1000;
        addedAvailableQty = Math.round((totalIncomingQty - clearedNegativeQty) * 1000) / 1000;

        // Clear negative batches upward toward 0
        let remainingToClear = clearedNegativeQty;
        for (const b of existingBatches.filter((x) => x.qtyOnHand < 0)) {
          if (remainingToClear <= 0) break;
          const batchDeficit = Math.abs(b.qtyOnHand);
          const apply = Math.min(batchDeficit, remainingToClear);
          const nextQty = Math.round((b.qtyOnHand + apply) * 1000) / 1000;
          await db.batches.update(b.id, { qtyOnHand: nextQty });
          remainingToClear = Math.round((remainingToClear - apply) * 1000) / 1000;
        }
      }

      // Create new batch with remaining available stock (e.g., -5 + 20 = +15)
      const newBatch: StockBatch = {
        id: uid('bat'),
        productId: item.productId,
        branchId: grn.branchId,
        batchNumber: item.batchNumber || `GRN-${grn.grnNumber}`,
        expiryDate: item.expiryDate || undefined,
        costCents: effectiveUnitCostCents,
        mrpCents: item.mrpCents,
        sellingPriceCents: item.newSellingPriceCents,
        qtyOnHand: addedAvailableQty,
        grnId: grn.id,
        receivedAt: nowIso,
      };
      await db.batches.add(newBatch);

      const finalBalance = Math.round((currentStock + totalIncomingQty) * 1000) / 1000;

      // Record explicit Stock Ledger entry (Orig #89)
      const ledgerReason =
        clearedNegativeQty > 0
          ? `${grn.grnNumber}: ${totalIncomingQty} received -> ${clearedNegativeQty} cleared negative stock, ${addedAvailableQty} added to available stock`
          : `${grn.grnNumber}: Received ${item.receivedQty}${item.freeBonusQty > 0 ? ` (+${item.freeBonusQty} free)` : ''}`;

      await db.stockLedger.add({
        id: uid('sl'),
        productId: item.productId,
        branchId: grn.branchId,
        batchId: newBatch.id,
        type: clearedNegativeQty > 0 ? 'grn_neg_clearance' : 'grn',
        qtyChange: totalIncomingQty,
        balanceAfter: finalBalance,
        unitCostCents: effectiveUnitCostCents,
        referenceType: clearedNegativeQty > 0 ? 'GRN (Negative Clearance)' : 'GRN',
        referenceId: grn.id,
        referenceNo: grn.grnNumber,
        clearedNegativeQty,
        addedAvailableQty,
        reason: ledgerReason,
        userId: approver.id,
        userName: approver.name,
        createdAt: nowIso,
      });

      if (clearedNegativeQty > 0) {
        clearedSummaries.push(`${item.name}: ${currentStock} + ${totalIncomingQty} = ${finalBalance} (${clearedNegativeQty} cleared deficit, ${addedAvailableQty} available)`);

        // RETROACTIVE COGS RECALCULATION (I-08, Orig #90, §5.3)!
        let qtyLeftForCogs = clearedNegativeQty;
        const branchSales = await db.sales
          .where('branchId')
          .equals(grn.branchId)
          .sortBy('createdAt');

        for (const sale of branchSales) {
          if (qtyLeftForCogs <= 0) break;
          let saleChanged = false;
          let saleDeltaCents = 0;

          const updatedItems = sale.items.map((si) => {
            if (
              qtyLeftForCogs <= 0 ||
              si.productId !== item.productId ||
              si.cogsStatus !== 'provisional'
            ) {
              return si;
            }
            const unCleared = Math.round((si.negativeQtyDeficit - si.clearedNegativeQty) * 1000) / 1000;
            if (unCleared <= 0) return si;

            const alloc = Math.round(Math.min(unCleared, qtyLeftForCogs) * 1000) / 1000;
            const provisionalCost = si.unitCostCents;
            const deltaCents = multiplyPriceByQty(effectiveUnitCostCents - provisionalCost, alloc);

            saleDeltaCents += deltaCents;
            totalCogsDeltaCents += deltaCents;
            qtyLeftForCogs = Math.round((qtyLeftForCogs - alloc) * 1000) / 1000;
            saleChanged = true;

            const nextCleared = Math.round((si.clearedNegativeQty + alloc) * 1000) / 1000;
            const settledAll = nextCleared >= si.negativeQtyDeficit;

            // Record immutable CogsAdjustment entry
            const adj: CogsAdjustment = {
              id: uid('cogs'),
              branchId: grn.branchId,
              productId: item.productId,
              productName: item.name,
              saleId: sale.id,
              invoiceNo: sale.invoiceNo,
              saleItemId: si.id,
              grnId: grn.id,
              grnNumber: grn.grnNumber,
              qtyCleared: alloc,
              provisionalUnitCostCents: provisionalCost,
              actualUnitCostCents: effectiveUnitCostCents,
              cogsDeltaCents: deltaCents,
              createdAt: nowIso,
            };
            void db.cogsAdjustments.add(adj);

            cogsSummaries.push(
              `${sale.invoiceNo} (${item.name} × ${alloc}): Cost updated Rs. ${(provisionalCost / 100).toFixed(2)} -> Rs. ${(effectiveUnitCostCents / 100).toFixed(2)} (COGS ${deltaCents >= 0 ? '+' : ''}Rs. ${(deltaCents / 100).toFixed(2)})`
            );

            return {
              ...si,
              clearedNegativeQty: nextCleared,
              settledUnitCostCents: effectiveUnitCostCents,
              cogsStatus: settledAll ? ('settled' as const) : ('provisional' as const),
            };
          });

          if (saleChanged) {
            await db.sales.update(sale.id, {
              items: updatedItems,
              totalCostCents: sale.totalCostCents + saleDeltaCents,
            });
          }
        }
      }

      // Update product latest cost & pricing metadata
      const prod = await db.products.get(item.productId);
      if (prod) {
        await db.products.update(prod.id, {
          costCents: effectiveUnitCostCents,
          sellingPriceCents: item.newSellingPriceCents || prod.sellingPriceCents,
          mrpCents: item.mrpCents || prod.mrpCents,
        });
      }
    }

    // Update linked PO received quantities & status (F-02, G-02)
    if (grn.poId) {
      const po = await db.purchaseOrders.get(grn.poId);
      if (po) {
        const updatedPoItems = po.items.map((pi) => {
          const match = grn.items.find((gi) => gi.productId === pi.productId);
          if (!match) return pi;
          return {
            ...pi,
            receivedQty: Math.round((pi.receivedQty + match.receivedQty) * 1000) / 1000,
          };
        });
        const allComplete = updatedPoItems.every((pi) => pi.receivedQty >= pi.orderedQty);
        await db.purchaseOrders.update(po.id, {
          items: updatedPoItems,
          status: allComplete ? 'completed' : 'partially_received',
        });
      }
    }

    // Auto-create/update Supplier Payable Balance (H-01, Orig #74)
    const supplier = await db.suppliers.get(grn.supplierId);
    if (supplier) {
      await db.suppliers.update(supplier.id, {
        payableBalanceCents: supplier.payableBalanceCents + grn.grandTotalCents,
      });
    }

    const updatedGrn: GRN = {
      ...grn,
      status: 'approved',
      approvedBy: approver.name,
      approvedAt: nowIso,
      negativeClearedSummary: clearedSummaries,
      cogsAdjustmentsSummary: cogsSummaries,
    };
    await db.grns.put(updatedGrn);

    await db.auditLogs.add({
      id: uid('aud'),
      branchId: grn.branchId,
      userId: approver.id,
      userName: approver.name,
      action: 'GRN_APPROVED',
      entityType: 'GRN',
      entityId: grn.grnNumber,
      oldValue: grn.status,
      newValue: `Approved · Payable +Rs. ${(grn.grandTotalCents / 100).toFixed(2)}${clearedSummaries.length ? ' · Neg Stock Cleared' : ''}`,
      severity: 'info',
      createdAt: nowIso,
    });

    return {
      grn: updatedGrn,
      clearedSummaries,
      cogsSummaries,
      totalCogsDeltaCents,
    };
  });
}

/**
 * GRN Purchase Return / Debit Note (G-07, H-08, Orig #72, #81)
 */
export async function processPurchaseReturnTransaction(params: {
  grnId: string;
  itemsToReturn: { productId: string; qty: number; reason: string }[];
  user: User;
}): Promise<PurchaseReturn> {
  const nowIso = new Date().toISOString();

  return db.transaction('rw', db.tables, async () => {
    const grn = await db.grns.get(params.grnId);
    if (!grn || grn.status !== 'approved') throw new Error('Only approved GRNs can be returned to supplier.');

    const returnLines: PurchaseReturn['items'] = [];
    let totalReturnCents = 0;

    const updatedGrnItems = grn.items.map((gi) => {
      const req = params.itemsToReturn.find((r) => r.productId === gi.productId && r.qty > 0);
      if (!req) return gi;
      const maxAvail = Math.max(0, gi.receivedQty - (gi.returnedQty ?? 0));
      const qty = Math.min(maxAvail, req.qty);
      if (qty <= 0) return gi;
      const lineTotalCents = multiplyPriceByQty(gi.unitCostCents, qty);
      totalReturnCents += lineTotalCents;

      returnLines.push({
        productId: gi.productId,
        name: gi.name,
        batchNumber: gi.batchNumber,
        qty,
        unitCostCents: gi.unitCostCents,
        lineTotalCents,
        reason: req.reason || 'Damaged / Quality Rejected',
      });

      return { ...gi, returnedQty: (gi.returnedQty ?? 0) + qty };
    });

    if (returnLines.length === 0) throw new Error('Select at least one valid quantity to return.');

    const debitNoteNo = `DN-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
    const prId = uid('pr');

    // Deduct stock from matching batch
    for (const line of returnLines) {
      const batches = await db.batches
        .where('[productId+branchId]')
        .equals([line.productId, grn.branchId])
        .toArray();
      const target =
        batches.find((b) => b.grnId === grn.id || b.batchNumber === line.batchNumber) ?? batches[0];
      const currentTotal = batches.reduce((s, b) => s + b.qtyOnHand, 0);
      if (target) {
        await db.batches.update(target.id, {
          qtyOnHand: Math.round((target.qtyOnHand - line.qty) * 1000) / 1000,
        });
      }
      await db.stockLedger.add({
        id: uid('sl'),
        productId: line.productId,
        branchId: grn.branchId,
        batchId: target?.id,
        type: 'purchase_return',
        qtyChange: -line.qty,
        balanceAfter: Math.round((currentTotal - line.qty) * 1000) / 1000,
        unitCostCents: line.unitCostCents,
        referenceType: 'Debit Note (Purchase Return)',
        referenceId: prId,
        referenceNo: debitNoteNo,
        reason: line.reason,
        userId: params.user.id,
        userName: params.user.name,
        createdAt: nowIso,
      });
    }

    // Update GRN & Automatically reduce Supplier Payable Balance (H-08)
    const nextReturnedTotal = grn.returnedTotalCents + totalReturnCents;
    const netOwedOnGrn = Math.max(0, grn.grandTotalCents - nextReturnedTotal);
    const nextPaymentStatus =
      grn.paidCents >= netOwedOnGrn ? 'paid' : grn.paidCents > 0 ? 'partially_paid' : 'unpaid';

    await db.grns.update(grn.id, {
      items: updatedGrnItems,
      returnedTotalCents: nextReturnedTotal,
      paymentStatus: nextPaymentStatus,
    });

    const supplier = await db.suppliers.get(grn.supplierId);
    if (supplier) {
      const nextPayable = supplier.payableBalanceCents - totalReturnCents;
      await db.suppliers.update(supplier.id, {
        payableBalanceCents: Math.max(0, nextPayable),
        creditNoteBalanceCents:
          nextPayable < 0 ? supplier.creditNoteBalanceCents + Math.abs(nextPayable) : supplier.creditNoteBalanceCents,
      });
    }

    const pr: PurchaseReturn = {
      id: prId,
      debitNoteNo,
      grnId: grn.id,
      grnNumber: grn.grnNumber,
      branchId: grn.branchId,
      supplierId: grn.supplierId,
      supplierName: grn.supplierName,
      items: returnLines,
      totalCents: totalReturnCents,
      createdBy: params.user.name,
      createdAt: nowIso,
    };
    await db.purchaseReturns.add(pr);

    await db.auditLogs.add({
      id: uid('aud'),
      branchId: grn.branchId,
      userId: params.user.id,
      userName: params.user.name,
      action: 'PURCHASE_RETURN_DEBIT_NOTE',
      entityType: 'GRN',
      entityId: debitNoteNo,
      oldValue: `GRN ${grn.grnNumber}`,
      newValue: `Returned Rs. ${(totalReturnCents / 100).toFixed(2)} to ${grn.supplierName}`,
      severity: 'warning',
      createdAt: nowIso,
    });

    return pr;
  });
}

/**
 * Record Single or Consolidated Multi-GRN Supplier Payment (H-02, H-03, H-04)
 */
export async function recordSupplierPaymentTransaction(params: {
  supplierId: string;
  branchId: string;
  method: SupplierPayment['method'];
  amountCents: number;
  allocations: { grnId: string; amountCents: number }[];
  reference?: string;
  chequeNo?: string;
  bankName?: string;
  pdcMaturityDate?: string;
  notes?: string;
  user: User;
}): Promise<SupplierPayment> {
  const nowIso = new Date().toISOString();

  return db.transaction('rw', db.tables, async () => {
    const supplier = await db.suppliers.get(params.supplierId);
    if (!supplier) throw new Error('Supplier not found');

    const finalAllocations: SupplierPayment['allocations'] = [];
    for (const alloc of params.allocations) {
      if (alloc.amountCents <= 0) continue;
      const grn = await db.grns.get(alloc.grnId);
      if (!grn) continue;
      const netTotal = Math.max(0, grn.grandTotalCents - grn.returnedTotalCents);
      const nextPaid = Math.min(netTotal, grn.paidCents + alloc.amountCents);
      const status = nextPaid >= netTotal ? 'paid' : nextPaid > 0 ? 'partially_paid' : 'unpaid';
      await db.grns.update(grn.id, { paidCents: nextPaid, paymentStatus: status });
      finalAllocations.push({
        grnId: grn.id,
        grnNumber: grn.grnNumber,
        amountCents: alloc.amountCents,
      });
    }

    await db.suppliers.update(supplier.id, {
      payableBalanceCents: Math.max(0, supplier.payableBalanceCents - params.amountCents),
    });

    const voucher: SupplierPayment = {
      id: uid('spay'),
      voucherNo: `PV-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`,
      supplierId: supplier.id,
      supplierName: supplier.name,
      branchId: params.branchId,
      method: params.method,
      amountCents: params.amountCents,
      reference: params.reference,
      chequeNo: params.chequeNo,
      bankName: params.bankName,
      pdcMaturityDate: params.pdcMaturityDate,
      pdcCleared: params.method === 'cheque' && params.pdcMaturityDate ? false : true,
      allocations: finalAllocations,
      notes: params.notes,
      createdBy: params.user.name,
      createdAt: nowIso,
    };

    await db.supplierPayments.add(voucher);
    await db.auditLogs.add({
      id: uid('aud'),
      branchId: params.branchId,
      userId: params.user.id,
      userName: params.user.name,
      action: 'SUPPLIER_PAYMENT',
      entityType: 'SupplierPayment',
      entityId: voucher.voucherNo,
      newValue: `${supplier.name} · Rs. ${(params.amountCents / 100).toFixed(2)} via ${params.method}`,
      severity: 'info',
      createdAt: nowIso,
    });

    return voucher;
  });
}

/**
 * Customer Returns, Refunds & One-Step Exchanges (Module D: D-01 to D-05)
 */
export async function processReturnOrExchangeTransaction(params: {
  branchId: string;
  counterId: string;
  originalSale?: Sale;
  returnItems: {
    productId: string;
    name: string;
    qty: number;
    unitPriceCents: number; // Original discounted net unit price paid!
    condition: 'good_restock' | 'damaged_waste';
    reason: string;
    batchId?: string;
  }[];
  exchangeItems?: {
    productId: string;
    name: string;
    qty: number;
    unitPriceCents: number;
  }[];
  refundMethod: ReturnRecord['refundMethod'];
  user: User;
  approvedBy?: string;
}): Promise<{ record: ReturnRecord; voucher?: StoreVoucher }> {
  const nowIso = new Date().toISOString();

  return db.transaction('rw', db.tables, async () => {
    const settings = (await db.settings.get('default'))!;
    const returnNo = `RET-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
    const retId = uid('ret');

    let totalRefundCents = 0;
    const processedReturnItems = params.returnItems.map((ri) => {
      const refundCents = multiplyPriceByQty(ri.unitPriceCents, ri.qty);
      totalRefundCents += refundCents;
      return { ...ri, refundCents };
    });

    let totalExchangeCents = 0;
    const processedExchange = (params.exchangeItems ?? []).map((ei) => {
      const lineTotalCents = multiplyPriceByQty(ei.unitPriceCents, ei.qty);
      totalExchangeCents += lineTotalCents;
      return { ...ei, lineTotalCents };
    });

    // netDifferenceCents > 0 means customer pays extra; < 0 means store refunds customer
    const netDifferenceCents = totalExchangeCents - totalRefundCents;

    // 1. Condition Routing for Returned Goods (D-04)
    for (const ri of processedReturnItems) {
      const batches = await db.batches
        .where('[productId+branchId]')
        .equals([ri.productId, params.branchId])
        .toArray();
      const currentTotal = batches.reduce((s, b) => s + b.qtyOnHand, 0);
      const prod = await db.products.get(ri.productId);

      if (ri.condition === 'good_restock') {
        const target = batches.find((b) => b.id === ri.batchId) ?? batches[0];
        if (target) {
          await db.batches.update(target.id, {
            qtyOnHand: Math.round((target.qtyOnHand + ri.qty) * 1000) / 1000,
          });
        } else {
          await db.batches.add({
            id: uid('bat'),
            productId: ri.productId,
            branchId: params.branchId,
            batchNumber: `RET-${todayIsoDate()}`,
            costCents: prod?.costCents ?? 0,
            mrpCents: ri.unitPriceCents,
            sellingPriceCents: ri.unitPriceCents,
            qtyOnHand: ri.qty,
            receivedAt: nowIso,
          });
        }
        await db.stockLedger.add({
          id: uid('sl'),
          productId: ri.productId,
          branchId: params.branchId,
          batchId: target?.id,
          type: 'return_restock',
          qtyChange: ri.qty,
          balanceAfter: Math.round((currentTotal + ri.qty) * 1000) / 1000,
          unitCostCents: prod?.costCents ?? 0,
          referenceType: 'Customer Return (Restocked)',
          referenceId: retId,
          referenceNo: returnNo,
          reason: ri.reason,
          userId: params.user.id,
          userName: params.user.name,
          createdAt: nowIso,
        });
      } else {
        // Damaged / Opened / Expired -> Shrinkage log only (does NOT re-enter sellable stock!)
        await db.stockLedger.add({
          id: uid('sl'),
          productId: ri.productId,
          branchId: params.branchId,
          type: 'return_waste',
          qtyChange: 0,
          balanceAfter: currentTotal,
          unitCostCents: prod?.costCents ?? 0,
          referenceType: 'Customer Return (Damaged/Waste)',
          referenceId: retId,
          referenceNo: returnNo,
          reason: `${ri.reason} · Routed to Shrinkage/Waste (Qty: ${ri.qty})`,
          userId: params.user.id,
          userName: params.user.name,
          createdAt: nowIso,
        });
      }
    }

    // 2. Deduct stock for One-Step Exchange replacement items (D-03)
    for (const ei of processedExchange) {
      const batches = await db.batches
        .where('[productId+branchId]')
        .equals([ei.productId, params.branchId])
        .toArray();
      const currentTotal = batches.reduce((s, b) => s + b.qtyOnHand, 0);
      const target = batches.find((b) => b.qtyOnHand > 0 && !isBatchExpired(b)) ?? batches[0];
      if (target) {
        await db.batches.update(target.id, {
          qtyOnHand: Math.round((target.qtyOnHand - ei.qty) * 1000) / 1000,
        });
      }
      const prod = await db.products.get(ei.productId);
      await db.stockLedger.add({
        id: uid('sl'),
        productId: ei.productId,
        branchId: params.branchId,
        batchId: target?.id,
        type: 'sale',
        qtyChange: -ei.qty,
        balanceAfter: Math.round((currentTotal - ei.qty) * 1000) / 1000,
        unitCostCents: prod?.costCents ?? 0,
        referenceType: 'Exchange Out',
        referenceId: retId,
        referenceNo: returnNo,
        userId: params.user.id,
        userName: params.user.name,
        createdAt: nowIso,
      });
    }

    // 3. Update Original Sale returnedQty & status
    if (params.originalSale) {
      const updatedSaleItems = params.originalSale.items.map((si) => {
        const ret = processedReturnItems.find((r) => r.productId === si.productId);
        if (!ret) return si;
        return { ...si, returnedQty: Math.min(si.qty, si.returnedQty + ret.qty) };
      });
      const allReturned = updatedSaleItems.every((si) => si.returnedQty >= si.qty);
      await db.sales.update(params.originalSale.id, {
        items: updatedSaleItems,
        status: allReturned ? 'returned' : 'partially_returned',
      });
    }

    // 4. Issue Store Credit E-Voucher if selected (D-02)
    let createdVoucher: StoreVoucher | undefined;
    const netRefundToCustomer = Math.max(0, -netDifferenceCents);
    if (params.refundMethod === 'voucher' && netRefundToCustomer > 0) {
      createdVoucher = {
        code: `EV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        customerId: params.originalSale?.customerId,
        initialAmountCents: netRefundToCustomer,
        balanceCents: netRefundToCustomer,
        sourceReturnNo: returnNo,
        active: true,
        createdAt: nowIso,
      };
      await db.vouchers.add(createdVoucher);
    }

    // 5. Reverse Loyalty Points proportionally & adjust customer credit if Store Credit refund
    let loyaltyPointsReversed = 0;
    if (params.originalSale?.customerId && netRefundToCustomer > 0) {
      const cust = await db.customers.get(params.originalSale.customerId);
      if (cust) {
        loyaltyPointsReversed = Math.floor(netRefundToCustomer / Math.max(1, settings.loyaltyEarnPerCents));
        const nextCreditBal =
          params.refundMethod === 'store_credit'
            ? Math.max(0, cust.creditBalanceCents - netRefundToCustomer)
            : cust.creditBalanceCents;
        await db.customers.update(cust.id, {
          loyaltyPoints: Math.max(0, cust.loyaltyPoints - loyaltyPointsReversed),
          creditBalanceCents: nextCreditBal,
        });
      }
    }

    // 6. Adjust Open Cash Shift & Check Large Cash Refund Fraud Rule (M-03)
    const openShift = await db.cashShifts
      .where('branchId')
      .equals(params.branchId)
      .filter((s) => s.status === 'open' && s.counterId === params.counterId)
      .first();

    if (openShift && params.refundMethod === 'cash') {
      if (netDifferenceCents < 0) {
        const nextRefunds = openShift.cashRefundsCents + netRefundToCustomer;
        await db.cashShifts.update(openShift.id, {
          cashRefundsCents: nextRefunds,
          expectedCashCents: openShift.expectedCashCents - netRefundToCustomer,
        });
      } else if (netDifferenceCents > 0) {
        await db.cashShifts.update(openShift.id, {
          cashSalesCents: openShift.cashSalesCents + netDifferenceCents,
          expectedCashCents: openShift.expectedCashCents + netDifferenceCents,
        });
      }
    }

    if (params.refundMethod === 'cash' && netRefundToCustomer >= settings.fraudLargeCashRefundCents) {
      await db.fraudAlerts.add({
        id: uid('frd'),
        branchId: params.branchId,
        rule: 'LARGE_CASH_REFUND',
        title: `Large Cash Refund Rs. ${(netRefundToCustomer / 100).toFixed(2)} (${returnNo})`,
        details: `Cash refund met/exceeded alert threshold of Rs. ${(settings.fraudLargeCashRefundCents / 100).toFixed(2)}.`,
        cashierId: params.user.id,
        cashierName: params.user.name,
        severity: 'critical',
        acknowledged: false,
        createdAt: nowIso,
      });
    }

    const record: ReturnRecord = {
      id: retId,
      returnNo,
      originalSaleId: params.originalSale?.id,
      originalInvoiceNo: params.originalSale?.invoiceNo,
      branchId: params.branchId,
      shiftId: openShift?.id,
      cashierId: params.user.id,
      cashierName: params.user.name,
      approvedBy: params.approvedBy,
      customerId: params.originalSale?.customerId,
      items: processedReturnItems,
      exchangeItems: processedExchange.length > 0 ? processedExchange : undefined,
      totalRefundCents,
      totalExchangeCents,
      netDifferenceCents,
      refundMethod: params.refundMethod,
      voucherCode: createdVoucher?.code,
      loyaltyPointsReversed,
      createdAt: nowIso,
    };

    await db.returns.add(record);
    await db.auditLogs.add({
      id: uid('aud'),
      branchId: params.branchId,
      counterId: params.counterId,
      userId: params.user.id,
      userName: params.user.name,
      action: processedExchange.length > 0 ? 'ITEM_EXCHANGE' : 'CUSTOMER_RETURN',
      entityType: 'Return',
      entityId: returnNo,
      oldValue: params.originalSale?.invoiceNo ?? 'No-Receipt Return',
      newValue: `Refund Rs. ${(totalRefundCents / 100).toFixed(2)}${processedExchange.length ? ` · Exchange Rs. ${(totalExchangeCents / 100).toFixed(2)}` : ''}`,
      severity: !params.originalSale ? 'warning' : 'info',
      createdAt: nowIso,
    });

    return { record, voucher: createdVoucher };
  });
}

/**
 * Controlled Stock Adjustment & Spoilage/Waste Shrinkage Logging (F-05, F-07)
 */
export async function recordStockAdjustmentTransaction(params: {
  branchId: string;
  productId: string;
  batchId?: string;
  qtyChange: number; // positive or negative
  kind: 'adjustment' | 'waste';
  reason: string;
  user: User;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.transaction('rw', db.tables, async () => {
    const prod = await db.products.get(params.productId);
    if (!prod) throw new Error('Product not found');
    const batches = await db.batches
      .where('[productId+branchId]')
      .equals([params.productId, params.branchId])
      .toArray();
    const currentTotal = batches.reduce((s, b) => s + b.qtyOnHand, 0);
    const target = batches.find((b) => b.id === params.batchId) ?? batches[0];

    if (target) {
      await db.batches.update(target.id, {
        qtyOnHand: Math.round((target.qtyOnHand + params.qtyChange) * 1000) / 1000,
      });
    } else {
      await db.batches.add({
        id: uid('bat'),
        productId: params.productId,
        branchId: params.branchId,
        batchNumber: `ADJ-${todayIsoDate()}`,
        costCents: prod.costCents,
        mrpCents: prod.mrpCents,
        sellingPriceCents: prod.sellingPriceCents,
        qtyOnHand: params.qtyChange,
        receivedAt: nowIso,
      });
    }

    const balanceAfter = Math.round((currentTotal + params.qtyChange) * 1000) / 1000;
    await db.stockLedger.add({
      id: uid('sl'),
      productId: params.productId,
      branchId: params.branchId,
      batchId: target?.id,
      type: params.kind,
      qtyChange: params.qtyChange,
      balanceAfter,
      unitCostCents: target?.costCents ?? prod.costCents,
      referenceType: params.kind === 'waste' ? 'Spoilage / Waste' : 'Stock Adjustment',
      referenceId: uid('adj'),
      referenceNo: `${params.kind === 'waste' ? 'WST' : 'ADJ'}-${String(Date.now()).slice(-5)}`,
      reason: params.reason,
      userId: params.user.id,
      userName: params.user.name,
      createdAt: nowIso,
    });

    await db.auditLogs.add({
      id: uid('aud'),
      branchId: params.branchId,
      userId: params.user.id,
      userName: params.user.name,
      action: params.kind === 'waste' ? 'WASTE_SHRINKAGE_LOGGED' : 'STOCK_ADJUSTMENT',
      entityType: 'Product',
      entityId: prod.sku,
      oldValue: `Stock: ${currentTotal}`,
      newValue: `Stock: ${balanceAfter} (${params.reason})`,
      severity: params.kind === 'waste' ? 'warning' : 'info',
      createdAt: nowIso,
    });
  });
}

/**
 * Cash Shift Operations: Open, Cash-In, Safe Drop, No-Sale Drawer, Blind Close & Variance (J-01, J-02, M-03)
 */
export async function recordCashMovementTransaction(params: {
  shiftId: string;
  branchId: string;
  type: CashMovement['type'];
  amountCents: number;
  reason: string;
  user: User;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.transaction('rw', db.tables, async () => {
    const shift = await db.cashShifts.get(params.shiftId);
    const settings = (await db.settings.get('default'))!;
    if (!shift) throw new Error('No open shift found');

    await db.cashMovements.add({
      id: uid('cm'),
      shiftId: shift.id,
      branchId: params.branchId,
      type: params.type,
      amountCents: params.amountCents,
      reason: params.reason,
      userId: params.user.id,
      userName: params.user.name,
      createdAt: nowIso,
    });

    if (params.type === 'cash_in') {
      await db.cashShifts.update(shift.id, {
        cashInTotalCents: shift.cashInTotalCents + params.amountCents,
        expectedCashCents: shift.expectedCashCents + params.amountCents,
      });
    } else if (params.type === 'safe_drop') {
      await db.cashShifts.update(shift.id, {
        safeDropsTotalCents: shift.safeDropsTotalCents + params.amountCents,
        expectedCashCents: shift.expectedCashCents - params.amountCents,
      });
    } else if (params.type === 'no_sale_open') {
      const nextCount = shift.noSaleDrawerCount + 1;
      await db.cashShifts.update(shift.id, { noSaleDrawerCount: nextCount });
      if (nextCount > settings.fraudMaxNoSaleDrawerOpens) {
        await db.fraudAlerts.add({
          id: uid('frd'),
          branchId: params.branchId,
          rule: 'NO_SALE_DRAWER_ABUSE',
          title: `Cash Drawer Opened ${nextCount}× Without Sale`,
          details: `${params.user.name} exceeded limit of ${settings.fraudMaxNoSaleDrawerOpens} No-Sale drawer opens in one shift.`,
          cashierId: params.user.id,
          cashierName: params.user.name,
          severity: 'warning',
          acknowledged: false,
          createdAt: nowIso,
        });
      }
    }

    await db.auditLogs.add({
      id: uid('aud'),
      branchId: params.branchId,
      userId: params.user.id,
      userName: params.user.name,
      action: params.type.toUpperCase(),
      entityType: 'CashShift',
      entityId: shift.id,
      newValue: `${params.type === 'no_sale_open' ? 'No-Sale Drawer Open' : `Rs. ${(params.amountCents / 100).toFixed(2)}`} · ${params.reason}`,
      severity: params.type === 'no_sale_open' ? 'warning' : 'info',
      createdAt: nowIso,
    });
  });
}

export async function closeCashShiftTransaction(params: {
  shiftId: string;
  countedCashCents: number;
  denominations: Record<string, number>;
  varianceNote?: string;
  user: User;
}): Promise<CashShift> {
  const nowIso = new Date().toISOString();
  return db.transaction('rw', db.tables, async () => {
    const shift = await db.cashShifts.get(params.shiftId);
    const settings = (await db.settings.get('default'))!;
    if (!shift) throw new Error('Shift not found');

    const varianceCents = params.countedCashCents - shift.expectedCashCents;
    const closed: CashShift = {
      ...shift,
      status: 'closed',
      countedCashCents: params.countedCashCents,
      varianceCents,
      denominations: params.denominations,
      varianceNote: params.varianceNote,
      closedAt: nowIso,
    };
    await db.cashShifts.put(closed);

    if (varianceCents < -settings.fraudCashShortageAlertCents) {
      await db.fraudAlerts.add({
        id: uid('frd'),
        branchId: shift.branchId,
        rule: 'CASH_SHORTAGE',
        title: `Cash Register Shortage: Rs. ${(Math.abs(varianceCents) / 100).toFixed(2)}`,
        details: `Shift closed by ${params.user.name}. Expected Rs. ${(shift.expectedCashCents / 100).toFixed(2)}, Counted Rs. ${(params.countedCashCents / 100).toFixed(2)}.`,
        cashierId: params.user.id,
        cashierName: params.user.name,
        severity: 'critical',
        acknowledged: false,
        createdAt: nowIso,
      });
    }

    await db.auditLogs.add({
      id: uid('aud'),
      branchId: shift.branchId,
      userId: params.user.id,
      userName: params.user.name,
      action: 'SHIFT_CLOSED',
      entityType: 'CashShift',
      entityId: shift.id,
      oldValue: `Expected Rs. ${(shift.expectedCashCents / 100).toFixed(2)}`,
      newValue: `Counted Rs. ${(params.countedCashCents / 100).toFixed(2)} (Variance: Rs. ${(varianceCents / 100).toFixed(2)})`,
      severity: Math.abs(varianceCents) > settings.cashVarianceToleranceCents ? 'warning' : 'info',
      createdAt: nowIso,
    });

    return closed;
  });
}

/**
 * Sync Offline Queue chronologically when connectivity restores (M-04, Workflow 4)
 */
export async function flushOfflineSyncQueue(): Promise<number> {
  const queued = await db.offlineSyncQueue.where('status').equals('queued').sortBy('createdAt');
  if (queued.length === 0) return 0;
  const nowIso = new Date().toISOString();

  await db.transaction('rw', [db.offlineSyncQueue, db.sales], async () => {
    for (const item of queued) {
      await db.offlineSyncQueue.update(item.id, { status: 'synced', syncedAt: nowIso });
      if (item.entityType === 'sale') {
        await db.sales.update(item.entityId, { synced: true });
      }
    }
  });
  return queued.length;
}
