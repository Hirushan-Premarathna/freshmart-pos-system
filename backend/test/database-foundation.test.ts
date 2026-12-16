import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateSecureToken, hashSecret, sha256Hex, verifySecret } from '../src/common/crypto';
import { serializeFinancialValue } from '../src/common/interceptors/bigint-serializer.interceptor';
import {
  computeEffectiveGrnUnitCost,
  computeTaxBreakdownBigInt,
  multiplyPriceByQtyBigInt,
  percentOfCentsBigInt,
} from '../src/common/money';
import { assertValidUuid, uuidv7 } from '../src/common/uuidv7';

describe('Commercial Exact BigInt Money & Tax Arithmetic (§7.3)', () => {
  it('computes weighed grocery produce and percentages with zero floating-point drift', () => {
    // 0.750 kg @ Rs. 380.00/kg = Rs. 285.00 exact
    expect(multiplyPriceByQtyBigInt(380_00n, 0.75)).toBe(285_00n);
    // 0.333 kg @ Rs. 420.00/kg = Rs. 139.86 exact
    expect(multiplyPriceByQtyBigInt(420_00n, '0.333')).toBe(139_86n);
    // 2.50% SSCL on Rs. 10,000.00 = Rs. 250.00 exact
    expect(percentOfCentsBigInt(10000_00n, 2.5)).toBe(250_00n);
  });

  it('computes Tax-Inclusive, Tax-Exclusive, and Tax-Exempt accurately', () => {
    expect(computeTaxBreakdownBigInt(1180_00n, 'inclusive', 18)).toEqual({
      netBaseCents: 1000_00n,
      taxCents: 180_00n,
      totalCents: 1180_00n,
    });
    expect(computeTaxBreakdownBigInt(1000_00n, 'exclusive', 18)).toEqual({
      netBaseCents: 1000_00n,
      taxCents: 180_00n,
      totalCents: 1180_00n,
    });
    expect(computeTaxBreakdownBigInt(380_00n, 'exempt', 18)).toEqual({
      netBaseCents: 380_00n,
      taxCents: 0n,
      totalCents: 380_00n,
    });
  });

  it('spreads GRN paid cost across paid + free bonus trade units (Module G-03)', () => {
    // 10 paid @ Rs. 120.00 + 2 free = 12 units -> effective Rs. 100.00/unit
    expect(computeEffectiveGrnUnitCost(120_00n, 10, 2)).toBe(100_00n);
    expect(computeEffectiveGrnUnitCost(120_00n, 10, 0)).toBe(120_00n);
  });

  it('serializes BigInt and nested financial payloads cleanly for JSON API responses', () => {
    const out = serializeFinancialValue({
      grandTotalCents: 2845_00n,
      hugeValue: 9007199254740999n,
      nested: [{ amountCents: 100_00n }],
    });
    expect(out).toEqual({
      grandTotalCents: 284500,
      hugeValue: '9007199254740999',
      nested: [{ amountCents: 10000 }],
    });
  });
});

describe('Security Primitives: UUIDv7 & OWASP scrypt Hashing', () => {
  it('generates valid, time-ordered RFC 9562 UUIDv7 keys', () => {
    const ids = Array.from({ length: 25 }, () => uuidv7());
    for (const id of ids) {
      expect(assertValidUuid(id)).toBe(id);
      expect(id[14]).toBe('7'); // version 7 nibble
      expect(['8', '9', 'a', 'b']).toContain(id[19]); // RFC variant nibble
    }
    const sorted = [...ids].sort();
    expect(ids).toEqual(sorted);
  });

  it('hashes and verifies passwords & staff PINs with unique random salts', async () => {
    const h1 = await hashSecret('FreshMart@2026');
    const h2 = await hashSecret('FreshMart@2026');
    expect(h1).not.toBe(h2);
    expect(await verifySecret('FreshMart@2026', h1)).toBe(true);
    expect(await verifySecret('WrongPassword', h1)).toBe(false);

    const token = generateSecureToken(32);
    expect(sha256Hex(token)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('Commercial PostgreSQL Schema & Row-Level Security Audit', () => {
  const schemaPath = resolve(__dirname, '../prisma/schema.prisma');
  const hardeningSqlPath = resolve(
    __dirname,
    '../prisma/migrations/20261216000002_rls_integrity_indexes/migration.sql',
  );

  const schemaContent = readFileSync(schemaPath, 'utf8');
  const hardeningSql = readFileSync(hardeningSqlPath, 'utf8');

  it('prohibits IEEE-754 Float types anywhere in schema.prisma (§7.3)', () => {
    expect(schemaContent).not.toMatch(/\bFloat\b/);
  });

  it('ensures EVERY tenant-scoped Prisma model maps to a table protected by PostgreSQL FORCE RLS', () => {
    const modelBlocks = [...schemaContent.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
    expect(modelBlocks.length).toBe(65);

    const tenantScopedTables: string[] = [];

    for (const [, modelName, body] of modelBlocks) {
      const mapMatch = body.match(/@@map\("([^"]+)"\)/);
      expect(mapMatch, `Model ${modelName} must define @@map("snake_case")`).toBeTruthy();
      const tableName = mapMatch![1];

      if (modelName === 'Tenant') {
        expect(hardeningSql).toContain('ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;');
        expect(hardeningSql).toContain('ALTER TABLE tenants FORCE ROW LEVEL SECURITY;');
      } else {
        expect(
          body,
          `Tenant-scoped model ${modelName} (${tableName}) must have a tenantId column`,
        ).toMatch(/\btenantId\s+String\b/);
        tenantScopedTables.push(tableName);
      }
    }

    expect(tenantScopedTables.length).toBe(64);
    for (const tbl of tenantScopedTables) {
      expect(
        hardeningSql,
        `Table "${tbl}" is missing from the PostgreSQL RLS hardening migration!`,
      ).toContain(`'${tbl}'`);
    }
  });

  it('enforces append-only immutability triggers & privilege revocation on all 6 financial/audit ledgers', () => {
    const ledgers = [
      'stock_ledger',
      'cogs_adjustments',
      'supplier_ledger',
      'customer_credit_ledger',
      'loyalty_ledger',
      'audit_logs',
    ];

    for (const ledger of ledgers) {
      expect(hardeningSql).toContain(`BEFORE UPDATE OR DELETE ON ${ledger}`);
      expect(hardeningSql).toContain(`REVOKE UPDATE, DELETE ON ${ledger} FROM pos_app;`);
    }
  });
});
