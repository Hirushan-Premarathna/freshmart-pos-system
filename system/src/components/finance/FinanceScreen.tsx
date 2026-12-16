import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  CheckCircle2,
  Coins,
  Download,
  FileText,
  Lock,
  Plus,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { exportRowsToExcel, exportTableToPdf } from '../../lib/exportUtils';
import { formatMoney, multiplyPriceByQty, toCents, todayIsoDate, uid } from '../../lib/money';
import {
  closeCashShiftTransaction,
  recordCashMovementTransaction,
} from '../../services/posEngine';
import type { CashShift, ExpenseIncome } from '../../types/pos';

const LKR_DENOMINATIONS = [5000, 2000, 1000, 500, 100, 50, 20, 10, 5, 2, 1];

export const FinanceScreen: React.FC = () => {
  const { settings, activeBranch, activeCounter, activeUser, pushToast } = usePos();
  const branchId = activeBranch?.id ?? 'br_main';
  const counterId = activeCounter?.id ?? 'cnt_main_1';
  const sym = settings?.currencySymbol ?? 'Rs.';

  const shifts =
    useLiveQuery(
      () => db.cashShifts.where('branchId').equals(branchId).reverse().sortBy('openedAt'),
      [branchId]
    ) ?? [];
  const movements =
    useLiveQuery(
      () => db.cashMovements.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];
  const expensesIncome =
    useLiveQuery(
      () => db.expensesIncome.where('branchId').equals(branchId).reverse().sortBy('date'),
      [branchId]
    ) ?? [];
  const sales =
    useLiveQuery(() => db.sales.where('branchId').equals(branchId).toArray(), [branchId]) ?? [];
  const returns =
    useLiveQuery(() => db.returns.where('branchId').equals(branchId).toArray(), [branchId]) ?? [];
  const cogsAdjustments =
    useLiveQuery(
      () => db.cogsAdjustments.where('branchId').equals(branchId).toArray(),
      [branchId]
    ) ?? [];
  const stockLedger =
    useLiveQuery(() => db.stockLedger.where('branchId').equals(branchId).toArray(), [branchId]) ?? [];
  const grns =
    useLiveQuery(() => db.grns.where('branchId').equals(branchId).toArray(), [branchId]) ?? [];
  const supplierPayments =
    useLiveQuery(
      () => db.supplierPayments.where('branchId').equals(branchId).toArray(),
      [branchId]
    ) ?? [];
  const creditPayments =
    useLiveQuery(
      () => db.customerCreditPayments.where('branchId').equals(branchId).toArray(),
      [branchId]
    ) ?? [];

  const [tab, setTab] = useState<'register' | 'expenses' | 'pnl' | 'cashflow_tax'>('register');

  // Shift Open / Cash-In / Safe Drop / Blind Close State
  const [openingFloat, setOpeningFloat] = useState('15000');
  const [moveType, setMoveType] = useState<'cash_in' | 'safe_drop'>('safe_drop');
  const [moveAmount, setMoveAmount] = useState('');
  const [moveReason, setMoveReason] = useState('Excess Cash Safe Drop');
  const [denoms, setDenoms] = useState<Record<string, number>>({});
  const [varianceNote, setVarianceNote] = useState('');
  const [lastClosedShift, setLastClosedShift] = useState<CashShift | null>(null);

  // Expense / Other Income Form
  const [eiKind, setEiKind] = useState<'expense' | 'other_income'>('expense');
  const [eiCat, setEiCat] = useState('Utilities & Electricity');
  const [eiDesc, setEiDesc] = useState('');
  const [eiAmount, setEiAmount] = useState('');
  const [eiMethod, setEiMethod] = useState<'cash' | 'bank_transfer' | 'card'>('cash');
  const [eiDate, setEiDate] = useState(todayIsoDate());

  const openShift = shifts.find((s) => s.status === 'open' && s.counterId === counterId);
  const countedCashCents = useMemo(
    () =>
      LKR_DENOMINATIONS.reduce((sum, d) => sum + d * 100 * (denoms[String(d)] || 0), 0),
    [denoms]
  );

  // Real-Time Profit & Loss Calculations (J-04, including Retroactive COGS & Shrinkage!)
  const pnl = useMemo(() => {
    const grossSalesCents = sales.reduce((s, x) => s + x.subtotalCents, 0);
    const totalDiscountsCents = sales.reduce(
      (s, x) => s + x.itemDiscountTotalCents + x.promoDiscountTotalCents + x.billDiscountCents,
      0
    );
    const totalReturnsCents = returns.reduce((s, r) => s + r.totalRefundCents, 0);
    const netSalesCents = Math.max(0, grossSalesCents - totalDiscountsCents - totalReturnsCents);
    const totalCogsWithRetroCents = sales.reduce((s, x) => s + x.totalCostCents, 0);
    const retroCogsDeltaCents = cogsAdjustments.reduce((s, c) => s + c.cogsDeltaCents, 0);
    const baseCogsCents = totalCogsWithRetroCents - retroCogsDeltaCents;
    const grossProfitCents = netSalesCents - totalCogsWithRetroCents;

    const operatingExpensesCents = expensesIncome
      .filter((e) => e.kind === 'expense')
      .reduce((s, e) => s + e.amountCents, 0);
    const otherIncomeCents = expensesIncome
      .filter((e) => e.kind === 'other_income')
      .reduce((s, e) => s + e.amountCents, 0);

    const wasteShrinkageCents = stockLedger
      .filter((l) => l.type === 'waste' || l.type === 'return_waste')
      .reduce((s, l) => s + multiplyPriceByQty(l.unitCostCents, Math.abs(l.qtyChange || 1)), 0);

    const netProfitCents =
      grossProfitCents - operatingExpensesCents - wasteShrinkageCents + otherIncomeCents;
    const grossMarginPct = netSalesCents > 0 ? (grossProfitCents / netSalesCents) * 100 : 0;
    const netMarginPct = netSalesCents > 0 ? (netProfitCents / netSalesCents) * 100 : 0;

    return {
      grossSalesCents,
      totalDiscountsCents,
      totalReturnsCents,
      netSalesCents,
      baseCogsCents,
      retroCogsDeltaCents,
      totalCogsWithRetroCents,
      grossProfitCents,
      operatingExpensesCents,
      wasteShrinkageCents,
      otherIncomeCents,
      netProfitCents,
      grossMarginPct,
      netMarginPct,
    };
  }, [sales, returns, cogsAdjustments, expensesIncome, stockLedger]);

  // Cash Flow & Tax Summary (J-05, J-06)
  const cashFlowAndTax = useMemo(() => {
    const salesCashIn = sales.reduce(
      (s, x) => s + x.payments.filter((p) => p.method === 'cash').reduce((a, p) => a + p.amountCents, 0),
      0
    );
    const salesDigitalCardIn = sales.reduce(
      (s, x) =>
        s +
        x.payments
          .filter((p) => p.method !== 'cash' && p.method !== 'store_credit')
          .reduce((a, p) => a + p.amountCents, 0),
      0
    );
    const creditCollectionsIn = creditPayments.reduce((s, p) => s + p.amountCents, 0);
    const otherIncomeIn = expensesIncome
      .filter((e) => e.kind === 'other_income')
      .reduce((s, e) => s + e.amountCents, 0);

    const totalInflows = salesCashIn + salesDigitalCardIn + creditCollectionsIn + otherIncomeIn;

    const supplierPayoutsOut = supplierPayments.reduce((s, p) => s + p.amountCents, 0);
    const expensesOut = expensesIncome
      .filter((e) => e.kind === 'expense')
      .reduce((s, e) => s + e.amountCents, 0);
    const cashRefundsOut = returns
      .filter((r) => r.refundMethod === 'cash')
      .reduce((s, r) => s + r.totalRefundCents, 0);
    const totalOutflows = supplierPayoutsOut + expensesOut + cashRefundsOut;

    const outputTaxCents = sales.reduce((s, x) => s + x.taxTotalCents, 0);
    const inputTaxCents = grns
      .filter((g) => g.status === 'approved')
      .reduce((s, g) => s + g.taxTotalCents, 0);

    return {
      salesCashIn,
      salesDigitalCardIn,
      creditCollectionsIn,
      otherIncomeIn,
      totalInflows,
      supplierPayoutsOut,
      expensesOut,
      cashRefundsOut,
      totalOutflows,
      netCashFlow: totalInflows - totalOutflows,
      outputTaxCents,
      inputTaxCents,
      netTaxPayableCents: outputTaxCents - inputTaxCents,
    };
  }, [sales, creditPayments, expensesIncome, supplierPayments, returns, grns]);

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;
    const floatCents = toCents(openingFloat);
    const newShift: CashShift = {
      id: uid('shift'),
      branchId,
      counterId,
      cashierId: activeUser.id,
      cashierName: activeUser.name,
      status: 'open',
      openingFloatCents: floatCents,
      cashSalesCents: 0,
      cardSalesCents: 0,
      digitalSalesCents: 0,
      creditSalesCents: 0,
      cashRefundsCents: 0,
      cashCreditCollectionsCents: 0,
      cashInTotalCents: 0,
      safeDropsTotalCents: 0,
      expectedCashCents: floatCents,
      voidCount: 0,
      noSaleDrawerCount: 0,
      openedAt: new Date().toISOString(),
    };
    await db.cashShifts.add(newShift);
    setLastClosedShift(null);
    pushToast({ type: 'success', message: `Shift opened with float ${formatMoney(floatCents, sym)}!` });
  };

  const handleCashMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openShift || !activeUser) return;
    const amt = toCents(moveAmount);
    if (amt <= 0) return;
    await recordCashMovementTransaction({
      shiftId: openShift.id,
      branchId,
      type: moveType,
      amountCents: amt,
      reason: moveReason.trim() || moveType,
      user: activeUser,
    });
    setMoveAmount('');
    pushToast({
      type: 'success',
      message: `${moveType === 'safe_drop' ? 'Safe Drop' : 'Cash-In'} of ${formatMoney(amt, sym)} logged!`,
    });
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openShift || !activeUser) return;
    const closed = await closeCashShiftTransaction({
      shiftId: openShift.id,
      countedCashCents,
      denominations: denoms,
      varianceNote: varianceNote.trim() || undefined,
      user: activeUser,
    });
    setLastClosedShift(closed);
    setDenoms({});
    setVarianceNote('');
    pushToast({
      type: (closed.varianceCents ?? 0) < 0 ? 'warning' : 'success',
      message: `Shift closed! Variance: ${formatMoney(closed.varianceCents ?? 0, sym)}.`,
    });
  };

  const handleAddExpenseIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;
    const amt = toCents(eiAmount);
    if (amt <= 0 || !eiDesc.trim()) return;
    const row: ExpenseIncome = {
      id: uid('ei'),
      branchId,
      kind: eiKind,
      category: eiCat,
      description: eiDesc.trim(),
      amountCents: amt,
      paymentMethod: eiMethod,
      date: eiDate,
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
    };
    await db.expensesIncome.add(row);
    setEiDesc('');
    setEiAmount('');
    pushToast({
      type: 'success',
      message: `${eiKind === 'expense' ? 'Expense' : 'Other Income'} recorded (${formatMoney(amt, sym)}).`,
    });
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Coins className="w-6 h-6 text-emerald-600" />
            Cash Register Shifts, Blind Count & Financial Accounting
          </h1>
          <p className="text-xs text-slate-500">
            Denomination blind cash count · Safe drops · Real-time P&L with retroactive COGS · Cash Flow & VAT Tax Summary.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              exportTableToPdf({
                filename: `pnl-statement-${todayIsoDate()}.pdf`,
                businessName: settings?.businessName ?? 'FreshMart POS',
                title: `Profit & Loss Statement — ${activeBranch?.name ?? ''}`,
                headers: ['Line Item', 'Amount'],
                rows: [
                  ['Gross Sales', formatMoney(pnl.grossSalesCents, sym)],
                  ['Less: Discounts & Promos', `-${formatMoney(pnl.totalDiscountsCents, sym)}`],
                  ['Less: Customer Returns', `-${formatMoney(pnl.totalReturnsCents, sym)}`],
                  ['Net Sales', formatMoney(pnl.netSalesCents, sym)],
                  ['Less: Base COGS', `-${formatMoney(pnl.baseCogsCents, sym)}`],
                  ['Retroactive GRN COGS Adjustments', formatMoney(-pnl.retroCogsDeltaCents, sym)],
                  ['Gross Profit', formatMoney(pnl.grossProfitCents, sym)],
                  ['Less: Operating Expenses', `-${formatMoney(pnl.operatingExpensesCents, sym)}`],
                  ['Less: Spoilage & Shrinkage Waste', `-${formatMoney(pnl.wasteShrinkageCents, sym)}`],
                  ['Plus: Other Income', `+${formatMoney(pnl.otherIncomeCents, sym)}`],
                  ['NET PROFIT', formatMoney(pnl.netProfitCents, sym)],
                ],
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            <FileText className="w-4 h-4" /> Export P&L PDF
          </button>
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                `pnl-accounting-${todayIsoDate()}.xlsx`,
                'ProfitLoss',
                ['Metric', 'Amount'],
                [
                  ['Net Sales', (pnl.netSalesCents / 100).toFixed(2)],
                  ['Total COGS (Incl. Retroactive)', (pnl.totalCogsWithRetroCents / 100).toFixed(2)],
                  ['Gross Profit', (pnl.grossProfitCents / 100).toFixed(2)],
                  ['Operating Expenses', (pnl.operatingExpensesCents / 100).toFixed(2)],
                  ['Waste / Shrinkage', (pnl.wasteShrinkageCents / 100).toFixed(2)],
                  ['Other Income', (pnl.otherIncomeCents / 100).toFixed(2)],
                  ['Net Profit', (pnl.netProfitCents / 100).toFixed(2)],
                ]
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-600" /> Excel
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'register' as const, label: 'Cash Register & Blind Count (J-01/02)' },
          { id: 'expenses' as const, label: `Expenses & Other Income (${expensesIncome.length})` },
          { id: 'pnl' as const, label: 'Profit & Loss Statement (J-04)' },
          { id: 'cashflow_tax' as const, label: 'Cash Flow & VAT Tax Summary (J-05/06)' },
        ].map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            onClick={() => setTab(tItem.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              tab === tItem.id
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {tItem.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Cash Register Shift & Blind Denomination Count */}
      {tab === 'register' && (
        <div className="space-y-5">
          {lastClosedShift && (
            <div className="p-5 rounded-2xl bg-slate-900 text-white grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
              <div>
                <div className="text-xs text-slate-400">Expected Cash in Drawer</div>
                <div className="text-2xl font-black">{formatMoney(lastClosedShift.expectedCashCents, sym)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Blind Counted Cash</div>
                <div className="text-2xl font-black text-blue-400">
                  {formatMoney(lastClosedShift.countedCashCents ?? 0, sym)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Over / Short Variance</div>
                <div
                  className={`text-2xl font-black ${
                    (lastClosedShift.varianceCents ?? 0) === 0
                      ? 'text-emerald-400'
                      : (lastClosedShift.varianceCents ?? 0) < 0
                      ? 'text-rose-400'
                      : 'text-amber-400'
                  }`}
                >
                  {(lastClosedShift.varianceCents ?? 0) >= 0 ? '+' : ''}
                  {formatMoney(lastClosedShift.varianceCents ?? 0, sym)}
                </div>
              </div>
            </div>
          )}

          {!openShift ? (
            <form
              onSubmit={handleOpenShift}
              className="max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
            >
              <h3 className="font-black text-base">Open Register Shift ({activeCounter?.name})</h3>
              <p className="text-xs text-slate-500">
                Count starting float cash in drawer before beginning counter billing.
              </p>
              <div>
                <label className="text-xs font-bold block mb-1">Opening Cash Float ({sym})</label>
                <input
                  type="number"
                  required
                  value={openingFloat}
                  onChange={(e) => setOpeningFloat(e.target.value)}
                  className="w-full px-3.5 py-3 text-lg font-black rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer"
              >
                Open Cash Shift
              </button>
            </form>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Open Shift Controls & Safe Drops */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-300 dark:border-emerald-800 p-5 space-y-3 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-sm text-emerald-700 dark:text-emerald-400">
                      ● Active Shift Open ({activeCounter?.name})
                    </span>
                    <span className="text-slate-400">
                      Opened {new Date(openShift.openedAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex justify-between">
                      <span>Opening Float:</span>
                      <span className="font-bold">{formatMoney(openShift.openingFloatCents, sym)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Card / Digital / Credit Sales:</span>
                      <span className="font-bold">
                        {formatMoney(
                          openShift.cardSalesCents + openShift.digitalSalesCents + openShift.creditSalesCents,
                          sym
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Cash-In / Safe Drops:</span>
                      <span className="font-bold">
                        +{formatMoney(openShift.cashInTotalCents, sym)} / -{formatMoney(openShift.safeDropsTotalCents, sym)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 font-black text-sm">
                      <span>Expected Cash in Drawer:</span>
                      {settings?.blindCashCount ? (
                        <span className="inline-flex items-center gap-1 text-amber-600 text-xs">
                          <Lock className="w-3.5 h-3.5" /> Hidden (Blind Count ON)
                        </span>
                      ) : (
                        <span className="text-emerald-600">{formatMoney(openShift.expectedCashCents, sym)}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Safe Drop / Cash-In Form */}
                <form
                  onSubmit={handleCashMovement}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs"
                >
                  <h4 className="font-black text-sm">Log Cash-In or Safe Drop</h4>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMoveType('safe_drop');
                        setMoveReason('Excess Cash Safe Drop');
                      }}
                      className={`flex-1 py-2 rounded-xl font-bold border cursor-pointer ${
                        moveType === 'safe_drop' ? 'bg-amber-600 text-white border-amber-600' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      Safe Drop (Cash Out)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoveType('cash_in');
                        setMoveReason('Added Small Change Float');
                      }}
                      className={`flex-1 py-2 rounded-xl font-bold border cursor-pointer ${
                        moveType === 'cash_in' ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      Cash-In (Add Float)
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder={`Amount (${sym})`}
                    value={moveAmount}
                    onChange={(e) => setMoveAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                  />
                  <input
                    required
                    placeholder="Reason / Slip Note"
                    value={moveReason}
                    onChange={(e) => setMoveReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white font-bold cursor-pointer"
                  >
                    Record Cash Movement
                  </button>
                </form>
              </div>

              {/* Right: Blind Denomination Calculator & Close Shift (J-02) */}
              <form
                onSubmit={handleCloseShift}
                className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-base flex items-center gap-2">
                    <Calculator className="w-5 h-5 text-emerald-600" />
                    Close Shift · LKR Note & Coin Denomination Counter
                  </h3>
                  <span className="text-xl font-black text-emerald-600 tabular-nums">
                    {formatMoney(countedCashCents, sym)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs tabular-nums">
                  {LKR_DENOMINATIONS.map((note) => (
                    <div
                      key={note}
                      className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    >
                      <span className="font-extrabold">Rs. {note} ×</span>
                      <input
                        type="number"
                        min="0"
                        value={denoms[String(note)] ?? ''}
                        onChange={(e) =>
                          setDenoms((prev) => ({
                            ...prev,
                            [String(note)]: Math.max(0, parseInt(e.target.value, 10) || 0),
                          }))
                        }
                        placeholder="0"
                        className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-center"
                      />
                    </div>
                  ))}
                </div>

                <input
                  value={varianceNote}
                  onChange={(e) => setVarianceNote(e.target.value)}
                  placeholder="Optional Closing / Variance Explanation Note"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />

                <button
                  type="submit"
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Submit Blind Count & Reveal Variance
                </button>
              </form>
            </div>
          )}

          {/* Shift History */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
            <h4 className="font-extrabold text-sm mb-3">Shift & Cash Movement History ({shifts.length} Shifts · {movements.length} Moves)</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-slate-50 dark:bg-slate-950 uppercase text-slate-500 font-bold">
                  <tr>
                    <th className="p-2.5">Cashier</th>
                    <th className="p-2.5">Opened / Closed</th>
                    <th className="p-2.5 text-right">Float</th>
                    <th className="p-2.5 text-right">Expected Cash</th>
                    <th className="p-2.5 text-right">Counted</th>
                    <th className="p-2.5 text-right">Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {shifts.map((s) => (
                    <tr key={s.id}>
                      <td className="p-2.5 font-bold">
                        {s.cashierName}{' '}
                        <span className={`ml-1 text-[10px] px-1.5 py-0.5 rounded ${s.status === 'open' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                          {s.status}
                        </span>
                      </td>
                      <td className="p-2.5 text-slate-500">
                        {new Date(s.openedAt).toLocaleString()}
                        {s.closedAt ? ` → ${new Date(s.closedAt).toLocaleTimeString()}` : ''}
                      </td>
                      <td className="p-2.5 text-right">{formatMoney(s.openingFloatCents, sym)}</td>
                      <td className="p-2.5 text-right">
                        {s.status === 'open' && settings?.blindCashCount
                          ? 'Hidden'
                          : formatMoney(s.expectedCashCents, sym)}
                      </td>
                      <td className="p-2.5 text-right">
                        {s.countedCashCents !== undefined ? formatMoney(s.countedCashCents, sym) : '—'}
                      </td>
                      <td
                        className={`p-2.5 text-right font-black ${
                          (s.varianceCents ?? 0) < 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {s.varianceCents !== undefined ? formatMoney(s.varianceCents, sym) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Expenses & Other Income (J-03) */}
      {tab === 'expenses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleAddExpenseIncome}
            className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs h-fit"
          >
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-emerald-600" /> Log Operating Expense or Other Income
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setEiKind('expense');
                  setEiCat('Utilities & Electricity');
                }}
                className={`flex-1 py-2 rounded-xl font-bold border cursor-pointer ${
                  eiKind === 'expense' ? 'bg-rose-600 text-white border-rose-600' : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                Operating Expense
              </button>
              <button
                type="button"
                onClick={() => {
                  setEiKind('other_income');
                  setEiCat('Shelf Display Fee / Scrap');
                }}
                className={`flex-1 py-2 rounded-xl font-bold border cursor-pointer ${
                  eiKind === 'other_income' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                Other Income
              </button>
            </div>
            <select
              value={eiCat}
              onChange={(e) => setEiCat(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
            >
              {eiKind === 'expense' ? (
                <>
                  <option>Utilities & Electricity</option>
                  <option>Shop Rent</option>
                  <option>Staff Meals & Transport</option>
                  <option>Packaging & Supplies</option>
                  <option>Maintenance & Repairs</option>
                </>
              ) : (
                <>
                  <option>Shelf Display Fee / Scrap</option>
                  <option>Empty Carton / Recycling Sales</option>
                  <option>Delivery Fee Surcharge</option>
                </>
              )}
            </select>
            <input
              required
              placeholder="Description *"
              value={eiDesc}
              onChange={(e) => setEiDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.01"
                required
                placeholder={`Amount (${sym})`}
                value={eiAmount}
                onChange={(e) => setEiAmount(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              />
              <input
                type="date"
                value={eiDate}
                onChange={(e) => setEiDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <select
              value={eiMethod}
              onChange={(e) => setEiMethod(e.target.value as 'cash' | 'bank_transfer' | 'card')}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
            >
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card</option>
            </select>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 text-white font-extrabold cursor-pointer flex items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" /> Save Entry
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
            <h3 className="font-black text-sm">Logged Expenses & Other Income</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {expensesIncome.map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold flex items-center gap-1.5">
                      {item.kind === 'expense' ? (
                        <ArrowUpCircle className="w-4 h-4 text-rose-500" />
                      ) : (
                        <ArrowDownCircle className="w-4 h-4 text-emerald-500" />
                      )}
                      {item.category}
                    </div>
                    <div className="text-slate-500">
                      {item.description} · {item.date} · {item.paymentMethod}
                    </div>
                  </div>
                  <div
                    className={`font-black text-sm tabular-nums ${
                      item.kind === 'expense' ? 'text-rose-600' : 'text-emerald-600'
                    }`}
                  >
                    {item.kind === 'expense' ? '-' : '+'}
                    {formatMoney(item.amountCents, sym)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Real-Time Profit & Loss Statement (J-04) */}
      {tab === 'pnl' && (
        <div className="max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 tabular-nums">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-black text-lg flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-600" />
                Plain-English Profit & Loss (P&L) Statement
              </h3>
              <p className="text-xs text-slate-500">
                Includes live Retroactive GRN COGS Adjustments & Grocery Shrinkage / Spoilage impact.
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Net Margin</div>
              <div className="text-xl font-black text-emerald-600">{pnl.netMarginPct.toFixed(1)}%</div>
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span>Gross Sales Revenue</span>
              <span className="font-bold">{formatMoney(pnl.grossSalesCents, sym)}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Less: Discounts & Automated Promos</span>
              <span>-{formatMoney(pnl.totalDiscountsCents, sym)}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Less: Customer Returns & Refunds</span>
              <span>-{formatMoney(pnl.totalReturnsCents, sym)}</span>
            </div>
            <div className="flex justify-between font-extrabold py-2 border-y border-slate-200 dark:border-slate-800">
              <span>Net Sales Revenue</span>
              <span>{formatMoney(pnl.netSalesCents, sym)}</span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>Less: Cost of Goods Sold (Base COGS)</span>
              <span>-{formatMoney(pnl.baseCogsCents, sym)}</span>
            </div>
            <div className="flex justify-between text-amber-700 dark:text-amber-400 font-semibold">
              <span>Retroactive GRN COGS Adjustments (Module I-08)</span>
              <span>
                {pnl.retroCogsDeltaCents >= 0 ? '-' : '+'}
                {formatMoney(Math.abs(pnl.retroCogsDeltaCents), sym)}
              </span>
            </div>
            <div className="flex justify-between font-black text-base py-2.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300">
              <span>Gross Profit ({pnl.grossMarginPct.toFixed(1)}% Margin)</span>
              <span>{formatMoney(pnl.grossProfitCents, sym)}</span>
            </div>
            <div className="flex justify-between text-rose-600">
              <span>Less: Store Operating Expenses</span>
              <span>-{formatMoney(pnl.operatingExpensesCents, sym)}</span>
            </div>
            <div className="flex justify-between text-rose-600">
              <span>Less: Damaged / Expired / Spoiled Shrinkage</span>
              <span>-{formatMoney(pnl.wasteShrinkageCents, sym)}</span>
            </div>
            <div className="flex justify-between text-emerald-600">
              <span>Plus: Other Miscellaneous Income</span>
              <span>+{formatMoney(pnl.otherIncomeCents, sym)}</span>
            </div>
            <div className="flex justify-between font-black text-2xl pt-3 border-t-2 border-slate-900 dark:border-slate-600">
              <span>NET PROFIT</span>
              <span className={pnl.netProfitCents >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                {formatMoney(pnl.netProfitCents, sym)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Cash Flow & VAT Tax Summary (J-05, J-06) */}
      {tab === 'cashflow_tax' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 tabular-nums">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-sm">
            <h3 className="font-black text-base">Liquid Cash Flow Summary (J-05)</h3>
            <div className="space-y-1.5 text-xs">
              <div className="font-bold uppercase text-emerald-600">Cash & Bank Inflows</div>
              <div className="flex justify-between">
                <span>Cash Sales Collected</span>
                <span className="font-bold">{formatMoney(cashFlowAndTax.salesCashIn, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span>Card / LankaQR / Koko / Mintpay Settlements</span>
                <span className="font-bold">{formatMoney(cashFlowAndTax.salesDigitalCardIn, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span>Customer Store Credit Collections</span>
                <span className="font-bold">{formatMoney(cashFlowAndTax.creditCollectionsIn, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span>Other Income</span>
                <span className="font-bold">{formatMoney(cashFlowAndTax.otherIncomeIn, sym)}</span>
              </div>
              <div className="flex justify-between font-black text-emerald-700 pt-1 border-t border-slate-200 dark:border-slate-800">
                <span>Total Inflows</span>
                <span>+{formatMoney(cashFlowAndTax.totalInflows, sym)}</span>
              </div>

              <div className="font-bold uppercase text-rose-600 pt-3">Cash & Bank Outflows</div>
              <div className="flex justify-between">
                <span>Supplier Payments Paid</span>
                <span className="font-bold">{formatMoney(cashFlowAndTax.supplierPayoutsOut, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span>Operating Expenses Paid</span>
                <span className="font-bold">{formatMoney(cashFlowAndTax.expensesOut, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span>Cash Refunds Issued</span>
                <span className="font-bold">{formatMoney(cashFlowAndTax.cashRefundsOut, sym)}</span>
              </div>
              <div className="flex justify-between font-black text-rose-700 pt-1 border-t border-slate-200 dark:border-slate-800">
                <span>Total Outflows</span>
                <span>-{formatMoney(cashFlowAndTax.totalOutflows, sym)}</span>
              </div>

              <div className="flex justify-between font-black text-lg pt-3 border-t-2 border-slate-900 dark:border-slate-700">
                <span>Net Cash Flow</span>
                <span className={cashFlowAndTax.netCashFlow >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                  {formatMoney(cashFlowAndTax.netCashFlow, sym)}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-sm">
            <h3 className="font-black text-base">VAT / Tax Compliance Summary (J-06)</h3>
            <p className="text-xs text-slate-500">
              Tax ID: <strong>{settings?.taxRegistrationId}</strong> · Automated Output Tax vs. Input Tax from Approved GRNs.
            </p>
            <div className="space-y-2 text-xs pt-2">
              <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 flex justify-between items-center">
                <span className="font-bold">Output VAT Collected on Sales</span>
                <span className="text-base font-black text-blue-700 dark:text-blue-300">
                  {formatMoney(cashFlowAndTax.outputTaxCents, sym)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 flex justify-between items-center">
                <span className="font-bold">Input VAT Paid on Approved GRNs</span>
                <span className="text-base font-black text-emerald-700 dark:text-emerald-300">
                  -{formatMoney(cashFlowAndTax.inputTaxCents, sym)}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-slate-900 text-white flex justify-between items-center">
                <span className="font-bold uppercase">Net Tax Payable / (Input Credit)</span>
                <span className="text-xl font-black">
                  {formatMoney(cashFlowAndTax.netTaxPayableCents, sym)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
