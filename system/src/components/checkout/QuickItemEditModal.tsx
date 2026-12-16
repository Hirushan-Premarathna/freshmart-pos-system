import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Minus,
  Package,
  Plus,
  RotateCcw,
  ShieldCheck,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import { getLocalizedProductName } from '../../lib/i18n';
import { formatMoney, fromCents, multiplyPriceByQty, percentOfCents, toCents } from '../../lib/money';
import type { ProductStockSummary } from '../../services/posEngine';
import type { LanguageCode, Product, StockBatch, UserRole } from '../../types/pos';

export interface QuickItemEditConfirmPayload {
  qty: number;
  unitPriceCents: number;
  batch?: StockBatch;
  saveToCatalog: boolean;
}

interface QuickItemEditModalProps {
  mode: 'add' | 'edit';
  product: Product;
  role: UserRole;
  language: LanguageCode;
  currencySymbol: string;
  initialQty: number;
  initialUnitPriceCents?: number;
  initialBatch?: StockBatch;
  stockSummary: ProductStockSummary;
  existingInCartQty: number;
  bottleDepositsEnabled: boolean;
  onConfirm: (payload: QuickItemEditConfirmPayload) => void;
  onClose: () => void;
}

export const QuickItemEditModal: React.FC<QuickItemEditModalProps> = ({
  mode,
  product,
  role,
  language,
  currencySymbol: sym,
  initialQty,
  initialUnitPriceCents,
  initialBatch,
  stockSummary,
  existingInCartQty,
  bottleDepositsEnabled,
  onConfirm,
  onClose,
}) => {
  const defaultBatch = initialBatch ?? stockSummary.sellableBatches[0];
  const [selectedBatchId, setSelectedBatchId] = useState<string | undefined>(defaultBatch?.id);

  const activeBatch = useMemo(() => {
    if (!selectedBatchId) return defaultBatch;
    return (
      stockSummary.distinctPriceBatches.find((b) => b.id === selectedBatchId) ??
      stockSummary.sellableBatches.find((b) => b.id === selectedBatchId) ??
      defaultBatch
    );
  }, [selectedBatchId, stockSummary, defaultBatch]);

  const standardPriceCents = activeBatch?.sellingPriceCents ?? product.sellingPriceCents;
  const costCents = activeBatch?.costCents ?? product.costCents;
  const mrpCents = activeBatch?.mrpCents ?? product.mrpCents;

  const startingPriceCents =
    initialUnitPriceCents !== undefined ? initialUnitPriceCents : standardPriceCents;

  const allowDecimalQty = product.isWeighted || product.unit === 'kg' || product.unit === 'L';

  const [priceInput, setPriceInput] = useState<string>(fromCents(startingPriceCents).toFixed(2));
  const [qtyInput, setQtyInput] = useState<string>(
    allowDecimalQty
      ? String(Math.round(initialQty * 1000) / 1000)
      : String(Math.max(1, Math.round(initialQty)))
  );
  const [saveToCatalog, setSaveToCatalog] = useState<boolean>(false);

  const priceInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      priceInputRef.current?.focus();
      priceInputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const parsedQty = useMemo(() => {
    const trimmed = qtyInput.trim();
    if (!allowDecimalQty) {
      if (!/^\d+$/.test(trimmed)) return 0;
      const n = parseInt(trimmed, 10);
      return Number.isSafeInteger(n) && n >= 1 ? n : 0;
    }
    const n = parseFloat(trimmed);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n * 1000) / 1000;
  }, [qtyInput, allowDecimalQty]);

  const parsedPriceCents = useMemo(() => {
    const trimmed = priceInput.trim();
    if (trimmed === '') return -1;
    const n = parseFloat(trimmed.replace(/,/g, ''));
    if (!Number.isFinite(n) || n < 0) return -1;
    return toCents(n);
  }, [priceInput]);

  const isPriceValid = parsedPriceCents >= 0;
  const isQtyValid = parsedQty > 0;
  const canSubmit = isPriceValid && isQtyValid;

  const priceChanged = isPriceValid && parsedPriceCents !== standardPriceCents;
  const priceDiffPerUnitCents = isPriceValid ? parsedPriceCents - standardPriceCents : 0;
  const unitProfitCents = isPriceValid ? parsedPriceCents - costCents : 0;
  const marginPct =
    isPriceValid && parsedPriceCents > 0 ? (unitProfitCents / parsedPriceCents) * 100 : 0;

  const lineTotalCents = canSubmit ? multiplyPriceByQty(parsedPriceCents, parsedQty) : 0;
  const lineCostCents = canSubmit ? multiplyPriceByQty(costCents, parsedQty) : 0;
  const lineProfitCents = lineTotalCents - lineCostCents;
  const totalSavingsCents =
    canSubmit && parsedPriceCents < standardPriceCents
      ? multiplyPriceByQty(standardPriceCents - parsedPriceCents, parsedQty)
      : 0;

  const projectedStockAfter = useMemo(() => {
    if (product.isService) return stockSummary.totalStock;
    const baseExisting = mode === 'edit' ? Math.max(0, existingInCartQty - initialQty) : existingInCartQty;
    return Math.round((stockSummary.totalStock - baseExisting - parsedQty) * 1000) / 1000;
  }, [product.isService, stockSummary.totalStock, existingInCartQty, initialQty, parsedQty, mode]);

  const belowCost = isPriceValid && parsedPriceCents < costCents;
  const belowMinFloor =
    isPriceValid &&
    !belowCost &&
    product.minAllowedPriceCents > 0 &&
    parsedPriceCents < product.minAllowedPriceCents;
  const aboveMrp = isPriceValid && mrpCents > 0 && parsedPriceCents > mrpCents;

  const qtyStep = allowDecimalQty ? 0.25 : 1;
  const quickQtys = allowDecimalQty ? [0.25, 0.5, 0.75, 1, 2, 5] : [1, 2, 3, 5, 10, 12];

  const adjustQty = (delta: number) => {
    const current = parsedQty > 0 ? parsedQty : 0;
    if (!allowDecimalQty) {
      const next = Math.max(1, Math.round(current + delta));
      setQtyInput(String(next));
      return;
    }
    const next = Math.max(0.05, Math.round((current + delta) * 1000) / 1000);
    setQtyInput(String(next));
  };

  const handleQtyChange = (raw: string) => {
    if (!allowDecimalQty) {
      // Only allow whole integers (no decimal point) for pcs / pack / box / dozen
      const digitsOnly = raw.replace(/[^\d]/g, '');
      setQtyInput(digitsOnly);
      return;
    }
    // Allow positive decimals up to 3 decimal places for weighted / kg / L items
    const sanitized = raw.replace(/[^0-9.]/g, '');
    const parts = sanitized.split('.');
    if (parts.length > 2) return;
    if (parts[1] && parts[1].length > 3) return;
    setQtyInput(sanitized);
  };

  const handlePriceChange = (raw: string) => {
    const sanitized = raw.replace(/[^0-9.]/g, '');
    const parts = sanitized.split('.');
    if (parts.length > 2) return;
    if (parts[1] && parts[1].length > 2) return;
    setPriceInput(sanitized);
  };

  const applyPriceCents = (cents: number) => {
    const clamped = Math.max(0, Math.round(cents));
    setPriceInput(fromCents(clamped).toFixed(2));
  };

  const handleBatchSelect = (batch: StockBatch) => {
    setSelectedBatchId(batch.id);
    setPriceInput(fromCents(batch.sellingPriceCents).toFixed(2));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      qty: parsedQty,
      unitPriceCents: parsedPriceCents,
      batch: activeBatch,
      saveToCatalog: priceChanged && saveToCatalog,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-[2px] p-3 sm:p-4"
      onClick={onClose}
    >
      <form
        noValidate
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-xl w-full overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0"
              style={{ backgroundColor: `${product.imageColor}22` }}
            >
              {product.emoji}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-black text-base sm:text-lg text-slate-900 dark:text-white truncate">
                  {getLocalizedProductName(product, language)}
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  <ShieldCheck className="w-3 h-3" />
                  {role === 'owner' ? 'Owner Edit' : 'Manager Edit'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                <span className="font-mono font-semibold">{product.sku}</span>
                {product.brand && <span>· {product.brand}</span>}
                <span>· Unit: {product.unit}</span>
                <span>
                  · Tax:{' '}
                  {product.taxClass === 'exempt' || product.taxRate <= 0
                    ? 'Exempt'
                    : `${product.taxRate}% (${product.taxClass})`}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 cursor-pointer shrink-0"
            title="Cancel (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Related Item Summary Strip (Stock, Cost, Default/MRP, Margin) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] font-bold text-slate-500 flex items-center gap-1">
                <Package className="w-3 h-3" /> Stock
              </div>
              <div
                className={`font-black text-sm mt-0.5 tabular-nums ${
                  stockSummary.totalStock < 0
                    ? 'text-rose-600'
                    : stockSummary.totalStock <= product.reorderLevel
                    ? 'text-amber-600'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {stockSummary.totalStock} {product.unit}
              </div>
              {activeBatch?.expiryDate && (
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  Exp: {activeBatch.expiryDate}
                </div>
              )}
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] font-bold text-slate-500">Cost Price</div>
              <div className="font-black text-sm text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatMoney(costCents, sym)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">per {product.unit}</div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-[10.5px] font-bold text-slate-500 flex items-center gap-1">
                <Tag className="w-3 h-3" /> Default / MRP
              </div>
              <div className="font-black text-sm text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatMoney(standardPriceCents, sym)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                MRP {formatMoney(mrpCents, sym, 0)}
              </div>
            </div>

            <div
              className={`p-2.5 rounded-xl border ${
                belowCost
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800'
                  : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
              }`}
            >
              <div className="text-[10.5px] font-bold text-slate-500 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> Unit Profit
              </div>
              <div
                className={`font-black text-sm mt-0.5 tabular-nums ${
                  belowCost ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {unitProfitCents >= 0 ? '+' : ''}
                {formatMoney(unitProfitCents, sym)}
              </div>
              <div className={`text-[10px] font-bold mt-0.5 ${belowCost ? 'text-rose-600' : 'text-slate-500'}`}>
                {isPriceValid ? `${marginPct.toFixed(1)}% margin` : '—'}
              </div>
            </div>
          </div>

          {/* Multi-MRP Batch Selector (when >1 active selling price batch exists) */}
          {stockSummary.distinctPriceBatches.length > 1 && (
            <div className="space-y-1.5">
              <div className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                Select Batch / Printed MRP
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {stockSummary.distinctPriceBatches.map((b) => {
                  const selected = activeBatch?.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => handleBatchSelect(b)}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border-2 text-left transition cursor-pointer ${
                        selected
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40'
                          : 'border-slate-200 dark:border-slate-700 hover:border-emerald-300'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">
                          {b.batchNumber}
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          Stock: {b.qtyOnHand} {product.unit}
                          {b.expiryDate ? ` · Exp ${b.expiryDate}` : ''}
                        </div>
                      </div>
                      <div className="font-black text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatMoney(b.sellingPriceCents, sym, 0)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Main Easy Editors: Price & Quantity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Selling Price Editor */}
            <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="quick-edit-price"
                  className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200"
                >
                  Unit Selling Price
                </label>
                {priceChanged && (
                  <button
                    type="button"
                    onClick={() => applyPriceCents(standardPriceCents)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                )}
              </div>

              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-extrabold text-slate-400">
                  {sym}
                </span>
                <input
                  id="quick-edit-price"
                  ref={priceInputRef}
                  type="text"
                  inputMode="decimal"
                  value={priceInput}
                  onChange={(e) => handlePriceChange(e.target.value)}
                  className="w-full pl-11 pr-3 py-2.5 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-black text-xl text-slate-900 dark:text-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none tabular-nums"
                />
              </div>

              {/* 1-Tap Quick Price Adjustments */}
              <div className="flex flex-wrap gap-1.5">
                {product.wholesalePriceCents && product.wholesalePriceCents > 0 ? (
                  <button
                    type="button"
                    onClick={() => applyPriceCents(product.wholesalePriceCents!)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      parsedPriceCents === product.wholesalePriceCents
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100'
                    }`}
                  >
                    Wholesale ({formatMoney(product.wholesalePriceCents, sym, 0)})
                  </button>
                ) : null}
                {[5, 10, 15].map((pct) => {
                  const discounted = standardPriceCents - percentOfCents(standardPriceCents, pct);
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyPriceCents(discounted)}
                      className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
                    >
                      -{pct}%
                    </button>
                  );
                })}
                {[50, 100].map((flatMajor) => (
                  <button
                    key={flatMajor}
                    type="button"
                    onClick={() =>
                      applyPriceCents(
                        (isPriceValid ? parsedPriceCents : standardPriceCents) - flatMajor * 100
                      )
                    }
                    className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
                  >
                    -{sym}{flatMajor}
                  </button>
                ))}
              </div>
            </div>

            {/* Quantity Editor */}
            <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="quick-edit-qty"
                  className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200"
                >
                  Quantity ({product.unit})
                </label>
                {!product.isService && (
                  <span
                    className={`text-[11px] font-bold tabular-nums ${
                      projectedStockAfter < 0 ? 'text-amber-600' : 'text-slate-500'
                    }`}
                  >
                    After: {projectedStockAfter} {product.unit}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => adjustQty(-qtyStep)}
                  className="w-11 h-12 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  id="quick-edit-qty"
                  type="text"
                  inputMode={allowDecimalQty ? 'decimal' : 'numeric'}
                  pattern={allowDecimalQty ? undefined : '[0-9]*'}
                  value={qtyInput}
                  onChange={(e) => handleQtyChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      adjustQty(qtyStep);
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      adjustQty(-qtyStep);
                    }
                  }}
                  className="w-full px-3 py-2.5 text-center rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-black text-xl text-slate-900 dark:text-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => adjustQty(qtyStep)}
                  className="w-11 h-12 rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {/* 1-Tap Quick Quantity Presets */}
              <div className="flex flex-wrap gap-1.5">
                {quickQtys.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQtyInput(String(q))}
                    className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-extrabold border transition cursor-pointer ${
                      Math.abs(parsedQty - q) < 0.001
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                    }`}
                  >
                    {allowDecimalQty ? `${q}${product.unit}` : `×${q}`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Smart Guardrail Warnings (Informative, Non-Blocking for Owner/Manager) */}
          {(belowCost || belowMinFloor || aboveMrp) && (
            <div className="space-y-1.5">
              {belowCost && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                  Below Cost Price! Selling at a loss of {formatMoney(costCents - parsedPriceCents, sym)} per{' '}
                  {product.unit}.
                </div>
              )}
              {belowMinFloor && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  Below minimum margin floor ({formatMoney(product.minAllowedPriceCents, sym)}).
                </div>
              )}
              {aboveMrp && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  Price is above printed MRP ({formatMoney(mrpCents, sym)}).
                </div>
              )}
            </div>
          )}

          {/* Optional: Save edited price permanently to catalog */}
          {priceChanged && (
            <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs font-semibold text-blue-900 dark:text-blue-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={saveToCatalog}
                onChange={(e) => setSaveToCatalog(e.target.checked)}
                className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
              />
              <span>
                Also update default selling price in catalog to{' '}
                <strong className="font-mono">{formatMoney(parsedPriceCents, sym)}</strong> (otherwise
                applies to this bill only)
              </span>
            </label>
          )}

          {/* Live Line Total Preview */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-slate-900 dark:bg-slate-950 text-white border border-slate-800">
            <div>
              <div className="text-[11px] font-semibold text-slate-400">
                Line Total Preview
                {priceDiffPerUnitCents !== 0 && (
                  <span
                    className={`ml-2 font-bold ${
                      priceDiffPerUnitCents < 0 ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    ({priceDiffPerUnitCents < 0 ? '' : '+'}
                    {formatMoney(priceDiffPerUnitCents, sym)}/{product.unit})
                  </span>
                )}
              </div>
              <div className="text-xs font-mono text-slate-300 mt-0.5 tabular-nums">
                {isQtyValid ? parsedQty : 0} {product.unit} ×{' '}
                {isPriceValid ? formatMoney(parsedPriceCents, sym) : '—'}
                {totalSavingsCents > 0 && (
                  <span className="ml-2 text-emerald-400 font-bold">
                    Save {formatMoney(totalSavingsCents, sym)}
                  </span>
                )}
              </div>
              {product.bottleDepositCents && bottleDepositsEnabled && isQtyValid ? (
                <div className="text-[10.5px] text-cyan-300 mt-0.5">
                  + Bottle Deposit: {formatMoney(product.bottleDepositCents * Math.ceil(parsedQty), sym)}
                </div>
              ) : null}
            </div>
            <div className="text-right">
              <div className="text-2xl font-black text-emerald-400 tabular-nums">
                {formatMoney(lineTotalCents, sym)}
              </div>
              <div
                className={`text-[10.5px] font-bold tabular-nums ${
                  lineProfitCents < 0 ? 'text-rose-400' : 'text-slate-400'
                }`}
              >
                Est. Profit: {lineProfitCents >= 0 ? '+' : ''}
                {formatMoney(lineProfitCents, sym)}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 font-bold text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel <span className="text-xs opacity-60">(Esc)</span>
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-extrabold text-sm shadow-sm flex items-center gap-2 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {mode === 'add' ? 'Add to Bill' : 'Update Bill Item'}{' '}
            <span className="text-xs opacity-80">(Enter)</span>
          </button>
        </div>
      </form>
    </div>
  );
};
