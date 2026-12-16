import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BellRing,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  Landmark,
  Wallet,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { exportRowsToExcel, exportTableToPdf } from '../../lib/exportUtils';
import { daysUntil, formatMoney, toCents, todayIsoDate } from '../../lib/money';
import { recordSupplierPaymentTransaction } from '../../services/posEngine';
import type { SupplierPayment } from '../../types/pos';

export const PayablesScreen: React.FC = () => {
  const { settings, activeBranch, activeUser, pushToast } = usePos();
  const branchId = activeBranch?.id ?? 'br_main';
  const sym = settings?.currencySymbol ?? 'Rs.';

  const suppliers = useLiveQuery(() => db.suppliers.toArray(), []) ?? [];
  const grns =
    useLiveQuery(
      () => db.grns.where('status').equals('approved').reverse().sortBy('createdAt'),
      []
    ) ?? [];
  const payments =
    useLiveQuery(() => db.supplierPayments.reverse().sortBy('createdAt'), []) ?? [];
  const purchaseReturns =
    useLiveQuery(() => db.purchaseReturns.reverse().sortBy('createdAt'), []) ?? [];

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('sup_fonterra');
  const [payMethod, setPayMethod] = useState<SupplierPayment['method']>('bank_transfer');
  const [payAmount, setPayAmount] = useState('');
  const [selectedGrnIds, setSelectedGrnIds] = useState<string[]>([]);
  const [reference, setReference] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [bankName, setBankName] = useState('Commercial Bank');
  const [pdcDate, setPdcDate] = useState('');

  // Aging Calculation across all unpaid approved GRNs (H-06)
  const agingRows = useMemo(() => {
    return suppliers.map((sup) => {
      const supGrns = grns.filter((g) => g.supplierId === sup.id && g.paymentStatus !== 'paid');
      let b0_30 = 0;
      let b31_60 = 0;
      let b61_90 = 0;
      let b90Plus = 0;

      for (const g of supGrns) {
        const netRemaining = Math.max(0, g.grandTotalCents - g.returnedTotalCents - g.paidCents);
        const daysPastInv = Math.max(0, -(daysUntil(g.supplierInvoiceDate) ?? 0));
        if (daysPastInv <= 30) b0_30 += netRemaining;
        else if (daysPastInv <= 60) b31_60 += netRemaining;
        else if (daysPastInv <= 90) b61_90 += netRemaining;
        else b90Plus += netRemaining;
      }
      return {
        supplier: sup,
        b0_30,
        b31_60,
        b61_90,
        b90Plus,
        total: b0_30 + b31_60 + b61_90 + b90Plus,
      };
    });
  }, [suppliers, grns]);

  const dueSoonGrns = useMemo(() => {
    return grns.filter((g) => {
      if (g.paymentStatus === 'paid') return false;
      const left = daysUntil(g.dueDate);
      return left !== null && left <= 5;
    });
  }, [grns]);

  const upcomingPdcs = useMemo(() => {
    return payments.filter(
      (p) => p.method === 'cheque' && p.pdcMaturityDate && !p.pdcCleared
    );
  }, [payments]);

  const activeSupplier = suppliers.find((s) => s.id === selectedSupplierId) ?? suppliers[0];
  const activeSupplierUnpaidGrns = useMemo(
    () =>
      activeSupplier
        ? grns.filter((g) => g.supplierId === activeSupplier.id && g.paymentStatus !== 'paid')
        : [],
    [grns, activeSupplier]
  );

  // Build Statement-Style Supplier Ledger (H-05)
  const supplierLedgerEntries = useMemo(() => {
    if (!activeSupplier) return [];
    const entries: {
      date: string;
      ref: string;
      type: string;
      debitCents: number;
      creditCents: number;
    }[] = [];
    for (const g of grns.filter((x) => x.supplierId === activeSupplier.id)) {
      entries.push({
        date: g.approvedAt ?? g.createdAt,
        ref: `${g.grnNumber} (Inv ${g.supplierInvoiceNo})`,
        type: 'GRN Invoice',
        debitCents: 0,
        creditCents: g.grandTotalCents,
      });
    }
    for (const pr of purchaseReturns.filter((x) => x.supplierId === activeSupplier.id)) {
      entries.push({
        date: pr.createdAt,
        ref: `${pr.debitNoteNo} (${pr.grnNumber})`,
        type: 'Debit Note Return',
        debitCents: pr.totalCents,
        creditCents: 0,
      });
    }
    for (const p of payments.filter((x) => x.supplierId === activeSupplier.id)) {
      entries.push({
        date: p.createdAt,
        ref: `${p.voucherNo} (${p.method.replace('_', ' ')})`,
        type: 'Payment Voucher',
        debitCents: p.amountCents,
        creditCents: 0,
      });
    }
    entries.sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    return entries.map((e) => {
      running = running + e.creditCents - e.debitCents;
      return { ...e, balanceCents: running };
    });
  }, [activeSupplier, grns, purchaseReturns, payments]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSupplier || !activeUser) return;
    const totalPayCents = toCents(payAmount);
    if (totalPayCents <= 0) return;

    // Allocate across selected GRNs (or FIFO across all unpaid GRNs if none manually checked!) — H-03 & H-04
    const targetGrns =
      selectedGrnIds.length > 0
        ? activeSupplierUnpaidGrns.filter((g) => selectedGrnIds.includes(g.id))
        : activeSupplierUnpaidGrns;

    let leftToAllocate = totalPayCents;
    const allocations: { grnId: string; amountCents: number }[] = [];
    for (const g of targetGrns) {
      if (leftToAllocate <= 0) break;
      const owed = Math.max(0, g.grandTotalCents - g.returnedTotalCents - g.paidCents);
      const alloc = Math.min(owed, leftToAllocate);
      if (alloc > 0) {
        allocations.push({ grnId: g.id, amountCents: alloc });
        leftToAllocate -= alloc;
      }
    }

    const voucher = await recordSupplierPaymentTransaction({
      supplierId: activeSupplier.id,
      branchId,
      method: payMethod,
      amountCents: totalPayCents,
      allocations,
      reference: reference.trim() || undefined,
      chequeNo: payMethod === 'cheque' ? chequeNo.trim() : undefined,
      bankName: payMethod === 'cheque' ? bankName.trim() : undefined,
      pdcMaturityDate: payMethod === 'cheque' && pdcDate ? pdcDate : undefined,
      user: activeUser,
    });

    setPayAmount('');
    setSelectedGrnIds([]);
    setReference('');
    setChequeNo('');
    setPdcDate('');
    pushToast({
      type: 'success',
      message: `Payment Voucher ${voucher.voucherNo} recorded (${allocations.length} GRN${allocations.length === 1 ? '' : 's'} settled)!`,
    });
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Landmark className="w-6 h-6 text-emerald-600" />
            Supplier Payments, Multi-GRN Settlement & Payables Aging
          </h1>
          <p className="text-xs text-slate-500">
            Consolidated multi-GRN payments · Partial settlements · Post-Dated Cheque (PDC) maturity tracking · 0-30/31-60/61-90/90+ Aging.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                `supplier-aging-${todayIsoDate()}.xlsx`,
                'PayablesAging',
                ['Supplier', '0-30 Days', '31-60 Days', '61-90 Days', '90+ Overdue', 'Total Payable'],
                agingRows.map((r) => [
                  r.supplier.name,
                  (r.b0_30 / 100).toFixed(2),
                  (r.b31_60 / 100).toFixed(2),
                  (r.b61_90 / 100).toFixed(2),
                  (r.b90Plus / 100).toFixed(2),
                  (r.total / 100).toFixed(2),
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-600" /> Aging Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportTableToPdf({
                filename: `supplier-ledger-${activeSupplier?.name ?? 'all'}.pdf`,
                businessName: settings?.businessName ?? 'FreshMart',
                title: `Supplier Statement — ${activeSupplier?.name ?? ''}`,
                headers: ['Date', 'Reference', 'Type', 'Debit (Paid/Ret)', 'Credit (GRN)', 'Balance'],
                rows: supplierLedgerEntries.map((e) => [
                  new Date(e.date).toLocaleDateString(),
                  e.ref,
                  e.type,
                  e.debitCents ? formatMoney(e.debitCents, sym) : '-',
                  e.creditCents ? formatMoney(e.creditCents, sym) : '-',
                  formatMoney(e.balanceCents, sym),
                ]),
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <FileText className="w-4 h-4" /> Print Statement PDF
          </button>
        </div>
      </div>

      {/* Due Payment & Maturing PDC Alerts (H-07) */}
      {(dueSoonGrns.length > 0 || upcomingPdcs.length > 0) && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 space-y-2 text-xs">
          <div className="font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
            <BellRing className="w-4 h-4" /> Supplier Due & Post-Dated Cheque (PDC) Reminders
          </div>
          <div className="flex flex-wrap gap-2">
            {dueSoonGrns.map((g) => {
              const left = daysUntil(g.dueDate) ?? 0;
              const rem = Math.max(0, g.grandTotalCents - g.returnedTotalCents - g.paidCents);
              return (
                <div
                  key={g.id}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800"
                >
                  <strong>{g.supplierName}</strong> ({g.grnNumber}):{' '}
                  <span className="font-black text-rose-600">{formatMoney(rem, sym)}</span>{' '}
                  <span className="text-amber-700 font-semibold">
                    {left < 0 ? `${Math.abs(left)}d OVERDUE` : `Due in ${left}d`}
                  </span>
                </div>
              );
            })}
            {upcomingPdcs.map((p) => (
              <div
                key={p.id}
                className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800"
              >
                <CalendarClock className="w-3.5 h-3.5 inline mr-1 text-blue-600" />
                PDC Cheque #{p.chequeNo} ({p.supplierName}): <strong>{formatMoney(p.amountCents, sym)}</strong> matures {p.pdcMaturityDate}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payables Aging Summary Table (H-06) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-extrabold text-sm">
          Supplier Payables Aging Report (0–30 / 31–60 / 61–90 / 90+ Days)
        </div>
        <table className="w-full text-left text-xs tabular-nums">
          <thead className="bg-slate-50 dark:bg-slate-950 uppercase text-slate-500 font-bold">
            <tr>
              <th className="p-3">Supplier</th>
              <th className="p-3 text-right">Current (0–30d)</th>
              <th className="p-3 text-right">31–60 Days</th>
              <th className="p-3 text-right">61–90 Days</th>
              <th className="p-3 text-right text-rose-600">90+ Overdue</th>
              <th className="p-3 text-right">Total Owed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {agingRows.map((r) => (
              <tr
                key={r.supplier.id}
                onClick={() => setSelectedSupplierId(r.supplier.id)}
                className={`cursor-pointer transition ${
                  activeSupplier?.id === r.supplier.id
                    ? 'bg-emerald-50 dark:bg-emerald-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <td className="p-3 font-bold flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-slate-400" />
                  {r.supplier.name}
                </td>
                <td className="p-3 text-right">{formatMoney(r.b0_30, sym)}</td>
                <td className="p-3 text-right text-amber-600 font-semibold">{formatMoney(r.b31_60, sym)}</td>
                <td className="p-3 text-right text-orange-600 font-bold">{formatMoney(r.b61_90, sym)}</td>
                <td className="p-3 text-right text-rose-600 font-black">{formatMoney(r.b90Plus, sym)}</td>
                <td className="p-3 text-right font-black">{formatMoney(r.total, sym)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Split: Record Multi-GRN Payment & Supplier Statement Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleRecordPayment}
          className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-emerald-600" /> Record Supplier Payout (Multi-GRN / Partial)
            </h3>
            <select
              value={activeSupplier?.id ?? ''}
              onChange={(e) => {
                setSelectedSupplierId(e.target.value);
                setSelectedGrnIds([]);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            <div className="font-bold text-slate-500 uppercase text-[10px]">
              Select Pending GRNs to Settle (leave unchecked for auto-FIFO allocation):
            </div>
            {activeSupplierUnpaidGrns.length === 0 ? (
              <div className="py-4 text-center text-emerald-600 font-bold">
                ✓ No unpaid approved GRNs for this supplier!
              </div>
            ) : (
              activeSupplierUnpaidGrns.map((g) => {
                const remaining = Math.max(0, g.grandTotalCents - g.returnedTotalCents - g.paidCents);
                const checked = selectedGrnIds.includes(g.id);
                return (
                  <label
                    key={g.id}
                    className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? selectedGrnIds.filter((x) => x !== g.id)
                            : [...selectedGrnIds, g.id];
                          setSelectedGrnIds(next);
                          const sum = activeSupplierUnpaidGrns
                            .filter((x) => next.includes(x.id))
                            .reduce(
                              (s, x) => s + Math.max(0, x.grandTotalCents - x.returnedTotalCents - x.paidCents),
                              0
                            );
                          if (sum > 0) setPayAmount((sum / 100).toFixed(2));
                        }}
                      />
                      <div>
                        <div className="font-mono font-bold">{g.grnNumber}</div>
                        <div className="text-[10px] text-slate-500">
                          Inv {g.supplierInvoiceNo} · Due {g.dueDate} · Status: {g.paymentStatus}
                        </div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="font-black text-rose-600">{formatMoney(remaining, sym)}</div>
                      <div className="text-[10px] text-slate-400">
                        Paid {formatMoney(g.paidCents, sym, 0)}
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold block mb-1">Payment Method</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as SupplierPayment['method'])}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque / Post-Dated Cheque (PDC)</option>
                <option value="cash_safe">Cash (Store Safe)</option>
                <option value="cash_petty">Cash (Petty Cash)</option>
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">Payment Amount ({sym}) *</label>
              <input
                type="number"
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="Partial or Full Amount"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-black"
              />
            </div>
          </div>

          {payMethod === 'cheque' ? (
            <div className="grid grid-cols-3 gap-2">
              <input
                required
                placeholder="Cheque #"
                value={chequeNo}
                onChange={(e) => setChequeNo(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="Bank Name"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="date"
                title="PDC Maturity Date"
                value={pdcDate}
                onChange={(e) => setPdcDate(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          ) : (
            <input
              placeholder="Transfer Reference / Receipt Note (Optional)"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          )}

          <button
            type="submit"
            disabled={activeSupplierUnpaidGrns.length === 0}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" /> Post Payment Voucher
          </button>
        </form>

        {/* Statement-Style Supplier Ledger (H-05) */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="font-black text-sm">
            Supplier Statement Ledger — {activeSupplier?.name}
          </h3>
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-950 uppercase text-slate-500 font-bold">
                <tr>
                  <th className="p-2">Date</th>
                  <th className="p-2">Entry / Ref</th>
                  <th className="p-2 text-right">Debit</th>
                  <th className="p-2 text-right">Credit</th>
                  <th className="p-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {supplierLedgerEntries.map((row, idx) => (
                  <tr key={idx}>
                    <td className="p-2 text-slate-500">{new Date(row.date).toLocaleDateString()}</td>
                    <td className="p-2">
                      <div className="font-bold">{row.type}</div>
                      <div className="text-[10px] font-mono text-slate-500">{row.ref}</div>
                    </td>
                    <td className="p-2 text-right text-emerald-600 font-bold">
                      {row.debitCents ? formatMoney(row.debitCents, sym, 0) : '—'}
                    </td>
                    <td className="p-2 text-right text-rose-600 font-bold">
                      {row.creditCents ? formatMoney(row.creditCents, sym, 0) : '—'}
                    </td>
                    <td className="p-2 text-right font-black">{formatMoney(row.balanceCents, sym, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
