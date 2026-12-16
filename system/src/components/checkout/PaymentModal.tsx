import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  QrCode,
  Scissors,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import { formatMoney, getSmartQuickCashCents, toCents, uid } from '../../lib/money';
import type {
  BusinessSettings,
  CartItem,
  Customer,
  PaymentMethod,
  SalePayment,
} from '../../types/pos';
import { QrCodeImg } from '../common/CodeRenderers';

interface PaymentModalProps {
  totalCents: number;
  items: CartItem[];
  customer?: Customer;
  settings: BusinessSettings;
  branchName: string;
  onBroadcastQr: (qrPayload: string, label: string, amountCents: number) => void;
  onComplete: (payments: SalePayment[]) => Promise<void>;
  onClose: () => void;
}

const METHOD_META: {
  id: PaymentMethod;
  label: string;
  sub: string;
  icon: React.ReactNode;
  color: string;
}[] = [
  { id: 'cash', label: 'Cash', sub: 'Drawer kicks auto', icon: <Banknote className="w-5 h-5" />, color: 'emerald' },
  { id: 'card', label: 'Card / NFC', sub: 'Visa · Master · Tap', icon: <CreditCard className="w-5 h-5" />, color: 'blue' },
  { id: 'lanka_qr', label: 'LankaQR', sub: 'Dynamic Scan & Pay', icon: <QrCode className="w-5 h-5" />, color: 'violet' },
  { id: 'koko', label: 'Koko BNPL', sub: '3 × 0% Installments', icon: <Sparkles className="w-5 h-5" />, color: 'pink' },
  { id: 'mintpay', label: 'Mintpay', sub: '3 × Split Pay', icon: <Wallet className="w-5 h-5" />, color: 'teal' },
  { id: 'bank_transfer', label: 'Bank Transfer', sub: 'CEFTS / Direct', icon: <Building2 className="w-5 h-5" />, color: 'slate' },
  { id: 'store_credit', label: 'Store Credit', sub: 'Customer Khata', icon: <UserCheck className="w-5 h-5" />, color: 'amber' },
  { id: 'loyalty_points', label: 'Loyalty Pts', sub: 'Redeem Rewards', icon: <Star className="w-5 h-5" />, color: 'yellow' },
  { id: 'voucher', label: 'E-Voucher', sub: 'Return Credit Code', icon: <Ticket className="w-5 h-5" />, color: 'indigo' },
];

