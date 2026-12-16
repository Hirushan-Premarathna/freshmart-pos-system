import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  computeTaxBreakdown,
  formatMoney,
  getSmartQuickCashCents,
  multiplyPriceByQty,
  toCents,
  todayIsoDate,
} from '../lib/money';
import {
  findProductByScalePlu,
  generateInternalEan13,
  generateTenDigitScaleBarcode,
  generateWeightScaleBarcode,
  normalizePlu,
  parseQuantityMultiplierInput,
  parseScaleBarcode,
} from '../lib/barcode';
import { evaluateCartWithPromotions } from '../lib/promotions';
import {
  buildOwnerMagicSetupUrl,
  generateRandomSyncSecret,
  isOwnerCloudReady,
} from '../lib/ownerCloudSync';
import { resolveNegativeStockAllowed, summarizeProductStock } from '../services/posEngine';
import type { Branch, BusinessSettings, CartItem, Product, Promotion, StockBatch } from '../types/pos';

describe('Exact Decimal Money & Weight Arithmetic (§7.3)', () => {
  it('avoids floating point drift on 19.99 + 0.01 and weighted produce totals', () => {
    const a = toCents(19.99);
    const b = toCents(0.01);
    expect(a + b).toBe(2000);
    expect(formatMoney(a + b, 'Rs.')).toBe('Rs. 20.00');
    // 0.750 kg @ Rs. 380.00/kg = Rs. 285.00 exact
    expect(multiplyPriceByQty(380_00, 0.75)).toBe(285_00);
    // 0.333 kg @ Rs. 420.00/kg = Rs. 139.86 exact
    expect(multiplyPriceByQty(420_00, 0.333)).toBe(139_86);
  });

  it('computes Tax-Inclusive, Tax-Exclusive, and Tax-Exempt accurately', () => {
    const incl = computeTaxBreakdown(1180_00, 'inclusive', 18);
    expect(incl.totalCents).toBe(1180_00);
    expect(incl.taxCents).toBe(180_00);
    expect(incl.netBaseCents).toBe(1000_00);

    const excl = computeTaxBreakdown(1000_00, 'exclusive', 18);
    expect(excl.totalCents).toBe(1180_00);
    expect(excl.taxCents).toBe(180_00);

    const exempt = computeTaxBreakdown(380_00, 'exempt', 18);
    expect(exempt.taxCents).toBe(0);
    expect(exempt.totalCents).toBe(380_00);
  });

  it('generates smart Sri Lankan quick-cash denomination buttons (C-11)', () => {
    const btns = getSmartQuickCashCents(1340_00);
    expect(btns[0]).toBe(1340_00);
    expect(btns).toContain(1500_00);
    expect(btns).toContain(2000_00);
    expect(btns.length).toBe(4);
  });
});

describe('Barcode, Weight-Scale EAN-13 & Multiplier Parsing (B-03, C-02, C-03)', () => {
  it('generates valid 13-digit internal EAN-13 barcodes', () => {
    const code = generateInternalEan13(123456789);
    expect(code).toMatch(/^\d{13}$/);
    expect(code.startsWith('299')).toBe(true);
  });

  it('encodes and decodes produce weighing scale EAN-13 labels', () => {
    const scaleLabel = generateWeightScaleBarcode('101', 0.75);
    const parsed = parseScaleBarcode(scaleLabel);
    expect(parsed.isWeightBarcode).toBe(true);
    expect(parsed.format).toBe('ean13');
    expect(parsed.plu).toBe('101');
    expect(parsed.weightKg).toBe(0.75);
  });

  it('encodes, decodes, and matches 10-digit weighing scale barcodes ([5-digit PLU][5-digit grams])', () => {
    // White Rice PLU 12, weight 2.565 kg -> 0001202565
    const generated = generateTenDigitScaleBarcode('12', 2.565);
    expect(generated).toBe('0001202565');
    expect(generated.length).toBe(10);

    const parsed = parseScaleBarcode('0001202565');
    expect(parsed.isWeightBarcode).toBe(true);
    expect(parsed.format).toBe('10digit');
    expect(parsed.plu).toBe('12');
    expect(parsed.pluPadded).toBe('00012');
    expect(parsed.weightKg).toBe(2.565);

    // Also verifies zero-padded PLU normalization and catalog matching
    expect(normalizePlu('00012')).toBe('12');
    const catalog = [
      { id: 'rice', plu: '12', isWeighted: true, barcodes: [] },
      { id: 'sugar', plu: '00045', isWeighted: true, barcodes: [] },
      { id: 'dhal', plu: undefined, isWeighted: true, barcodes: ['0008801000'] },
    ];
    expect(findProductByScalePlu(catalog, '00012')?.id).toBe('rice');
    expect(findProductByScalePlu(catalog, '45')?.id).toBe('sugar');
    expect(findProductByScalePlu(catalog, '88')?.id).toBe('dhal');

    // Rejects 10-digit codes with zero weight or zero PLU
    expect(parseScaleBarcode('0001200000').isWeightBarcode).toBe(false);
    expect(parseScaleBarcode('0000002565').isWeightBarcode).toBe(false);
  });

  it('parses Qty*Barcode multipliers cleanly', () => {
    expect(parseQuantityMultiplierInput('6*4791000010015')).toEqual({
      qty: 6,
      query: '4791000010015',
    });
    expect(parseQuantityMultiplierInput('2.5x101')).toEqual({
      qty: 2.5,
      query: '101',
    });
    expect(parseQuantityMultiplierInput('4791000010015')).toEqual({
      qty: 1,
      query: '4791000010015',
    });
  });
});

