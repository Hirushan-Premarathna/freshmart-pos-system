// Barcode Generation, Validation & Weight-Embedded Scale Barcode Parser (B-03, C-02, N-05)
// Supports:
//   1. 10-digit Weighing Scale Barcode: [PPPPP][WWWWW]
//      - First 5 digits (PPPPP) = PLU number (e.g. 00012 for PLU 12)
//      - Last  5 digits (WWWWW) = Weight in grams (e.g. 02565 = 2.565 kg)
//      - Example: 0001202565 -> PLU 12, 2.565 kg
//   2. 13-digit EAN-13 Scale Barcode: [20/21/22/23][PPPPP][WWWWW/CCCCC][Check]

export interface ParsedScaleBarcode {
  isWeightBarcode: boolean;
  format?: '10digit' | 'ean13';
  prefix: string;
  plu: string;
  pluPadded?: string;
  weightKg?: number;
  embeddedPriceCents?: number;
  raw: string;
}

/**
 * Normalizes a numeric PLU code by stripping whitespace & leading zeros.
 * Example: "00012" -> "12", "0101" -> "101", "12" -> "12"
 */
export function normalizePlu(plu: string): string {
  const clean = plu.trim();
  if (!clean) return '';
  if (/^\d+$/.test(clean)) {
    const parsed = parseInt(clean, 10);
    return Number.isFinite(parsed) ? String(parsed) : clean;
  }
  return clean.toLowerCase();
}

/**
 * Computes the EAN-13 check digit for a 12-digit numeric string.
 */
export function computeEan13CheckDigit(digits12: string): string {
  const clean = digits12.replace(/\D/g, '').padStart(12, '0').slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = parseInt(clean[i], 10);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return String(check);
}

/**
 * Auto-generates an internal store EAN-13 barcode (prefix 299 for internal non-weighted goods).
 */
export function generateInternalEan13(seedNumber?: number): string {
  const n = seedNumber ?? Math.floor(100000000 + Math.random() * 899999999);
  const body = `299${String(n).padStart(9, '0').slice(0, 9)}`;
  return `${body}${computeEan13CheckDigit(body)}`;
}

/**
 * Generates a 10-digit weighing scale barcode:
 * Format: [PPPPP][WWWWW]
 *   - PPPPP = 5-digit zero-padded PLU number (e.g. PLU 12 -> 00012)
 *   - WWWWW = 5-digit weight in grams (e.g. 2.565 kg -> 02565)
 *   - Example: generateTenDigitScaleBarcode('12', 2.565) -> '0001202565'
 */
export function generateTenDigitScaleBarcode(plu: string, weightKg: number): string {
  const pluDigits = plu.replace(/\D/g, '').padStart(5, '0').slice(-5);
  const grams = Math.max(1, Math.round(weightKg * 1000));
  const weightDigits = String(grams).padStart(5, '0').slice(-5);
  return `${pluDigits}${weightDigits}`;
}

/**
 * Generates a realistic produce-scale weight-embedded EAN-13 barcode:
 * Format: [21][PPPPP][WWWWW][C]
 *   - 21 = Weight-embedded produce scale prefix (weight in grams)
 *   - PPPPP = 5-digit PLU (e.g. 00101 for Carrots)
 *   - WWWWW = 5-digit weight in grams (e.g. 00750 = 0.750 kg)
 *   - C = EAN-13 check digit
 */
export function generateWeightScaleBarcode(plu: string, weightKg: number): string {
  const pluDigits = plu.replace(/\D/g, '').padStart(5, '0').slice(-5);
  const grams = Math.max(1, Math.round(weightKg * 1000));
  const weightDigits = String(grams).padStart(5, '0').slice(-5);
  const body12 = `21${pluDigits}${weightDigits}`;
  return `${body12}${computeEan13CheckDigit(body12)}`;
}

/**
 * Parses weighing-scale barcodes in both formats:
 * 1. 10-digit scale format: [5-digit PLU][5-digit weight in grams]
 *    e.g. "0001202565" -> PLU "12", weightKg 2.565
 * 2. 13-digit EAN-13 scale format:
 *    - Prefix 20 or 21: [20/21][5-digit PLU][5-digit weight in grams][check]
 *    - Prefix 22 or 23: [22/23][5-digit PLU][5-digit price in cents][check]
 */
