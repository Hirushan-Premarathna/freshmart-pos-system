// Exact BigInt minor-unit money & milli-unit weight arithmetic (§7.3)
// Mirrors frontend `system/src/lib/money.ts` with 64-bit integer precision.

export type TaxClassValue = 'inclusive' | 'exclusive' | 'exempt';

/**
 * Half-away-from-zero integer division matching JS Math.round(n / d) for positive values.
 */
export function roundDivBigInt(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new Error('Division by zero in financial calculation.');
  }
  const negative = (numerator < 0n) !== (denominator < 0n);
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDen = denominator < 0n ? -denominator : denominator;
  const quotient = (absNum + absDen / 2n) / absDen;
  return negative ? -quotient : quotient;
}

/**
 * Converts a decimal quantity (e.g. 0.750 kg or "1.250") to exact milli-units (750n, 1250n).
 */
export function toMilliUnitsBigInt(qty: number | string): bigint {
  const str = typeof qty === 'number' ? qty.toFixed(3) : qty.trim();
  const parsed = Number(str);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid numeric quantity: ${qty}`);
  }
  return BigInt(Math.round(parsed * 1000));
}

/**
 * Exact multiplication of unit price in cents * quantity (up to 3 decimals).
 * Example: Rs. 380.00/kg (38000n) * 0.750 kg (750n milli) = 28500n (Rs. 285.00 exact).
 */
export function multiplyPriceByQtyBigInt(unitPriceCents: bigint, qty: number | string): bigint {
  const qtyMilli = toMilliUnitsBigInt(qty);
  return roundDivBigInt(unitPriceCents * qtyMilli, 1000n);
}

/**
 * Exact percentage calculation (supports 2 decimal places on rate, e.g. 18.00% or 2.50%).
 */
export function percentOfCentsBigInt(amountCents: bigint, percent: number | string): bigint {
  const rateNum = typeof percent === 'string' ? Number(percent) : percent;
  if (!Number.isFinite(rateNum) || rateNum <= 0) return 0n;
  const rateBps = BigInt(Math.round(rateNum * 100)); // 18.00% -> 1800n
  return roundDivBigInt(amountCents * rateBps, 10000n);
}

/**
 * Exact grocery tax breakdown for Tax-Inclusive, Tax-Exclusive, and Tax-Exempt lines.
 */
export function computeTaxBreakdownBigInt(
  netAfterDiscountCents: bigint,
  taxClass: TaxClassValue,
  taxRatePercent: number | string,
): { netBaseCents: bigint; taxCents: bigint; totalCents: bigint } {
  const cleanNet = netAfterDiscountCents > 0n ? netAfterDiscountCents : 0n;
  const rateNum = typeof taxRatePercent === 'string' ? Number(taxRatePercent) : taxRatePercent;

  if (taxClass === 'exempt' || !Number.isFinite(rateNum) || rateNum <= 0) {
    return { netBaseCents: cleanNet, taxCents: 0n, totalCents: cleanNet };
  }

  const rateBps = BigInt(Math.round(rateNum * 100)); // 18.00% -> 1800n
  if (taxClass === 'inclusive') {
    // Price already includes tax: tax = total * rate / (100 + rate)
    const taxCents = roundDivBigInt(cleanNet * rateBps, 10000n + rateBps);
    return {
      netBaseCents: cleanNet - taxCents,
      taxCents,
      totalCents: cleanNet,
    };
  }

  // Tax-exclusive
  const taxCents = roundDivBigInt(cleanNet * rateBps, 10000n);
  return {
    netBaseCents: cleanNet,
    taxCents,
    totalCents: cleanNet + taxCents,
  };
}

/**
 * Computes effective unit cost when supplier provides free/bonus trade units (Module G-03).
 * Example: Paid 10 units @ Rs. 100.00 + 2 free bonus -> paid cost spread across 12 total units.
 */
export function computeEffectiveGrnUnitCost(
  unitCostCents: bigint,
  receivedQty: number | string,
  freeBonusQty: number | string,
): bigint {
  const paidMilli = toMilliUnitsBigInt(receivedQty);
  const freeMilli = toMilliUnitsBigInt(freeBonusQty);
  const totalMilli = paidMilli + freeMilli;
  if (totalMilli <= 0n || freeMilli <= 0n) {
    return unitCostCents;
  }
  return roundDivBigInt(unitCostCents * paidMilli, totalMilli);
}

/**
 * Computes customer loyalty tier matching frontend thresholds.
 */
export function computeCustomerTier(lifetimeSpendCents: bigint): 'Bronze' | 'Silver' | 'Gold' | 'Platinum' {
  if (lifetimeSpendCents >= 500000_00n) return 'Platinum';
  if (lifetimeSpendCents >= 150000_00n) return 'Gold';
  if (lifetimeSpendCents >= 40000_00n) return 'Silver';
  return 'Bronze';
}
