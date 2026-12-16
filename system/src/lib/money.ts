// Exact integer-cent currency & milli-unit weight arithmetic (§7.3)
// Prevents IEEE-754 floating-point drift on monetary or weight totals.

import type { TaxClass } from '../types/pos';

export function toCents(amountMajor: number | string): number {
  const n = typeof amountMajor === 'string' ? parseFloat(amountMajor.replace(/,/g, '')) : amountMajor;
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function toMilliUnits(qty: number): number {
  if (!Number.isFinite(qty)) return 0;
  return Math.round(qty * 1000);
}

export function fromMilliUnits(milli: number): number {
  return Math.round(milli) / 1000;
}

/** Exact multiplication of unit price (cents) * quantity (up to 3 decimals) */
export function multiplyPriceByQty(unitPriceCents: number, qty: number): number {
  const qtyMilli = toMilliUnits(qty);
  return Math.round((Math.round(unitPriceCents) * qtyMilli) / 1000);
}

/** Exact percentage of a cent amount */
export function percentOfCents(amountCents: number, percent: number): number {
  if (!Number.isFinite(percent) || percent <= 0) return 0;
  return Math.round((Math.round(amountCents) * percent) / 100);
}

/**
 * Exact tax calculation supporting grocery Tax-Inclusive, Tax-Exclusive, and Tax-Exempt.
 * Returns { netBaseCents, taxCents, totalCents }
 */
export function computeTaxBreakdown(
  netAfterDiscountCents: number,
  taxClass: TaxClass,
  taxRate: number
): { netBaseCents: number; taxCents: number; totalCents: number } {
  const cleanNet = Math.max(0, Math.round(netAfterDiscountCents));
  if (taxClass === 'exempt' || !taxRate || taxRate <= 0) {
    return { netBaseCents: cleanNet, taxCents: 0, totalCents: cleanNet };
  }
  if (taxClass === 'inclusive') {
    // Price already includes tax: tax = total * rate / (100 + rate)
    const taxCents = Math.round((cleanNet * taxRate) / (100 + taxRate));
    return {
      netBaseCents: cleanNet - taxCents,
      taxCents,
      totalCents: cleanNet,
    };
  }
  // exclusive
  const taxCents = Math.round((cleanNet * taxRate) / 100);
  return {
    netBaseCents: cleanNet,
    taxCents,
    totalCents: cleanNet + taxCents,
  };
}

export function formatMoney(cents: number, symbol = 'Rs.', decimals = 2): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const sign = safe < 0 ? '-' : '';
  const absVal = Math.abs(safe) / 100;
  const formatted = absVal.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}${symbol} ${formatted}`;
}

export function formatQty(qty: number, isWeighted: boolean, unit = 'pcs'): string {
  if (isWeighted || unit === 'kg' || unit === 'L') {
    return `${qty.toFixed(3)} ${unit}`;
  }
  const rounded = Math.round(qty * 1000) / 1000;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded.toFixed(2)}`;
}

/**
 * Smart Quick-Cash Denomination generator (C-11)
 * Given a bill total in cents (e.g., Rs. 1,340 -> 134000), returns 4 smart one-tap buttons:
 * Exact + 3 sensible higher cash note combinations (e.g., 1500, 2000, 5000).
 */
export function getSmartQuickCashCents(totalCents: number): number[] {
  const total = Math.max(0, Math.round(totalCents));
  if (total === 0) return [0];

  const results: number[] = [total];
  const steps = [
    100_00, // Rs 100
    500_00, // Rs 500
    1000_00, // Rs 1,000
    2000_00, // Rs 2,000
    5000_00, // Rs 5,000
    10000_00, // Rs 10,000
  ];

  const candidates = new Set<number>();
  for (const step of steps) {
    const next = Math.ceil(total / step) * step;
    if (next > total) candidates.add(next);
  }
  // Also common single Sri Lankan notes strictly above total
  for (const note of [500_00, 1000_00, 2000_00, 5000_00, 10000_00]) {
    if (note > total) candidates.add(note);
  }

  const sorted = Array.from(candidates).sort((a, b) => a - b);
  for (const c of sorted) {
    if (results.length >= 4) break;
    results.push(c);
  }
  return results;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00`);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function daysUntil(isoDate?: string): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00`).getTime();
  const now = new Date(`${todayIsoDate()}T00:00:00`).getTime();
  return Math.round((target - now) / (1000 * 60 * 60 * 24));
}

export function simplePinHash(pin: string): string {
  // Deterministic non-reversible lightweight hash for browser-offline PIN verification
  let hash = 2166136261;
  const salted = `freshmart_pos_v2::${pin}`;
  for (let i = 0; i < salted.length; i++) {
    hash ^= salted.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
