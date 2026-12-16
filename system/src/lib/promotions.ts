// Automated Grocery Promotions Engine (C-04)
// Supports BOGO, Mix & Match, Combo Bundles, Bulk Tier Pricing, Near-Expiry Auto-Markdowns, Happy Hour & Coupons.

import type { CartItem, Product, Promotion, StockBatch } from '../types/pos';
import { computeTaxBreakdown, daysUntil, multiplyPriceByQty, percentOfCents } from './money';

export interface EvaluatedCartTotals {
  items: CartItem[];
  subtotalCents: number;
  itemDiscountTotalCents: number;
  promoDiscountTotalCents: number;
  billDiscountCents: number;
  bottleDepositTotalCents: number;
  taxTotalCents: number;
  grandTotalCents: number;
  appliedPromos: string[];
  couponAppliedLabel?: string;
}

export function evaluateCartWithPromotions(params: {
  rawItems: CartItem[];
  promotions: Promotion[];
  productsById: Map<string, Product>;
  batchesById: Map<string, StockBatch>;
  branchId: string;
  promotionsEnabled: boolean;
  bottleDepositsEnabled: boolean;
  billDiscountPercent: number;
  billDiscountFixedCents: number;
  couponCode?: string;
}): EvaluatedCartTotals {
  const {
    rawItems,
    promotions,
    productsById,
    batchesById,
    branchId,
    promotionsEnabled,
    bottleDepositsEnabled,
    billDiscountPercent,
    billDiscountFixedCents,
    couponCode,
  } = params;

  const activePromos = promotionsEnabled
    ? promotions.filter((p) => {
        if (!p.active) return false;
        if (p.branchIds && p.branchIds.length > 0 && !p.branchIds.includes(branchId)) return false;
        return true;
      })
    : [];

  const appliedPromoSet = new Set<string>();

  // Deep clone items and reset promo fields before re-evaluation
  const items: CartItem[] = rawItems.map((it) => ({
    ...it,
    promoDiscountCents: 0,
    promoLabel: undefined,
  }));

  // 1. Item-level promos: BOGO, Bulk Tier, Near-Expiry Auto-Markdown, Happy Hour
  for (const item of items) {
    const prod = productsById.get(item.productId);
    const batch = item.batchId ? batchesById.get(item.batchId) : undefined;
    const grossCents = multiplyPriceByQty(item.unitPriceCents, item.qty);

    // Check explicit batch clearance discount first (set from Expiry Dashboard F-09 / O-04)
    if (batch?.clearanceDiscountPercent && batch.clearanceDiscountPercent > 0) {
      const disc = percentOfCents(grossCents, batch.clearanceDiscountPercent);
      if (disc > item.promoDiscountCents) {
        item.promoDiscountCents = disc;
        item.promoLabel = `Clearance ${batch.clearanceDiscountPercent}% Off`;
        appliedPromoSet.add(item.promoLabel);
      }
    }

    for (const promo of activePromos) {
      // Near-Expiry Auto-Markdown
      if (promo.type === 'near_expiry' && batch?.expiryDate && promo.nearExpiryDays && promo.discountPercent) {
        const left = daysUntil(batch.expiryDate);
        if (left !== null && left >= 0 && left <= promo.nearExpiryDays) {
          const disc = percentOfCents(grossCents, promo.discountPercent);
          if (disc > item.promoDiscountCents) {
            item.promoDiscountCents = disc;
            item.promoLabel = `${promo.name} (-${promo.discountPercent}%)`;
            appliedPromoSet.add(promo.name);
          }
        }
      }

      // BOGO: Buy X Get Y Free on matching product
      if (
        promo.type === 'bogo' &&
        promo.productIds?.includes(item.productId) &&
        promo.buyQty &&
        promo.getQty
      ) {
        const bundleSize = promo.buyQty + promo.getQty;
        const intQty = Math.floor(item.qty);
        if (intQty >= bundleSize) {
          const freeUnits = Math.floor(intQty / bundleSize) * promo.getQty;
          const disc = multiplyPriceByQty(item.unitPriceCents, freeUnits);
          if (disc > item.promoDiscountCents) {
            item.promoDiscountCents = disc;
            item.promoLabel = `🎉 ${promo.name}`;
            appliedPromoSet.add(promo.name);
          }
        }
      }

      // Bulk Tier Pricing (e.g. 6+ eggs -> Rs 40 instead of Rs 45)
      if (
        promo.type === 'bulk_tier' &&
        promo.productIds?.includes(item.productId) &&
        promo.minQty &&
        item.qty >= promo.minQty
      ) {
        let disc = 0;
        if (promo.overrideUnitPriceCents && promo.overrideUnitPriceCents < item.unitPriceCents) {
          disc = multiplyPriceByQty(item.unitPriceCents - promo.overrideUnitPriceCents, item.qty);
        } else if (promo.discountPercent) {
          disc = percentOfCents(grossCents, promo.discountPercent);
        }
        if (disc > item.promoDiscountCents) {
          item.promoDiscountCents = disc;
          item.promoLabel = `📦 ${promo.name}`;
          appliedPromoSet.add(promo.name);
        }
      }

      // Happy Hour category markdown
      if (
        promo.type === 'happy_hour' &&
        promo.categoryId &&
        prod?.categoryId === promo.categoryId &&
        promo.discountPercent
      ) {
        const disc = percentOfCents(grossCents, promo.discountPercent);
        if (disc > item.promoDiscountCents) {
          item.promoDiscountCents = disc;
          item.promoLabel = `⏰ ${promo.name}`;
          appliedPromoSet.add(promo.name);
        }
      }
    }
  }

  // 2. Multi-item Mix & Match by category
  for (const promo of activePromos) {
    if (promo.type === 'mix_match' && promo.categoryId && promo.minQty && promo.discountPercent) {
      const matchingItems = items.filter((it) => productsById.get(it.productId)?.categoryId === promo.categoryId);
      const totalCount = matchingItems.reduce((acc, it) => acc + (it.isWeighted ? 1 : it.qty), 0);
      if (totalCount >= promo.minQty) {
        for (const it of matchingItems) {
          const grossCents = multiplyPriceByQty(it.unitPriceCents, it.qty);
          const disc = percentOfCents(grossCents, promo.discountPercent);
          if (disc > it.promoDiscountCents) {
            it.promoDiscountCents = disc;
            it.promoLabel = `✨ ${promo.name}`;
            appliedPromoSet.add(promo.name);
          }
        }
      }
    }
  }

  // 3. Combo Bundles (requires all productIds in cart)
  for (const promo of activePromos) {
    if (promo.type === 'combo' && promo.productIds && promo.productIds.length >= 2 && promo.discountFixedCents) {
      const matchedLines = promo.productIds
        .map((pid) => items.find((it) => it.productId === pid && it.qty >= 1))
        .filter((x): x is CartItem => Boolean(x));

      if (matchedLines.length === promo.productIds.length) {
        const comboSets = Math.min(...matchedLines.map((l) => Math.floor(l.qty)));
        if (comboSets >= 1) {
          const totalComboSave = promo.discountFixedCents * comboSets;
          const anchor = matchedLines[0];
          if (totalComboSave > anchor.promoDiscountCents) {
            anchor.promoDiscountCents = totalComboSave;
            anchor.promoLabel = `🧺 ${promo.name}`;
            appliedPromoSet.add(promo.name);
          }
        }
      }
    }
  }

  // 4. Recompute every line item's manual discount, tax, and lineTotal
  let subtotalCents = 0;
  let itemDiscountTotalCents = 0;
  let promoDiscountTotalCents = 0;
  let bottleDepositTotalCents = 0;
  let lineTaxTotalCents = 0;
  let preBillTotalCents = 0;

  for (const item of items) {
    const grossCents = multiplyPriceByQty(item.unitPriceCents, item.qty);
    subtotalCents += grossCents;

    const manualDisc =
      item.manualDiscountPercent > 0
        ? percentOfCents(grossCents, item.manualDiscountPercent)
        : Math.min(grossCents, Math.max(0, item.manualDiscountCents));

    item.manualDiscountCents = manualDisc;
    const cappedPromo = Math.min(Math.max(0, grossCents - manualDisc), item.promoDiscountCents);
    item.promoDiscountCents = cappedPromo;

    const netAfterItemDisc = Math.max(0, grossCents - manualDisc - cappedPromo);
    const { taxCents, totalCents } = computeTaxBreakdown(netAfterItemDisc, item.taxClass, item.taxRate);
    item.taxAmountCents = taxCents;
    item.lineTotalCents = totalCents;

    itemDiscountTotalCents += manualDisc;
    promoDiscountTotalCents += cappedPromo;
    lineTaxTotalCents += taxCents;
    preBillTotalCents += totalCents;

    if (bottleDepositsEnabled && item.bottleDepositCents && item.bottleDepositCents > 0) {
      bottleDepositTotalCents += multiplyPriceByQty(item.bottleDepositCents, Math.ceil(item.qty));
    }
  }

  // 5. Bill-level manual discount + Coupon Code
  let billDiscountCents = 0;
  if (billDiscountPercent > 0) {
    billDiscountCents += percentOfCents(preBillTotalCents, billDiscountPercent);
  }
  if (billDiscountFixedCents > 0) {
    billDiscountCents += Math.round(billDiscountFixedCents);
  }

  let couponAppliedLabel: string | undefined;
  const cleanCode = couponCode?.trim().toUpperCase();
  if (cleanCode) {
    const matchedCoupon = activePromos.find(
      (p) => p.type === 'coupon' && p.couponCode?.toUpperCase() === cleanCode
    );
    if (matchedCoupon) {
      const couponSave = matchedCoupon.discountPercent
        ? percentOfCents(Math.max(0, preBillTotalCents - billDiscountCents), matchedCoupon.discountPercent)
        : matchedCoupon.discountFixedCents ?? 0;
      billDiscountCents += couponSave;
      couponAppliedLabel = `${matchedCoupon.name} (${cleanCode})`;
      appliedPromoSet.add(couponAppliedLabel);
    }
  }

  billDiscountCents = Math.min(preBillTotalCents, Math.max(0, billDiscountCents));

  // Scale tax proportionally if bill discount was applied
  let finalTaxTotalCents = lineTaxTotalCents;
  if (billDiscountCents > 0 && preBillTotalCents > 0) {
    const ratio = (preBillTotalCents - billDiscountCents) / preBillTotalCents;
    finalTaxTotalCents = Math.round(lineTaxTotalCents * ratio);
  }

  const grandTotalCents = Math.max(0, preBillTotalCents - billDiscountCents) + bottleDepositTotalCents;

  return {
    items,
    subtotalCents,
    itemDiscountTotalCents,
    promoDiscountTotalCents,
    billDiscountCents,
    bottleDepositTotalCents,
    taxTotalCents: finalTaxTotalCents,
    grandTotalCents,
    appliedPromos: Array.from(appliedPromoSet),
    couponAppliedLabel,
  };
}