describe('Automated Grocery Promotions Engine (C-04)', () => {
  const baseProd = (id: string, cat: string, price: number): Product => ({
    id,
    sku: id,
    name: id,
    categoryId: cat,
    brand: 'Test',
    barcodes: [],
    unit: 'pack',
    purchaseToBaseFactor: 1,
    isWeighted: false,
    tareWeightKg: 0,
    costCents: Math.round(price * 0.75),
    sellingPriceCents: price,
    mrpCents: price,
    minAllowedPriceCents: Math.round(price * 0.8),
    taxClass: 'inclusive',
    taxRate: 18,
    reorderLevel: 10,
    negativeStockPolicy: 'inherit',
    trackExpiry: true,
    isFavorite: false,
    emoji: '🍪',
    imageColor: '#000',
    archived: false,
    createdAt: new Date().toISOString(),
  });

  const makeCartLine = (id: string, prodId: string, qty: number, price: number, batchId?: string): CartItem => ({
    id,
    productId: prodId,
    sku: prodId,
    name: prodId,
    unit: 'pack',
    isWeighted: false,
    qty,
    batchId,
    mrpCents: price,
    unitPriceCents: price,
    unitCostCents: Math.round(price * 0.75),
    manualDiscountCents: 0,
    manualDiscountPercent: 0,
    promoDiscountCents: 0,
    taxClass: 'inclusive',
    taxRate: 18,
    taxAmountCents: 0,
    lineTotalCents: multiplyPriceByQty(price, qty),
  });

  it('applies BOGO, Bulk Tier, Combo Bundle, Near-Expiry, and Coupon Code accurately', () => {
    const pMunchee = baseProd('prod_munchee', 'cat_snacks', 220_00);
    const pEggs = baseProd('prod_eggs', 'cat_dairy', 45_00);
    const pBread = baseProd('prod_bread', 'cat_bakery', 150_00);
    const pAstra = baseProd('prod_astra', 'cat_bakery', 540_00);
    const pMilk = baseProd('prod_milk', 'cat_dairy', 500_00);

    const nearBatch: StockBatch = {
      id: 'b_near',
      productId: 'prod_milk',
      branchId: 'br_main',
      batchNumber: 'NEAR1',
      expiryDate: addDaysIso(todayIsoDate(), 3),
      costCents: 380_00,
      mrpCents: 500_00,
      sellingPriceCents: 500_00,
      qtyOnHand: 5,
      receivedAt: new Date().toISOString(),
    };

    const promos: Promotion[] = [
      { id: '1', name: 'BOGO 2+1', type: 'bogo', active: true, productIds: ['prod_munchee'], buyQty: 2, getQty: 1, description: '' },
      { id: '2', name: 'Egg 6+', type: 'bulk_tier', active: true, productIds: ['prod_eggs'], minQty: 6, overrideUnitPriceCents: 40_00, description: '' },
      { id: '3', name: 'Breakfast Combo', type: 'combo', active: true, productIds: ['prod_bread', 'prod_astra'], discountFixedCents: 120_00, description: '' },
      { id: '4', name: 'Near Exp 20%', type: 'near_expiry', active: true, nearExpiryDays: 5, discountPercent: 20, description: '' },
      { id: '5', name: 'FRESH10', type: 'coupon', active: true, couponCode: 'FRESH10', discountPercent: 10, description: '' },
    ];

    const res = evaluateCartWithPromotions({
      rawItems: [
        makeCartLine('c1', 'prod_munchee', 3, 220_00), // 660 - 220 = 440
        makeCartLine('c2', 'prod_eggs', 6, 45_00), // 270 - 30 = 240
        makeCartLine('c3', 'prod_bread', 1, 150_00), // 150 - 120 = 30
        makeCartLine('c4', 'prod_astra', 1, 540_00), // 540
        makeCartLine('c5', 'prod_milk', 1, 500_00, 'b_near'), // 500 - 100 = 400
      ],
      promotions: promos,
      productsById: new Map([
        ['prod_munchee', pMunchee],
        ['prod_eggs', pEggs],
        ['prod_bread', pBread],
        ['prod_astra', pAstra],
        ['prod_milk', pMilk],
      ]),
      batchesById: new Map([['b_near', nearBatch]]),
      branchId: 'br_main',
      promotionsEnabled: true,
      bottleDepositsEnabled: true,
      billDiscountPercent: 0,
      billDiscountFixedCents: 0,
      couponCode: 'FRESH10',
    });

    // Promo savings: 220 + 30 + 120 + 100 = 470 Rs
    expect(res.promoDiscountTotalCents).toBe(470_00);
    // Pre-coupon total: (660+270+150+540+500) - 470 = 2120 - 470 = 1650 Rs
    // Coupon 10% off 1650 = 165 Rs -> Grand Total = 1485 Rs
    expect(res.billDiscountCents).toBe(165_00);
    expect(res.grandTotalCents).toBe(1485_00);
  });
});