export function parseScaleBarcode(rawInput: string): ParsedScaleBarcode {
  const raw = rawInput.trim();

  // 1. 10-Digit Weighing Scale Barcode: [PPPPP][WWWWW]
  if (/^\d{10}$/.test(raw)) {
    const pluPadded = raw.slice(0, 5);
    const pluNum = parseInt(pluPadded, 10);
    const grams = parseInt(raw.slice(5, 10), 10);
    if (pluNum > 0 && grams > 0) {
      return {
        isWeightBarcode: true,
        format: '10digit',
        prefix: '',
        plu: String(pluNum),
        pluPadded,
        weightKg: Math.round(grams) / 1000,
        raw,
      };
    }
    return { isWeightBarcode: false, prefix: '', plu: '', raw };
  }

  // 2. 13-Digit EAN-13 Weighing Scale Barcode
  if (!/^\d{13}$/.test(raw)) {
    return { isWeightBarcode: false, prefix: '', plu: '', raw };
  }
  const prefix = raw.slice(0, 2);
  if (prefix === '20' || prefix === '21') {
    const pluPadded = raw.slice(2, 7);
    const plu = String(parseInt(pluPadded, 10));
    const grams = parseInt(raw.slice(7, 12), 10);
    return {
      isWeightBarcode: true,
      format: 'ean13',
      prefix,
      plu,
      pluPadded,
      weightKg: Math.round(grams) / 1000,
      raw,
    };
  }
  if (prefix === '22' || prefix === '23') {
    const pluPadded = raw.slice(2, 7);
    const plu = String(parseInt(pluPadded, 10));
    const priceCents = parseInt(raw.slice(7, 12), 10);
    return {
      isWeightBarcode: true,
      format: 'ean13',
      prefix,
      plu,
      pluPadded,
      embeddedPriceCents: priceCents,
      raw,
    };
  }
  return { isWeightBarcode: false, prefix, plu: '', raw };
}

/**
 * Matches a decoded scale PLU number against catalog products.
 * - Normalizes leading zeros ("00012" == "12").
 * - Prioritizes weighted/scale items with matching PLU.
 * - Also falls back to matching any product with that PLU, or any weighing item
 *   storing a 10-digit scale barcode whose first 5 digits equal that PLU.
 */
export function findProductByScalePlu<
  T extends { plu?: string; isWeighted: boolean; barcodes: string[] },
>(products: T[], parsedPlu: string): T | undefined {
  const target = normalizePlu(parsedPlu);
  if (!target) return undefined;

  // 1. Prefer weighted items with exact normalized PLU
  const weightedPluMatch = products.find(
    (p) => p.isWeighted && p.plu && normalizePlu(p.plu) === target
  );
  if (weightedPluMatch) return weightedPluMatch;

  // 2. Any product with matching normalized PLU (all PLU items act as scale items)
  const anyPluMatch = products.find((p) => p.plu && normalizePlu(p.plu) === target);
  if (anyPluMatch) return anyPluMatch;

  // 3. Fallback: weighing item with a saved 10-digit barcode sharing the same 5-digit PLU prefix
  return products.find(
    (p) =>
      p.isWeighted &&
      p.barcodes.some((bc) => /^\d{10}$/.test(bc.trim()) && normalizePlu(bc.trim().slice(0, 5)) === target)
  );
}

/**
 * Parses Qty*Barcode multiplier inputs like "6*4791000010015" or "6x101" (C-03)
 */
export function parseQuantityMultiplierInput(input: string): { qty: number; query: string } {
  const trimmed = input.trim();
  const match = trimmed.match(/^(\d+(?:\.\d{1,3})?)\s*[*xX]\s*(.+)$/);
  if (!match) {
    return { qty: 1, query: trimmed };
  }
  const parsedQty = parseFloat(match[1]);
  if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
    return { qty: 1, query: trimmed };
  }
  return { qty: parsedQty, query: match[2].trim() };
}