export const PaymentModal: React.FC<PaymentModalProps> = ({
  totalCents,
  items,
  customer,
  settings,
  branchName,
  onBroadcastQr,
  onComplete,
  onClose,
}) => {
  const sym = settings.currencySymbol;
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('cash');
  const [payments, setPayments] = useState<SalePayment[]>([]);
  const [amountInput, setAmountInput] = useState<string>((totalCents / 100).toFixed(2));
  const [reference, setReference] = useState('');
  const [voucherCode, setVoucherCode] = useState('');
  const [voucherError, setVoucherError] = useState('');
  const [loyaltyPin, setLoyaltyPin] = useState('');
  const [splitMode, setSplitMode] = useState<'none' | 'equal' | 'items'>('none');
  const [splitCount, setSplitCount] = useState<number>(2);
  const [selectedSplitItemIds, setSelectedSplitItemIds] = useState<string[]>([]);
  const [payerLabel, setPayerLabel] = useState('Payer 1');
  const [submitting, setSubmitting] = useState(false);

  const paidSoFarCents = useMemo(
    () => payments.reduce((sum, p) => sum + p.amountCents, 0),
    [payments]
  );
  const remainingCents = Math.max(0, totalCents - paidSoFarCents);

  const quickCashButtons = useMemo(() => getSmartQuickCashCents(remainingCents), [remainingCents]);

  // Keep input aligned with remaining balance when payments change
  useEffect(() => {
    if (splitMode === 'none') {
      setAmountInput((remainingCents / 100).toFixed(2));
    } else if (splitMode === 'equal') {
      const share = Math.ceil(totalCents / Math.max(2, splitCount));
      setAmountInput((Math.min(remainingCents, share) / 100).toFixed(2));
    }
  }, [remainingCents, splitMode, splitCount, totalCents]);

  // Update amount when selecting specific items for split-by-item (C-10)
  useEffect(() => {
    if (splitMode === 'items' && selectedSplitItemIds.length > 0) {
      const sum = items
        .filter((it) => selectedSplitItemIds.includes(it.id))
        .reduce((acc, it) => acc + it.lineTotalCents, 0);
      setAmountInput((Math.min(remainingCents, sum) / 100).toFixed(2));
    }
  }, [splitMode, selectedSplitItemIds, items, remainingCents]);

  const dynamicQrPayload = useMemo(() => {
    const amt = Math.min(remainingCents, Math.max(0, toCents(amountInput) || remainingCents));
    return `LANKAQR://PAY?merchant=${encodeURIComponent(settings.businessName)}&branch=${encodeURIComponent(branchName)}&amt=${(amt / 100).toFixed(2)}&ccy=${settings.currencyCode}&ref=${Date.now().toString().slice(-6)}`;
  }, [amountInput, remainingCents, settings.businessName, settings.currencyCode, branchName]);

  // Broadcast QR automatically to live CFD when LankaQR / Koko / Mintpay selected
  useEffect(() => {
    if (selectedMethod === 'lanka_qr' || selectedMethod === 'koko' || selectedMethod === 'mintpay') {
      const amt = toCents(amountInput) || remainingCents;
      const label =
        selectedMethod === 'lanka_qr'
          ? 'SCAN TO PAY (LankaQR)'
          : selectedMethod === 'koko'
          ? 'SCAN WITH KOKO APP (3× 0%)'
          : 'SCAN WITH MINTPAY APP';
      onBroadcastQr(dynamicQrPayload, label, amt);
    }
  }, [selectedMethod, dynamicQrPayload, amountInput, remainingCents, onBroadcastQr]);

  const availableLoyaltyValueCents = customer
    ? customer.loyaltyPoints * settings.loyaltyRedeemValueCents
    : 0;
  const remainingCreditHeadroomCents = customer
    ? Math.max(0, customer.creditLimitCents - customer.creditBalanceCents)
    : 0;

  const addTender = async (explicitTenderCents?: number, autoFinalizeIfPaid = false) => {
    setVoucherError('');
    if (remainingCents <= 0) return;

    const tenderCents = explicitTenderCents ?? toCents(amountInput);
    if (tenderCents <= 0) return;

    let appliedCents = Math.min(remainingCents, tenderCents);
    let changeCents = 0;

    if (selectedMethod === 'cash') {
      changeCents = Math.max(0, tenderCents - remainingCents);
    } else if (selectedMethod === 'store_credit') {
      if (!customer) {
        setVoucherError('Attach a customer first to bill on Store Credit / Khata.');
        return;
      }
      if (appliedCents > remainingCreditHeadroomCents) {
        setVoucherError(
          `Exceeds credit limit! Available credit headroom: ${formatMoney(remainingCreditHeadroomCents, sym)}.`
        );
        return;
      }
    } else if (selectedMethod === 'loyalty_points') {
      if (!customer) {
        setVoucherError('Attach a loyalty customer first.');
        return;
      }
      if (customer.loyaltyPin && loyaltyPin.trim() !== customer.loyaltyPin) {
        setVoucherError(`Loyalty redemption PIN required (Demo PIN: ${customer.loyaltyPin}).`);
        return;
      }
      if (appliedCents > availableLoyaltyValueCents) {
        appliedCents = availableLoyaltyValueCents;
      }
      if (appliedCents <= 0) {
        setVoucherError('Customer has 0 redeemable loyalty points.');
        return;
      }
    } else if (selectedMethod === 'voucher') {
      const code = voucherCode.trim().toUpperCase();
      if (!code) {
        setVoucherError('Enter an active Store Credit E-Voucher code.');
        return;
      }
      const voucher = await db.vouchers.get(code);
      if (!voucher || !voucher.active || voucher.balanceCents <= 0) {
        setVoucherError(`Voucher "${code}" not found or has Rs. 0.00 balance.`);
        return;
      }
      appliedCents = Math.min(appliedCents, voucher.balanceCents);
    }

    const nextPayment: SalePayment = {
      id: uid('pay'),
      method: selectedMethod,
      amountCents: appliedCents,
      tenderedCents: selectedMethod === 'cash' ? tenderCents : appliedCents,
      changeCents,
      reference: reference.trim() || undefined,
      voucherCode: selectedMethod === 'voucher' ? voucherCode.trim().toUpperCase() : undefined,
      payerLabel: splitMode !== 'none' ? payerLabel : undefined,
    };

    const nextPayments = [...payments, nextPayment];
    setPayments(nextPayments);
    setReference('');
    setVoucherCode('');
    if (splitMode !== 'none') {
      setPayerLabel(`Payer ${nextPayments.length + 1}`);
      setSelectedSplitItemIds([]);
    }

    const nextRemaining = Math.max(0, totalCents - nextPayments.reduce((s, p) => s + p.amountCents, 0));
    if (autoFinalizeIfPaid && nextRemaining === 0) {
      setSubmitting(true);
      try {
        await onComplete(nextPayments);
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleFinalize = async () => {
    if (remainingCents > 0) return;
    setSubmitting(true);
    try {
      await onComplete(payments);
    } finally {
      setSubmitting(false);
    }
  };

  const activeAmountCents = toCents(amountInput) || 0;
  const previewChangeCents =
    selectedMethod === 'cash' ? Math.max(0, activeAmountCents - remainingCents) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 md:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              Checkout Payment · Multi-Tender & Split Pay
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Combine Cash, Card, LankaQR, Koko, Mintpay, Loyalty or Store Credit on one bill.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSplitMode((m) => (m === 'none' ? 'equal' : 'none'))}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                splitMode !== 'none'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              {splitMode !== 'none' ? 'Split Active' : 'Split Bill'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 bg-slate-900 text-white">
          <div className="px-5 py-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Bill Total</div>
            <div className="text-2xl font-black tabular-nums">{formatMoney(totalCents, sym)}</div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">Paid So Far</div>
            <div className="text-2xl font-black tabular-nums text-emerald-400">{formatMoney(paidSoFarCents, sym)}</div>
          </div>
          <div className="px-5 py-3.5">
            <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
              {remainingCents === 0 ? 'Change Due' : 'Remaining Balance'}
            </div>
            <div
              className={`text-2xl font-black tabular-nums ${
                remainingCents === 0 ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {remainingCents === 0
                ? formatMoney(
                    payments.reduce((s, p) => s + (p.changeCents ?? 0), 0),
                    sym
                  )
                : formatMoney(remainingCents, sym)}
            </div>
          </div>
        </div>

        {/* Split Controls Bar (C-10) */}
        {splitMode !== 'none' && (
          <div className="px-6 py-3 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-bold text-blue-900 dark:text-blue-200">Split Mode:</span>
              <button
                type="button"
                onClick={() => setSplitMode('equal')}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  splitMode === 'equal' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                Equal Share
              </button>
              <button
                type="button"
                onClick={() => setSplitMode('items')}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  splitMode === 'items' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                By Items
              </button>
              {splitMode === 'equal' && (
                <div className="flex items-center gap-1 ml-2">
                  {[2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setSplitCount(n)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        splitCount === n
                          ? 'bg-slate-900 text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      ÷ {n}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-blue-800 dark:text-blue-300">Payer Label:</label>
              <input
                value={payerLabel}
                onChange={(e) => setPayerLabel(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 w-28"
              />
            </div>
            {splitMode === 'items' && (
              <div className="w-full flex flex-wrap gap-1.5 pt-1">
                {items.map((it) => {
                  const active = selectedSplitItemIds.includes(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() =>
                        setSelectedSplitItemIds((prev) =>
                          prev.includes(it.id) ? prev.filter((x) => x !== it.id) : [...prev, it.id]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {it.name} ({formatMoney(it.lineTotalCents, sym)})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6 max-h-[65vh] overflow-y-auto">
          {/* Left: Payment Method Grid */}
          <div className="md:col-span-5 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Select Payment Method
            </div>
            <div className="grid grid-cols-3 md:grid-cols-2 gap-2">
              {METHOD_META.map((m) => {
                const disabled =
                  (m.id === 'loyalty_points' && (!settings.modules.loyalty || !customer)) ||
                  (m.id === 'store_credit' && !customer);
                const selected = selectedMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setSelectedMethod(m.id);
                      setVoucherError('');
                    }}
                    className={`flex flex-col items-start p-3 rounded-xl border text-left transition min-h-[64px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      selected
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 ring-2 ring-emerald-500/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className={`mb-1 ${selected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}`}>
                      {m.icon}
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                      {m.label}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                      {m.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Tender Entry & Multi-Tender Ledger */}
          <div className="md:col-span-7 flex flex-col justify-between space-y-4">
            {remainingCents > 0 ? (
              <div className="space-y-4">
                {/* Smart Quick Cash Buttons (C-11) */}
                {selectedMethod === 'cash' && (
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      1-Tap Quick Cash Notes (Auto-Completes Bill)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {quickCashButtons.map((cents, idx) => (
                        <button
                          key={cents}
                          type="button"
                          disabled={submitting}
                          onClick={() => void addTender(cents, true)}
                          className={`py-3.5 px-3 rounded-xl font-extrabold tabular-nums text-sm border transition cursor-pointer ${
                            idx === 0
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-sm'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                          }`}
                        >
                          <div className="text-[10px] font-semibold uppercase opacity-80">
                            {idx === 0 ? 'Exact Cash' : 'Quick Note'}
                          </div>
                          <div>{formatMoney(cents, sym, 0)}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Dynamic LankaQR / Koko / Mintpay Live QR Display */}
                {(selectedMethod === 'lanka_qr' || selectedMethod === 'koko' || selectedMethod === 'mintpay') && (
                  <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <QrCodeImg value={dynamicQrPayload} size={116} />
                    <div className="space-y-1.5 text-sm">
                      <div className="font-extrabold text-slate-900 dark:text-white">
                        {selectedMethod === 'lanka_qr'
                          ? 'Dynamic LankaQR Active (Synced to CFD)'
                          : selectedMethod === 'koko'
                          ? 'Koko BNPL — 3 Interest-Free Payments'
                          : 'Mintpay — 3 Easy Installments'}
                      </div>
                      {(selectedMethod === 'koko' || selectedMethod === 'mintpay') && (
                        <div className="text-xs font-semibold text-pink-600 dark:text-pink-400 tabular-nums">
                          3 × {formatMoney(Math.ceil((toCents(amountInput) || remainingCents) / 3), sym)} / month
                        </div>
                      )}
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Shopper scans QR on counter display or phone, then tap Confirm Payment below.
                      </p>
                    </div>
                  </div>
                )}

                {/* Store Credit Info */}
                {selectedMethod === 'store_credit' && customer && (
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs space-y-1">
                    <div className="font-bold text-amber-900 dark:text-amber-200">
                      Customer Credit Account: {customer.name}
                    </div>
                    <div className="flex justify-between tabular-nums">
                      <span>Credit Limit: {formatMoney(customer.creditLimitCents, sym)}</span>
                      <span>Current Owed: {formatMoney(customer.creditBalanceCents, sym)}</span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        Available: {formatMoney(remainingCreditHeadroomCents, sym)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Loyalty Redemption Info */}
                {selectedMethod === 'loyalty_points' && customer && (
                  <div className="p-3.5 rounded-xl bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800 text-xs space-y-2">
                    <div className="flex justify-between font-bold text-yellow-900 dark:text-yellow-200">
                      <span>{customer.name} ({customer.tier})</span>
                      <span>
                        {customer.loyaltyPoints} pts = {formatMoney(availableLoyaltyValueCents, sym)}
                      </span>
                    </div>
                    {customer.loyaltyPin && (
                      <input
                        type="password"
                        value={loyaltyPin}
                        onChange={(e) => setLoyaltyPin(e.target.value)}
                        placeholder={`Enter Customer Loyalty PIN (Demo: ${customer.loyaltyPin})`}
                        className="w-full px-3 py-2 rounded-lg border border-yellow-300 dark:border-yellow-700 bg-white dark:bg-slate-900 text-sm"
                      />
                    )}
                  </div>
                )}

                {/* Voucher Code Entry */}
                {selectedMethod === 'voucher' && (
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Store Credit E-Voucher Code
                    </label>
                    <input
                      value={voucherCode}
                      onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                      placeholder="e.g. EV-8F2K9A"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold uppercase"
                    />
                  </div>
                )}

                {/* Amount & Reference Input */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Tender Amount ({sym})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="w-full px-4 py-3 text-xl font-black tabular-nums rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                    {previewChangeCents > 0 && (
                      <div className="text-xs font-bold text-emerald-600 mt-1 tabular-nums">
                        Change Due: {formatMoney(previewChangeCents, sym)}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Reference / Auth # (Optional)
                    </label>
                    <input
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="Card last 4 / QR Ref / Bank Ref"
                      className="w-full px-3.5 py-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>

                {voucherError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300">
                    {voucherError}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void addTender(undefined, false)}
                    className="flex-1 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm cursor-pointer"
                  >
                    + Add Partial / Tender
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void addTender(undefined, true)}
                    className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-sm cursor-pointer"
                  >
                    Pay & Complete Sale
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                <div className="text-lg font-black text-emerald-900 dark:text-emerald-200">
                  Full Amount Covered!
                </div>
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                  Click Complete & Print Receipt below to finalize transaction.
                </p>
              </div>
            )}

            {/* Recorded Multi-Tender Breakdown */}
            {payments.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950 text-xs font-bold uppercase text-slate-500">
                  Added Tenders ({payments.length})
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between px-3.5 py-2 text-sm">
                      <div>
                        <span className="font-bold uppercase text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 mr-2">
                          {p.method.replace('_', ' ')}
                        </span>
                        {p.payerLabel && (
                          <span className="text-xs text-blue-600 font-semibold mr-2">{p.payerLabel}</span>
                        )}
                        {p.reference && (
                          <span className="text-xs text-slate-500 font-mono">#{p.reference}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold tabular-nums">{formatMoney(p.amountCents, sym)}</span>
                        <button
                          type="button"
                          onClick={() => setPayments((prev) => prev.filter((x) => x.id !== p.id))}
                          className="text-red-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {remainingCents === 0 && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleFinalize()}
                className="w-full py-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base shadow-lg cursor-pointer"
              >
                {submitting ? 'Finalizing Sale...' : 'Complete Sale & Print Receipt'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