describe('FEFO Expiry, Multi-MRP & 3-Tier Negative Stock Hierarchy (B-09, F-09, I-01)', () => {
  it('excludes expired batches from sellable stock and detects Multi-MRP batches', () => {
    const today = todayIsoDate();
    const batches: StockBatch[] = [
      { id: 'exp', productId: 'p1', branchId: 'br1', batchNumber: 'EXP', expiryDate: addDaysIso(today, -1), costCents: 100, mrpCents: 150, sellingPriceCents: 150, qtyOnHand: 4, receivedAt: '2026-01-01' },
      { id: 'old', productId: 'p1', branchId: 'br1', batchNumber: 'OLD', expiryDate: addDaysIso(today, 30), costCents: 900, mrpCents: 1050, sellingPriceCents: 1050, qtyOnHand: 10, receivedAt: '2026-02-01' },
      { id: 'new', productId: 'p1', branchId: 'br1', batchNumber: 'NEW', expiryDate: addDaysIso(today, 90), costCents: 950, mrpCents: 1120, sellingPriceCents: 1120, qtyOnHand: 12, receivedAt: '2026-03-01' },
    ];
    const sum = summarizeProductStock(batches, 'p1', 'br1');
    expect(sum.expiredStock).toBe(4);
    expect(sum.sellableStock).toBe(22);
    expect(sum.distinctPriceBatches.length).toBe(2);
    expect(sum.sellableBatches[0].id).toBe('old'); // FEFO earliest expiry first
  });

  it('respects 3-tier Negative Stock resolution: Product -> Branch -> Business', () => {
    const settings = {
      allowNegativeStockDefault: false,
      modules: { negativeStock: true },
    } as BusinessSettings;
    const branchAllow = { negativeStockPolicy: 'allow' } as Branch;
    const branchBlock = { negativeStockPolicy: 'block' } as Branch;
    const prodInherit = { negativeStockPolicy: 'inherit' } as Product;
    const prodAllow = { negativeStockPolicy: 'allow' } as Product;
    const prodBlock = { negativeStockPolicy: 'block' } as Product;

    expect(resolveNegativeStockAllowed(settings, branchAllow, prodInherit)).toBe(true);
    expect(resolveNegativeStockAllowed(settings, branchAllow, prodBlock)).toBe(false);
    expect(resolveNegativeStockAllowed(settings, branchBlock, prodAllow)).toBe(true);
    expect(resolveNegativeStockAllowed(settings, branchBlock, prodInherit)).toBe(false);
  });
});

describe('Owner Mobile Cloud Sync Helpers (/owner)', () => {
  it('validates cloud config readiness and builds secure hash-based magic setup URLs', () => {
    const secret = generateRandomSyncSecret();
    expect(secret.startsWith('FM-')).toBe(true);
    expect(secret.length).toBeGreaterThanOrEqual(20);

    const incomplete = {
      enabled: true,
      supabaseUrl: 'https://demo.supabase.co',
      supabaseAnonKey: 'short',
      storeCode: 'fm-main',
      syncSecret: secret,
      deviceLabel: 'PC',
    };
    expect(isOwnerCloudReady(incomplete)).toBe(false);

    const ready = {
      ...incomplete,
      supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_key_value',
    };
    expect(isOwnerCloudReady(ready)).toBe(true);

    const url = buildOwnerMagicSetupUrl(ready, 'https://freshmart-pos.vercel.app/');
    expect(url.startsWith('https://freshmart-pos.vercel.app/owner#setup=')).toBe(true);
    expect(url).not.toContain('?setup='); // Secrets stay in URL hash fragment, never query params
  });
});
