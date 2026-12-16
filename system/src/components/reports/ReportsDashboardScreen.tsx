import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Download,
  FileText,
  Flame,
  MessageCircle,
  Printer,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { exportRowsToCsv, exportRowsToExcel, exportTableToPdf } from '../../lib/exportUtils';
import { daysUntil, formatMoney, todayIsoDate } from '../../lib/money';
import { isBatchExpired, isBatchNearExpiry, summarizeProductStock } from '../../services/posEngine';

const PIE_COLORS = ['#059669', '#2563eb', '#7c3aed', '#ec4899', '#f59e0b', '#06b6d4', '#64748b'];

export const ReportsDashboardScreen: React.FC<{ mode: 'dashboard' | 'reports' }> = ({ mode }) => {
  const { settings, branches, activeBranch, setActiveSection, pushToast } = usePos();
  const branchId = activeBranch?.id ?? 'br_main';
  const sym = settings?.currencySymbol ?? 'Rs.';

  const sales = useLiveQuery(() => db.sales.toArray(), []) ?? [];
  const products = useLiveQuery(() => db.products.filter((p) => !p.archived).toArray(), []) ?? [];
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? [];
  const expensesIncome = useLiveQuery(() => db.expensesIncome.toArray(), []) ?? [];
  const grns = useLiveQuery(() => db.grns.where('status').equals('approved').toArray(), []) ?? [];

  const [rangePreset, setRangePreset] = useState<'today' | 'week' | 'month' | 'all'>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [branchFilter, setBranchFilter] = useState<string>(branchId);
  const [reportTab, setReportTab] = useState<'xz' | 'breakdown' | 'movers' | 'heatmap'>('xz');
  const [groupBy, setGroupBy] = useState<'product' | 'category' | 'cashier' | 'branch' | 'payment'>('product');

  const filteredSales = useMemo(() => {
    const now = new Date();
    const todayStr = todayIsoDate();
    return sales.filter((s) => {
      if (branchFilter !== 'all' && s.branchId !== branchFilter) return false;
      const d = new Date(s.createdAt);
      const isoDay = s.createdAt.slice(0, 10);
      if (customFrom && isoDay < customFrom) return false;
      if (customTo && isoDay > customTo) return false;
      if (!customFrom && !customTo) {
        if (rangePreset === 'today') return isoDay === todayStr;
        if (rangePreset === 'week') return now.getTime() - d.getTime() <= 7 * 86400 * 1000;
        if (rangePreset === 'month') return now.getTime() - d.getTime() <= 30 * 86400 * 1000;
      }
      return true;
    });
  }, [sales, branchFilter, rangePreset, customFrom, customTo]);

  // Core KPIs (L-01)
  const kpis = useMemo(() => {
    const totalSalesCents = filteredSales.reduce((s, x) => s + x.grandTotalCents, 0);
    const totalCostCents = filteredSales.reduce((s, x) => s + x.totalCostCents, 0);
    const totalTaxCents = filteredSales.reduce((s, x) => s + x.taxTotalCents, 0);
    const totalDiscountsCents = filteredSales.reduce(
      (s, x) => s + x.itemDiscountTotalCents + x.promoDiscountTotalCents + x.billDiscountCents,
      0
    );
    const txnCount = filteredSales.length;
    const avgBasketCents = txnCount > 0 ? Math.round(totalSalesCents / txnCount) : 0;
    const grossProfitCents = totalSalesCents - totalCostCents;
    const expensesCents = expensesIncome
      .filter((e) => e.kind === 'expense' && (branchFilter === 'all' || e.branchId === branchFilter))
      .reduce((s, e) => s + e.amountCents, 0);
    const netProfitCents = grossProfitCents - expensesCents;
    return {
      totalSalesCents,
      totalCostCents,
      totalTaxCents,
      totalDiscountsCents,
      txnCount,
      avgBasketCents,
      grossProfitCents,
      expensesCents,
      netProfitCents,
    };
  }, [filteredSales, expensesIncome, branchFilter]);

  // Actionable Grocery Alerts
  const alertCounts = useMemo(() => {
    let low = 0;
    let negative = 0;
    for (const p of products) {
      const st = summarizeProductStock(batches, p.id, branchId).totalStock;
      if (st < 0) negative++;
      else if (st <= p.reorderLevel) low++;
    }
    const expiryCount = batches.filter(
      (b) => b.branchId === branchId && b.qtyOnHand > 0 && (isBatchExpired(b) || isBatchNearExpiry(b, 14))
    ).length;
    const duePayables = grns.filter((g) => {
      if (g.paymentStatus === 'paid') return false;
      const d = daysUntil(g.dueDate);
      return d !== null && d <= 5;
    }).length;
    return { low, negative, expiryCount, duePayables };
  }, [products, batches, branchId, grns]);

  // Daily Sales Trend Chart Data
  const dailyChartData = useMemo(() => {
    const map = new Map<string, { day: string; sales: number; profit: number }>();
    for (const s of filteredSales) {
      const day = s.createdAt.slice(5, 10);
      const cur = map.get(day) ?? { day, sales: 0, profit: 0 };
      cur.sales += Math.round(s.grandTotalCents / 100);
      cur.profit += Math.round((s.grandTotalCents - s.totalCostCents) / 100);
      map.set(day, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.day.localeCompare(b.day));
  }, [filteredSales]);

  // Payment Split Donut Data
  const paymentDonutData = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of filteredSales) {
      for (const p of s.payments) {
        const label = p.method.replace('_', ' ').toUpperCase();
        map.set(label, (map.get(label) ?? 0) + Math.round(p.amountCents / 100));
      }
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredSales]);

  // Multi-Dimensional Breakdown (L-04)
  const breakdownRows = useMemo(() => {
    const map = new Map<string, { label: string; qty: number; revenueCents: number; profitCents: number }>();
    const add = (key: string, label: string, qty: number, rev: number, prof: number) => {
      const cur = map.get(key) ?? { label, qty: 0, revenueCents: 0, profitCents: 0 };
      cur.qty = Math.round((cur.qty + qty) * 100) / 100;
      cur.revenueCents += rev;
      cur.profitCents += prof;
      map.set(key, cur);
    };

    for (const s of filteredSales) {
      if (groupBy === 'cashier') {
        add(s.cashierId, s.cashierName, 1, s.grandTotalCents, s.grandTotalCents - s.totalCostCents);
      } else if (groupBy === 'branch') {
        const bName = branches.find((b) => b.id === s.branchId)?.name ?? s.branchId;
        add(s.branchId, bName, 1, s.grandTotalCents, s.grandTotalCents - s.totalCostCents);
      } else if (groupBy === 'payment') {
        for (const p of s.payments) {
          add(p.method, p.method.replace('_', ' ').toUpperCase(), 1, p.amountCents, 0);
        }
      } else {
        for (const it of s.items) {
          const itemCost = Math.round((it.settledUnitCostCents * Math.round(it.qty * 1000)) / 1000);
          const prof = it.lineTotalCents - itemCost;
          if (groupBy === 'product') {
            add(it.productId, it.name, it.qty, it.lineTotalCents, prof);
          } else {
            const prod = products.find((p) => p.id === it.productId);
            const cat = categories.find((c) => c.id === prod?.categoryId);
            add(cat?.id ?? 'other', cat?.name ?? 'Other', it.qty, it.lineTotalCents, prof);
          }
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenueCents - a.revenueCents);
  }, [filteredSales, groupBy, branches, products, categories]);

  // Best-Selling vs Dead / Slow-Moving Stock (L-05)
  const movers = useMemo(() => {
    const soldMap = new Map<string, { qty: number; revCents: number; profitCents: number }>();
    for (const s of filteredSales) {
      for (const it of s.items) {
        const cur = soldMap.get(it.productId) ?? { qty: 0, revCents: 0, profitCents: 0 };
        cur.qty += it.qty;
        cur.revCents += it.lineTotalCents;
        const cost = Math.round((it.settledUnitCostCents * Math.round(it.qty * 1000)) / 1000);
        cur.profitCents += it.lineTotalCents - cost;
        soldMap.set(it.productId, cur);
      }
    }
    const all = products.map((p) => ({
      product: p,
      soldQty: Math.round((soldMap.get(p.id)?.qty ?? 0) * 100) / 100,
      revCents: soldMap.get(p.id)?.revCents ?? 0,
      profitCents: soldMap.get(p.id)?.profitCents ?? 0,
      stock: summarizeProductStock(batches, p.id, branchId).totalStock,
    }));
    return {
      topMovers: [...all].filter((x) => x.revCents > 0).sort((a, b) => b.revCents - a.revCents).slice(0, 8),
      deadStock: [...all].filter((x) => x.soldQty === 0 && x.stock > 0),
    };
  }, [filteredSales, products, batches, branchId]);

  // Hourly Peak Traffic Heatmap (L-03)
  const hourlyTraffic = useMemo(() => {
    const hours = Array.from({ length: 15 }, (_, idx) => ({
      hour: idx + 7, // 7 AM to 9 PM
      label: `${idx + 7}:00`,
      count: 0,
      salesCents: 0,
    }));
    for (const s of filteredSales) {
      const h = new Date(s.createdAt).getHours();
      const bucket = hours.find((x) => x.hour === h);
      if (bucket) {
        bucket.count += 1;
        bucket.salesCents += s.grandTotalCents;
      }
    }
    return hours;
  }, [filteredSales]);

  const sendAutomatedDailySummaryWhatsApp = () => {
    const msg = [
      `*${settings?.businessName} — Daily Executive Z-Summary (${todayIsoDate()})*`,
      `Total Sales: *${formatMoney(kpis.totalSalesCents, sym)}* (${kpis.txnCount} bills)`,
      `Gross Profit: ${formatMoney(kpis.grossProfitCents, sym)}`,
      `Net Profit: *${formatMoney(kpis.netProfitCents, sym)}*`,
      `Alerts: Negative Stock (${alertCounts.negative}) · Low Stock (${alertCounts.low}) · Expiry (${alertCounts.expiryCount})`,
    ].join('\n');
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    pushToast({ type: 'success', message: 'Daily Closing Summary formatted for Owner WhatsApp!' });
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      {/* Header & Date Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-emerald-600" />
            {mode === 'dashboard'
              ? 'Executive Store Owner Dashboard'
              : 'Analytics, X/Z-Reports & Multi-Dimensional Exports'}
          </h1>
          <p className="text-xs text-slate-500">
            Real-time store sales, margins, peak traffic heatmap, and 1-click PDF / Excel / CSV reporting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden font-bold">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'week', label: '7 Days' },
                { id: 'month', label: '30 Days' },
                { id: 'all', label: 'All Time' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setRangePreset(p.id);
                  setCustomFrom('');
                  setCustomTo('');
                }}
                className={`px-3 py-2 cursor-pointer ${
                  rangePreset === p.id && !customFrom ? 'bg-emerald-600 text-white' : ''
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <input
            type="date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
          <input
            type="date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={sendAutomatedDailySummaryWhatsApp}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-green-600 text-white font-bold cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5" /> Daily Owner Summary
          </button>
        </div>
      </div>

      {/* KPI Strip (L-01) */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 tabular-nums">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-slate-500">Total Sales</div>
          <div className="text-xl font-black text-emerald-600 mt-1">{formatMoney(kpis.totalSalesCents, sym, 0)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
            <ShoppingBag className="w-3.5 h-3.5 text-blue-600" /> Transactions
          </div>
          <div className="text-xl font-black mt-1">{kpis.txnCount}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-slate-500">Avg Basket</div>
          <div className="text-xl font-black mt-1">{formatMoney(kpis.avgBasketCents, sym, 0)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-indigo-600" /> Customers
          </div>
          <div className="text-xl font-black mt-1">{customers.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-slate-500">Gross Profit</div>
          <div className="text-xl font-black text-blue-600 mt-1">{formatMoney(kpis.grossProfitCents, sym, 0)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" /> Net Profit
          </div>
          <div className={`text-xl font-black mt-1 ${kpis.netProfitCents >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
            {formatMoney(kpis.netProfitCents, sym, 0)}
          </div>
        </div>
      </div>

      {/* Actionable Grocery Alert Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <button
          type="button"
          onClick={() => setActiveSection('inventory')}
          className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-left hover:shadow-sm cursor-pointer"
        >
          <div className="font-bold text-red-700 dark:text-red-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Negative Stock Watchlist
          </div>
          <div className="text-2xl font-black text-red-600 mt-1">{alertCounts.negative} items</div>
          <div className="text-[11px] text-red-600/80">Tap to review & clear via GRN →</div>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('inventory')}
          className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-left hover:shadow-sm cursor-pointer"
        >
          <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <Clock className="w-4 h-4" /> Expired / Near-Expiry Batches
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1">{alertCounts.expiryCount} batches</div>
          <div className="text-[11px] text-amber-700/80">Apply clearance markdowns →</div>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('purchasing')}
          className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-left hover:shadow-sm cursor-pointer"
        >
          <div className="font-bold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
            <Flame className="w-4 h-4" /> Low-Stock Reorder Items
          </div>
          <div className="text-2xl font-black text-blue-700 mt-1">{alertCounts.low} items</div>
          <div className="text-[11px] text-blue-700/80">Open Smart Reorder Assistant →</div>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('payables')}
          className="p-3.5 rounded-2xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 text-left hover:shadow-sm cursor-pointer"
        >
          <div className="font-bold text-violet-800 dark:text-violet-300">Supplier Bills Due Soon</div>
          <div className="text-2xl font-black text-violet-700 mt-1">{alertCounts.duePayables} invoices</div>
          <div className="text-[11px] text-violet-700/80">Review Payables & Aging →</div>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
          <h3 className="font-extrabold text-sm mb-3">Sales & Gross Profit Trend ({sym})</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="sales" name="Sales" stroke="#059669" fill="#10b981" fillOpacity={0.22} strokeWidth={2.5} />
                <Area type="monotone" dataKey="profit" name="Gross Profit" stroke="#2563eb" fill="#3b82f6" fillOpacity={0.18} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col">
          <h3 className="font-extrabold text-sm mb-2">Payment Method Split</h3>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={paymentDonutData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={44}
                  outerRadius={76}
                  paddingAngle={2}
                  isAnimationActive={false}
                >
                  {paymentDonutData.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
            {paymentDonutData.map((entry, idx) => (
              <div key={entry.name} className="inline-flex items-center gap-1.5 font-semibold">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block"
                  style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                />
                <span>{entry.name}:</span>
                <span className="font-black tabular-nums">{formatMoney(entry.value * 100, sym, 0)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Detailed Reports Suite (L-02 through L-06) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'xz' as const, label: 'X-Report / Z-Report (L-02)' },
              { id: 'breakdown' as const, label: 'Multi-Dimensional Breakdown (L-04)' },
              { id: 'movers' as const, label: 'Best-Selling & Dead Stock (L-05)' },
              { id: 'heatmap' as const, label: 'Hourly Peak Traffic Heatmap (L-03)' },
            ].map((rt) => (
              <button
                key={rt.id}
                type="button"
                onClick={() => setReportTab(rt.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  reportTab === rt.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {rt.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5 text-xs">
            <button
              type="button"
              onClick={() =>
                exportTableToPdf({
                  filename: `freshmart-report-${todayIsoDate()}.pdf`,
                  businessName: settings?.businessName ?? 'FreshMart',
                  title: `Sales Analytics Report (${groupBy.toUpperCase()})`,
                  headers: ['Dimension', 'Qty / Count', 'Revenue', 'Est. Profit'],
                  rows: breakdownRows.map((r) => [
                    r.label,
                    r.qty,
                    formatMoney(r.revenueCents, sym),
                    formatMoney(r.profitCents, sym),
                  ]),
                })
              }
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  `freshmart-report-${todayIsoDate()}.xlsx`,
                  'SalesBreakdown',
                  ['Dimension', 'Qty / Count', 'Revenue', 'Profit'],
                  breakdownRows.map((r) => [
                    r.label,
                    r.qty,
                    (r.revenueCents / 100).toFixed(2),
                    (r.profitCents / 100).toFixed(2),
                  ])
                )
              }
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  `freshmart-report-${todayIsoDate()}.csv`,
                  ['Dimension', 'Qty / Count', 'Revenue', 'Profit'],
                  breakdownRows.map((r) => [
                    r.label,
                    r.qty,
                    (r.revenueCents / 100).toFixed(2),
                    (r.profitCents / 100).toFixed(2),
                  ])
                )
              }
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
            >
              CSV
            </button>
          </div>
        </div>

        {/* X / Z Report */}
        {reportTab === 'xz' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs tabular-nums">
            <div className="print-area p-4 rounded-xl border border-slate-200 dark:border-slate-800 font-mono space-y-2">
              <div className="flex justify-between items-center border-b border-dashed border-slate-400 pb-2">
                <div>
                  <div className="font-black text-sm">{settings?.businessName}</div>
                  <div>OFFICIAL X / Z DAILY SUMMARY REPORT</div>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-sans font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Z-Report
                </button>
              </div>
              <div className="flex justify-between"><span>Bills Processed:</span><span className="font-bold">{kpis.txnCount}</span></div>
              <div className="flex justify-between"><span>Gross Sales Total:</span><span className="font-bold">{formatMoney(kpis.totalSalesCents + kpis.totalDiscountsCents, sym)}</span></div>
              <div className="flex justify-between"><span>Discounts & Promos:</span><span>-{formatMoney(kpis.totalDiscountsCents, sym)}</span></div>
              <div className="flex justify-between"><span>Output Tax (VAT):</span><span>{formatMoney(kpis.totalTaxCents, sym)}</span></div>
              <div className="flex justify-between font-black text-sm pt-2 border-t border-dashed border-slate-400">
                <span>NET COLLECTED SALES:</span>
                <span>{formatMoney(kpis.totalSalesCents, sym)}</span>
              </div>
            </div>
            <div className="space-y-2">
              <div className="font-bold uppercase text-slate-500">Tender Breakdown</div>
              {paymentDonutData.map((p) => (
                <div key={p.name} className="flex justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950">
                  <span className="font-bold">{p.name}</span>
                  <span className="font-black">{formatMoney(p.value * 100, sym)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Multi-Dimensional Breakdown */}
        {reportTab === 'breakdown' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  { id: 'product', label: 'By Product' },
                  { id: 'category', label: 'By Category' },
                  { id: 'cashier', label: 'By Cashier' },
                  { id: 'branch', label: 'By Branch' },
                  { id: 'payment', label: 'By Payment Method' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroupBy(g.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                    groupBy === g.id ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-slate-50 dark:bg-slate-950 uppercase text-slate-500 font-bold">
                  <tr>
                    <th className="p-2.5">{groupBy}</th>
                    <th className="p-2.5 text-right">Units / Txns</th>
                    <th className="p-2.5 text-right">Revenue</th>
                    <th className="p-2.5 text-right">Gross Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {breakdownRows.map((r) => (
                    <tr key={r.label}>
                      <td className="p-2.5 font-bold">{r.label}</td>
                      <td className="p-2.5 text-right">{r.qty}</td>
                      <td className="p-2.5 text-right font-black">{formatMoney(r.revenueCents, sym)}</td>
                      <td className="p-2.5 text-right font-bold text-emerald-600">
                        {r.profitCents ? formatMoney(r.profitCents, sym) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Best-Selling & Dead Stock */}
        {reportTab === 'movers' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs tabular-nums">
            <div>
              <h4 className="font-black text-emerald-700 dark:text-emerald-400 mb-2">
                🏆 Top Best-Selling Movers
              </h4>
              <div className="space-y-1.5">
                {movers.topMovers.map((m, idx) => (
                  <div key={m.product.id} className="p-2.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/30 flex justify-between">
                    <span className="font-bold">
                      {idx + 1}. {m.product.emoji} {m.product.name} ({m.soldQty} {m.product.unit})
                    </span>
                    <span className="font-black text-emerald-700">{formatMoney(m.revCents, sym)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="font-black text-amber-700 dark:text-amber-400 mb-2">
                🐢 Slow-Moving / Zero-Sales Stock ({movers.deadStock.length})
              </h4>
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {movers.deadStock.map((m) => (
                  <div key={m.product.id} className="p-2.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/30 flex justify-between">
                    <span className="font-bold">
                      {m.product.emoji} {m.product.name}
                    </span>
                    <span className="font-semibold text-amber-800">
                      {m.stock} {m.product.unit} sitting on shelf
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Hourly Peak Traffic Heatmap (L-03) */}
        {reportTab === 'heatmap' && (
          <div className="space-y-2">
            <div className="text-xs text-slate-500">
              Schedule extra checkout cashiers during dark emerald peak rush hours:
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-2 text-xs tabular-nums">
              {hourlyTraffic.map((h) => {
                const intensity =
                  h.count >= 3
                    ? 'bg-emerald-600 text-white'
                    : h.count >= 1
                    ? 'bg-emerald-200 dark:bg-emerald-900 text-emerald-950 dark:text-emerald-100'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500';
                return (
                  <div key={h.hour} className={`p-3 rounded-xl text-center ${intensity}`}>
                    <div className="font-black">{h.label}</div>
                    <div className="text-[11px] font-semibold mt-0.5">{h.count} bills</div>
                    <div className="text-[10px] opacity-85">{formatMoney(h.salesCents, sym, 0)}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
