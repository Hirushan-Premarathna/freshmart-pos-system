import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeftRight,
  CheckCircle2,
  PackageCheck,
  RotateCcw,
  Search,
  ShieldAlert,
  Ticket,
  Trash2,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { formatMoney, multiplyPriceByQty } from '../../lib/money';
import { processReturnOrExchangeTransaction } from '../../services/posEngine';
import type { PaymentMethod, Product, Sale, StoreVoucher } from '../../types/pos';
import { QrCodeImg } from '../common/CodeRenderers';
import { ManagerPinModal } from '../common/ManagerPinModal';

interface ReturnDraftLine {
  productId: string;
  name: string;
  maxQty: number;
  qty: number;
  unitPriceCents: number;
  condition: 'good_restock' | 'damaged_waste';
  reason: string;
  batchId?: string;
}

export const ReturnsScreen: React.FC = () => {
  const { settings, activeBranch, activeCounter, activeUser, users, pushToast } = usePos();
  const branchId = activeBranch?.id ?? 'br_main';
  const counterId = activeCounter?.id ?? 'cnt_main_1';
  const sym = settings?.currencySymbol ?? 'Rs.';

  const sales =
    useLiveQuery(
      () => db.sales.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];
  const products = useLiveQuery(() => db.products.filter((p) => !p.archived).toArray(), []) ?? [];
  const returns =
    useLiveQuery(
      () => db.returns.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];
  const vouchers = useLiveQuery(() => db.vouchers.toArray(), []) ?? [];

  const [lookup, setLookup] = useState('');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [noReceiptMode, setNoReceiptMode] = useState(false);
  const [returnLines, setReturnLines] = useState<ReturnDraftLine[]>([]);
  const [exchangeLines, setExchangeLines] = useState<
    { productId: string; name: string; qty: number; unitPriceCents: number }[]
  >([]);
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('cash');
  const [createdVoucher, setCreatedVoucher] = useState<StoreVoucher | null>(null);
  const [managerApproval, setManagerApproval] = useState<{
    reason: string;
    onDone: (approver: string) => void;
  } | null>(null);

  const matchingSales = useMemo(() => {
    const q = lookup.trim().toLowerCase();
    if (!q) return sales.slice(0, 8);
    return sales.filter(
      (s) =>
        s.invoiceNo.toLowerCase().includes(q) ||
        (s.customerName ?? '').toLowerCase().includes(q)
    );
  }, [sales, lookup]);

  const selectSaleForReturn = (sale: Sale) => {
    setSelectedSale(sale);
    setNoReceiptMode(false);
    setReturnLines(
      sale.items
        .filter((i) => i.qty > i.returnedQty)
        .map((i) => {
          // Exact net discounted unit price paid (D-01: never over-refunding!)
          const netUnitCents =
            i.qty > 0 ? Math.round((i.lineTotalCents * 1000) / Math.round(i.qty * 1000)) : i.unitPriceCents;
          return {
            productId: i.productId,
            name: i.name,
            maxQty: Math.round((i.qty - i.returnedQty) * 1000) / 1000,
            qty: 0,
            unitPriceCents: netUnitCents,
            condition: 'good_restock',
            reason: 'Customer Changed Mind',
            batchId: i.batchId,
          };
        })
    );
    setExchangeLines([]);
  };

  const addNoReceiptProduct = (p: Product) => {
    setReturnLines((prev) => {
      if (prev.some((x) => x.productId === p.id)) return prev;
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          maxQty: 20,
          qty: 1,
          unitPriceCents: p.sellingPriceCents,
          condition: 'good_restock',
          reason: 'No-Receipt Return',
        },
      ];
    });
  };

  const addExchangeItem = (p: Product) => {
    setExchangeLines((prev) => {
      const idx = prev.findIndex((x) => x.productId === p.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { productId: p.id, name: p.name, qty: 1, unitPriceCents: p.sellingPriceCents }];
    });
  };

  const activeReturns = returnLines.filter((l) => l.qty > 0);
  const totalReturnCents = activeReturns.reduce(
    (s, l) => s + multiplyPriceByQty(l.unitPriceCents, l.qty),
    0
  );
  const totalExchangeCents = exchangeLines.reduce(
    (s, l) => s + multiplyPriceByQty(l.unitPriceCents, l.qty),
    0
  );
  const netDifferenceCents = totalExchangeCents - totalReturnCents;

  const executeCommit = async (approverName?: string) => {
    if (!activeUser || activeReturns.length === 0) return;
    const { record, voucher } = await processReturnOrExchangeTransaction({
      branchId,
      counterId,
      originalSale: selectedSale ?? undefined,
      returnItems: activeReturns.map((l) => ({
        productId: l.productId,
        name: l.name,
        qty: l.qty,
        unitPriceCents: l.unitPriceCents,
        condition: l.condition,
        reason: l.reason,
        batchId: l.batchId,
      })),
      exchangeItems: exchangeLines.length > 0 ? exchangeLines : undefined,
      refundMethod,
      user: activeUser,
      approvedBy: approverName,
    });

    if (voucher) setCreatedVoucher(voucher);
    setSelectedSale(null);
    setNoReceiptMode(false);
    setReturnLines([]);
    setExchangeLines([]);
    pushToast({
      type: 'success',
      message: `${exchangeLines.length ? 'Exchange' : 'Return'} ${record.returnNo} processed cleanly!`,
    });
  };

  const handleSubmit = () => {
    if (!activeUser || !settings || activeReturns.length === 0) return;

    // Return Policy Guardrail Check (D-05): No-Receipt OR Exceeds Return Policy Days
    let needsOverrideReason = '';
    if (noReceiptMode && !activeUser.permissions.canNoReceiptReturn) {
      needsOverrideReason = 'No-receipt return requires Manager PIN / Remote Approval.';
    } else if (selectedSale) {
      const ageDays = Math.floor(
        (Date.now() - new Date(selectedSale.createdAt).getTime()) / (1000 * 60 * 60 * 24)
      );
      if (ageDays > settings.returnPolicyDays) {
        needsOverrideReason = `Receipt is ${ageDays} days old (exceeds ${settings.returnPolicyDays}-day return policy).`;
      }
    }

    if (needsOverrideReason) {
      setManagerApproval({
        reason: needsOverrideReason,
        onDone: (approver) => {
          setManagerApproval(null);
          void executeCommit(approver);
        },
      });
      return;
    }

    void executeCommit();
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <RotateCcw className="w-6 h-6 text-rose-600" />
            Returns, Refunds, Store E-Vouchers & 1-Step Exchanges
          </h1>
          <p className="text-xs text-slate-500">
            Honors exact original discounted price · Routes Good Stock vs. Damaged Waste · Reverses loyalty points automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectedSale(null);
            setNoReceiptMode(true);
            setReturnLines([]);
            setExchangeLines([]);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-xs font-extrabold cursor-pointer"
        >
          <ShieldAlert className="w-4 h-4" />
          No-Receipt Return (Manager Override)
        </button>
      </div>

      {/* Created Store Credit E-Voucher Display */}
      {createdVoucher && (
        <div className="bg-indigo-50 dark:bg-indigo-950/50 border-2 border-indigo-400 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <QrCodeImg value={createdVoucher.code} size={90} />
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase text-indigo-700 dark:text-indigo-300">
                <Ticket className="w-4 h-4" /> Store Credit E-Voucher Issued!
              </div>
              <div className="text-2xl font-mono font-black text-slate-900 dark:text-white mt-0.5">
                {createdVoucher.code}
              </div>
              <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                Redeemable Value: {formatMoney(createdVoucher.balanceCents, sym)}
              </div>
              <div className="text-xs text-slate-500">
                Enter this code in Payment Modal → E-Voucher at Checkout.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCreatedVoucher(null)}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Receipt Scanner / Lookup */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="font-extrabold text-sm">1. Scan Receipt Barcode or Select Sale</div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={lookup}
              onChange={(e) => setLookup(e.target.value)}
              placeholder="Scan invoice # (e.g. BR1-C1...) or customer..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
            {matchingSales.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => selectSaleForReturn(s)}
                className={`w-full py-3 px-2.5 text-left rounded-xl transition cursor-pointer flex items-center justify-between ${
                  selectedSale?.id === s.id
                    ? 'bg-emerald-50 dark:bg-emerald-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div>
                  <div className="font-mono font-bold text-xs text-slate-900 dark:text-white">
                    {s.invoiceNo}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {s.customerName} · {new Date(s.createdAt).toLocaleString()}
                  </div>
                  <span
                    className={`inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      s.status === 'completed'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {s.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-black text-sm">{formatMoney(s.grandTotalCents, sym)}</div>
                  <div className="text-[10px] text-slate-400">{s.items.length} items</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Return Condition Routing + One-Step Exchange + Refund */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          {!selectedSale && !noReceiptMode ? (
            <div className="py-16 text-center text-slate-400 text-sm">
              Select an invoice on the left or click <strong>No-Receipt Return</strong> to start.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="font-black text-base">
                    {selectedSale ? `Return / Exchange for ${selectedSale.invoiceNo}` : 'No-Receipt Return'}
                  </div>
                  <div className="text-xs text-slate-500">
                    Choose return quantities & route Good Stock vs. Damaged/Spoiled Waste.
                  </div>
                </div>
                {noReceiptMode && (
                  <select
                    value=""
                    onChange={(e) => {
                      const p = products.find((x) => x.id === e.target.value);
                      if (p) addNoReceiptProduct(p);
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold bg-white dark:bg-slate-950"
                  >
                    <option value="">+ Add Item to Return...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatMoney(p.sellingPriceCents, sym, 0)})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-2.5">
                {returnLines.map((line, idx) => (
                  <div
                    key={line.productId}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm">{line.name}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Original Net Paid Price: <strong>{formatMoney(line.unitPriceCents, sym)}</strong> · Max Returnable: {line.maxQty}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-bold">Return Qty:</label>
                        <input
                          type="number"
                          min="0"
                          max={line.maxQty}
                          step="0.25"
                          value={line.qty}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(line.maxQty, parseFloat(e.target.value) || 0));
                            setReturnLines((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, qty: val } : x))
                            );
                          }}
                          className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-center text-xs"
                        />
                      </div>
                    </div>

                    {line.qty > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setReturnLines((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, condition: 'good_restock' } : x))
                              )
                            }
                            className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer flex items-center justify-center gap-1 ${
                              line.condition === 'good_restock'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            <PackageCheck className="w-3.5 h-3.5" /> Good → Restock
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReturnLines((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, condition: 'damaged_waste' } : x))
                              )
                            }
                            className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer flex items-center justify-center gap-1 ${
                              line.condition === 'damaged_waste'
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Damaged → Waste
                          </button>
                        </div>
                        <select
                          value={line.reason}
                          onChange={(e) =>
                            setReturnLines((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, reason: e.target.value } : x))
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        >
                          <option>Customer Changed Mind</option>
                          <option>Wrong Pack Size / Flavor</option>
                          <option>Damaged Packaging</option>
                          <option>Spoiled / Quality Issue</option>
                          <option>Near / Past Expiry</option>
                        </select>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Optional One-Step Exchange Picker (D-03) */}
              <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-xs text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                    <ArrowLeftRight className="w-4 h-4" />
                    Optional 1-Step Exchange (Swap with Replacement Item)
                  </div>
                  <select
                    value=""
                    onChange={(e) => {
                      const p = products.find((x) => x.id === e.target.value);
                      if (p) addExchangeItem(p);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-xs font-bold"
                  >
                    <option value="">+ Pick Replacement Item...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.emoji} {p.name} ({formatMoney(p.sellingPriceCents, sym, 0)})
                      </option>
                    ))}
                  </select>
                </div>
                {exchangeLines.length > 0 && (
                  <div className="space-y-1">
                    {exchangeLines.map((ex) => (
                      <div key={ex.productId} className="flex items-center justify-between text-xs bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg">
                        <span className="font-semibold">
                          {ex.name} × {ex.qty}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold tabular-nums">
                            {formatMoney(multiplyPriceByQty(ex.unitPriceCents, ex.qty), sym)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExchangeLines((prev) => prev.filter((x) => x.productId !== ex.productId))
                            }
                            className="text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Settlement Method & Summary */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950">
                    <div className="text-slate-500">Return Credit</div>
                    <div className="text-base font-black text-rose-600">{formatMoney(totalReturnCents, sym)}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950">
                    <div className="text-slate-500">Exchange Value</div>
                    <div className="text-base font-black text-blue-600">{formatMoney(totalExchangeCents, sym)}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40">
                    <div className="text-slate-500">
                      {netDifferenceCents > 0 ? 'Customer Pays' : 'Net Refund'}
                    </div>
                    <div className="text-base font-black text-emerald-700 dark:text-emerald-400">
                      {formatMoney(Math.abs(netDifferenceCents), sym)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold">Refund / Settle Method:</span>
                    <select
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                    >
                      <option value="cash">Cash Drawer</option>
                      <option value="card">Original Card / Digital</option>
                      <option value="voucher">Issue Store Credit E-Voucher</option>
                      <option value="store_credit">Customer Credit Account</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={activeReturns.length === 0}
                    onClick={handleSubmit}
                    className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Complete {exchangeLines.length ? 'Exchange' : 'Return'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Return History & Active E-Vouchers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
          <h3 className="font-extrabold text-sm mb-3">Recent Returns & Exchanges ({returns.length})</h3>
          {returns.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">No returns logged yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {returns.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">
                      {r.returnNo}{' '}
                      <span className="text-slate-400 font-normal">
                        ({r.originalInvoiceNo ?? 'No Receipt'})
                      </span>
                    </div>
                    <div className="text-slate-500">
                      {r.items.map((i) => `${i.name} ×${i.qty} [${i.condition === 'good_restock' ? 'Restocked' : 'Waste'}]`).join(', ')}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-black text-rose-600">{formatMoney(r.totalRefundCents, sym)}</div>
                    <div className="text-[10px] uppercase text-slate-400">{r.refundMethod}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
          <h3 className="font-extrabold text-sm mb-3 flex items-center gap-1.5">
            <Ticket className="w-4 h-4 text-indigo-600" /> Active Store E-Vouchers ({vouchers.filter((v) => v.active).length})
          </h3>
          <div className="space-y-2 text-xs">
            {vouchers.length === 0 ? (
              <div className="text-slate-500 py-6 text-center">No vouchers issued yet.</div>
            ) : (
              vouchers.map((v) => (
                <div key={v.code} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 flex justify-between items-center">
                  <div>
                    <div className="font-mono font-black">{v.code}</div>
                    <div className="text-[10px] text-slate-500">From {v.sourceReturnNo}</div>
                  </div>
                  <div className="font-black text-emerald-600 tabular-nums">
                    {formatMoney(v.balanceCents, sym)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {managerApproval && activeUser && (
        <ManagerPinModal
          title="Return Policy Override"
          description={managerApproval.reason}
          actionType="no_receipt_return"
          branchId={branchId}
          currentUser={activeUser}
          users={users}
          onApproved={managerApproval.onDone}
          onCancel={() => setManagerApproval(null)}
        />
      )}
    </div>
  );
};
