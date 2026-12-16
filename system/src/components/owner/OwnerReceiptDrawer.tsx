import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  CreditCard,
  MessageCircle,
  Receipt,
  TrendingUp,
  User as UserIcon,
  X,
} from 'lucide-react';
import { formatMoney, formatQty, multiplyPriceByQty } from '../../lib/money';
import type { Branch, Product, Sale } from '../../types/pos';

interface OwnerReceiptDrawerProps {
  sale: Sale;
  businessName: string;
  currencySymbol: string;
  branch?: Branch;
  productsById: Map<string, Product>;
  onClose: () => void;
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Cash',
  card: 'Card / NFC',
  bank_transfer: 'Bank Transfer',
  lanka_qr: 'LankaQR',
  koko: 'Koko BNPL',
  mintpay: 'Mintpay',
  store_credit: 'Store Credit',
  loyalty_points: 'Loyalty Points',
  voucher: 'E-Voucher',
};

export const OwnerReceiptDrawer: React.FC<OwnerReceiptDrawerProps> = ({
  sale,
  businessName,
  currencySymbol: sym,
  branch,
  productsById,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const profitCents = sale.grandTotalCents - sale.totalCostCents;
  const marginPct = sale.grandTotalCents > 0 ? (profitCents / sale.grandTotalCents) * 100 : 0;
  const totalDiscountCents =
    sale.itemDiscountTotalCents + sale.promoDiscountTotalCents + sale.billDiscountCents;

  const buildSummaryText = () => {
    const lines = [
      `*${businessName}* — Receipt #${sale.invoiceNo}`,
      `Date: ${new Date(sale.createdAt).toLocaleString()}`,
      `Branch: ${branch?.name ?? sale.branchId} | Cashier: ${sale.cashierName}`,
      sale.customerName ? `Customer: ${sale.customerName}` : '',
      '------------------------',
      ...sale.items.map(
        (it) =>
          `${it.name} (${formatQty(it.qty, it.unit === 'kg' || it.unit === 'L', it.unit)} × ${formatMoney(it.unitPriceCents, sym)}) = ${formatMoney(it.lineTotalCents, sym)}`
      ),
      '------------------------',
      totalDiscountCents > 0 ? `Discounts: -${formatMoney(totalDiscountCents, sym)}` : '',
      `Tax: ${formatMoney(sale.taxTotalCents, sym)}`,
      `*Grand Total: ${formatMoney(sale.grandTotalCents, sym)}*`,
      `Paid via: ${sale.payments.map((p) => `${PAYMENT_LABELS[p.method] ?? p.method} ${formatMoney(p.amountCents, sym)}`).join(', ')}`,
      `Owner Profit: ${formatMoney(profitCents, sym)} (${marginPct.toFixed(1)}%)`,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildSummaryText());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShareWhatsApp = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(buildSummaryText())}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Drag handle (mobile) + Header */}
        <div className="px-5 pt-3 pb-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Receipt className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-mono font-black text-base text-slate-900 dark:text-white truncate">
                    {sale.invoiceNo}
                  </h3>
                  {sale.isOfflineCreated && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800">
                      Offline
                    </span>
                  )}
                  {sale.status !== 'completed' && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-rose-100 text-rose-700">
                      {sale.status}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {new Date(sale.createdAt).toLocaleString()} · {branch?.name ?? sale.branchId}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 cursor-pointer shrink-0"
              aria-label="Close receipt"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Receipt Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Owner Profit Highlight */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-3 rounded-2xl bg-slate-900 dark:bg-slate-950 text-white border border-slate-800">
              <div className="text-[10px] font-bold uppercase text-slate-400">Bill Total</div>
              <div className="font-black text-sm sm:text-base text-emerald-400 mt-0.5 tabular-nums">
                {formatMoney(sale.grandTotalCents, sym)}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] font-bold uppercase text-slate-500">Total Cost</div>
              <div className="font-black text-sm sm:text-base text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {formatMoney(sale.totalCostCents, sym)}
              </div>
            </div>
            <div
              className={`p-3 rounded-2xl border ${
                profitCents < 0
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
              }`}
            >
              <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> Profit
              </div>
              <div
                className={`font-black text-sm sm:text-base mt-0.5 tabular-nums ${
                  profitCents < 0 ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {profitCents >= 0 ? '+' : ''}
                {formatMoney(profitCents, sym)}
              </div>
              <div className="text-[10px] font-bold text-slate-500">{marginPct.toFixed(1)}%</div>
            </div>
          </div>

          {/* Staff & Customer Metadata */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
              <UserIcon className="w-3.5 h-3.5 text-emerald-600" />
              Cashier: <strong className="text-slate-900 dark:text-white">{sale.cashierName}</strong>
            </div>
            <div className="text-slate-500">
              Customer:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {sale.customerName ?? 'Walk-in'}
              </strong>
            </div>
          </div>

          {sale.items.some((it) => it.negativeQtyDeficit > 0) && (
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              Contains negative-stock item(s) — COGS{' '}
              {sale.items.some((it) => it.cogsStatus === 'provisional') ? 'provisional until GRN' : 'finalized'}.
            </div>
          )}

          {/* Billed Line Items */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
              Billed Items ({sale.items.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              {sale.items.map((item, idx) => {
                const catalogProd = productsById.get(item.productId);
                const priceEdited =
                  catalogProd !== undefined &&
                  item.unitPriceCents !== catalogProd.sellingPriceCents &&
                  item.unitPriceCents !== item.mrpCents;
                const lineCostCents = multiplyPriceByQty(item.settledUnitCostCents, item.qty);
                const itemProfitCents = item.lineTotalCents - lineCostCents;
                return (
                  <div
                    key={`${item.productId}-${idx}`}
                    className="p-3 bg-white dark:bg-slate-900 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
                          {item.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          <span>
                            {formatQty(item.qty, item.unit === 'kg' || item.unit === 'L', item.unit)} ×{' '}
                            <strong className="text-slate-700 dark:text-slate-200">
                              {formatMoney(item.unitPriceCents, sym)}
                            </strong>
                          </span>
                          {priceEdited && (
                            <span className="px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-[10px]">
                              Edited Price
                            </span>
                          )}
                          {item.negativeQtyDeficit > 0 && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                              Neg Stock
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-black text-sm text-slate-900 dark:text-white tabular-nums">
                          {formatMoney(item.lineTotalCents, sym)}
                        </div>
                        <div
                          className={`text-[10px] font-bold tabular-nums ${
                            itemProfitCents < 0 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          Profit {itemProfitCents >= 0 ? '+' : ''}
                          {formatMoney(itemProfitCents, sym)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-400 tabular-nums">
                      <span>
                        SKU: {item.sku} · Cost: {formatMoney(lineCostCents, sym)}
                      </span>
                      {item.discountCents > 0 && (
                        <span className="text-emerald-600 font-bold">
                          Disc: -{formatMoney(item.discountCents, sym)}
                          {item.promoLabel ? ` (${item.promoLabel})` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Totals & Payments */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Subtotal</span>
              <span className="font-bold tabular-nums">{formatMoney(sale.subtotalCents, sym)}</span>
            </div>
            {totalDiscountCents > 0 && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>Total Discounts / Promos</span>
                <span className="font-bold tabular-nums">-{formatMoney(totalDiscountCents, sym)}</span>
              </div>
            )}
            {sale.bottleDepositTotalCents > 0 && (
              <div className="flex justify-between text-cyan-700 dark:text-cyan-400">
                <span>Bottle Deposits</span>
                <span className="font-bold tabular-nums">
                  +{formatMoney(sale.bottleDepositTotalCents, sym)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Tax / VAT</span>
              <span className="font-bold tabular-nums">{formatMoney(sale.taxTotalCents, sym)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-sm font-black text-slate-900 dark:text-white">
              <span>Grand Total</span>
              <span className="tabular-nums">{formatMoney(sale.grandTotalCents, sym)}</span>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-[10.5px] font-extrabold uppercase text-slate-500 flex items-center gap-1">
                <CreditCard className="w-3.5 h-3.5" /> Payment Breakdown
              </div>
              {sale.payments.map((p, idx) => (
                <div key={idx} className="flex justify-between text-slate-700 dark:text-slate-300">
                  <span>
                    {PAYMENT_LABELS[p.method] ?? p.method}
                    {p.reference ? ` (${p.reference})` : ''}
                  </span>
                  <span className="font-bold tabular-nums">{formatMoney(p.amountCents, sym)}</span>
                </div>
              ))}
              {sale.changeCents > 0 && (
                <div className="flex justify-between text-slate-500 text-[11px]">
                  <span>Change Returned</span>
                  <span className="tabular-nums">{formatMoney(sale.changeCents, sym)}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Share Actions */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" /> WhatsApp
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex-1 py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied!' : 'Copy Details'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 font-bold text-xs cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
