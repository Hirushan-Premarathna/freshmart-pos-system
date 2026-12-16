import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRightLeft,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Clock,
  Flame,
  History,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { daysUntil, formatMoney, multiplyPriceByQty, uid } from '../../lib/money';
import {
  isBatchExpired,
  isBatchNearExpiry,
  recordStockAdjustmentTransaction,
  summarizeProductStock,
} from '../../services/posEngine';
import type { StockBatch, StockTransfer } from '../../types/pos';

export const InventoryScreen: React.FC = () => {
  const { settings, branches, activeBranch, activeUser, setActiveSection, pushToast } = usePos();
  const branchId = activeBranch?.id ?? 'br_main';
  const sym = settings?.currencySymbol ?? 'Rs.';

  const products = useLiveQuery(() => db.products.filter((p) => !p.archived && !p.isService).toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const ledger =
    useLiveQuery(
      () => db.stockLedger.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];
  const cogsAdjustments =
    useLiveQuery(
      () => db.cogsAdjustments.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];
  const transfers = useLiveQuery(() => db.stockTransfers.reverse().sortBy('createdAt'), []) ?? [];

  const [tab, setTab] = useState<'overview' | 'expiry' | 'negative' | 'adjust' | 'transfers' | 'ledger'>('overview');
  const [valuationMode, setValuationMode] = useState<'fifo' | 'weighted_avg'>(
    settings?.valuationMethod ?? 'fifo'
  );

  // Adjustment / Waste Form
  const [adjProdId, setAdjProdId] = useState('prod_carrots');
  const [adjKind, setAdjKind] = useState<'adjustment' | 'waste'>('waste');
  const [adjQty, setAdjQty] = useState('-1');
  const [adjReason, setAdjReason] = useState('Spoiled Produce / Rotten');

  // Inter-Branch Transfer Form
  const [toBranchId, setToBranchId] = useState(
    branches.find((b) => b.id !== branchId)?.id ?? 'br_kandy'
  );
  const [trProdId, setTrProdId] = useState('prod_anchor_400');
  const [trQty, setTrQty] = useState('5');

  const branchBatches = useMemo(
    () => batches.filter((b) => b.branchId === branchId),
    [batches, branchId]
  );

  const productMetrics = useMemo(() => {
    return products.map((p) => {
      const sum = summarizeProductStock(batches, p.id, branchId);
      const posBatches = sum.sellableBatches;
      const fifoCostVal = posBatches.reduce((s, b) => s + multiplyPriceByQty(b.costCents, b.qtyOnHand), 0);
      const avgUnitCost =
        sum.sellableStock > 0 ? Math.round((fifoCostVal * 1000) / Math.round(sum.sellableStock * 1000)) : p.costCents;
      const weightedCostVal = multiplyPriceByQty(avgUnitCost, Math.max(0, sum.sellableStock));
      const costValueCents = valuationMode === 'fifo' ? fifoCostVal : weightedCostVal;
      const retailValueCents = posBatches.reduce(
        (s, b) => s + multiplyPriceByQty(b.sellingPriceCents, b.qtyOnHand),
        0
      );
      return {
        product: p,
        ...sum,
        costValueCents,
        retailValueCents,
        isLow: sum.totalStock <= p.reorderLevel && sum.totalStock >= 0,
        isNegative: sum.totalStock < 0,
      };
    });
  }, [products, batches, branchId, valuationMode]);

  const totalCostValuation = productMetrics.reduce((s, m) => s + m.costValueCents, 0);
  const totalRetailValuation = productMetrics.reduce((s, m) => s + m.retailValueCents, 0);
  const negativeItems = productMetrics.filter((m) => m.isNegative);
  const lowStockItems = productMetrics.filter((m) => m.isLow);

  // Traffic-Light Expiry Batches (F-09)
  const expiryBuckets = useMemo(() => {
    const expired: (StockBatch & { productName: string; unit: string; daysLeft: number })[] = [];
    const near: (StockBatch & { productName: string; unit: string; daysLeft: number })[] = [];
    const fresh: (StockBatch & { productName: string; unit: string; daysLeft: number })[] = [];

    for (const b of branchBatches) {
      if (b.qtyOnHand <= 0 || !b.expiryDate) continue;
      const p = products.find((x) => x.id === b.productId);
      if (!p) continue;
      const left = daysUntil(b.expiryDate) ?? 999;
      const item = { ...b, productName: p.name, unit: p.unit, daysLeft: left };
      if (isBatchExpired(b)) expired.push(item);
      else if (isBatchNearExpiry(b, 30)) near.push(item);
      else fresh.push(item);
    }
    return {
      expired: expired.sort((a, b) => a.daysLeft - b.daysLeft),
      near: near.sort((a, b) => a.daysLeft - b.daysLeft),
      fresh: fresh.sort((a, b) => a.daysLeft - b.daysLeft),
    };
  }, [branchBatches, products]);

  const handleApplyClearance = async (batchId: string, pct: number) => {
    await db.batches.update(batchId, { clearanceDiscountPercent: pct });
    pushToast({
      type: 'success',
      message: `Applied ${pct}% Clearance Discount on near-expiry batch! Active immediately at Checkout.`,
    });
  };

  const handleWriteOffExpired = async (b: StockBatch & { productName: string }) => {
    if (!activeUser) return;
    await recordStockAdjustmentTransaction({
      branchId,
      productId: b.productId,
      batchId: b.id,
      qtyChange: -b.qtyOnHand,
      kind: 'waste',
      reason: `Expired Batch Write-off (${b.batchNumber}, Exp: ${b.expiryDate})`,
      user: activeUser,
    });
    pushToast({
      type: 'warning',
      message: `Wrote off ${b.qtyOnHand} expired units of ${b.productName} to Shrinkage/P&L.`,
    });
  };

  const handleSubmitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;
    const rawQty = parseFloat(adjQty);
    if (!Number.isFinite(rawQty) || rawQty === 0) return;
    const finalQty = adjKind === 'waste' ? -Math.abs(rawQty) : rawQty;
    await recordStockAdjustmentTransaction({
      branchId,
      productId: adjProdId,
      qtyChange: finalQty,
      kind: adjKind,
      reason: adjReason.trim() || 'Cycle Count Adjustment',
      user: activeUser,
    });
    pushToast({
      type: 'success',
      message: `${adjKind === 'waste' ? 'Logged spoilage/shrinkage' : 'Recorded stock adjustment'} (${finalQty}).`,
    });
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;
    const prod = products.find((p) => p.id === trProdId);
    const qty = parseFloat(trQty);
    if (!prod || !qty || qty <= 0 || toBranchId === branchId) return;

    const tr: StockTransfer = {
      id: uid('trf'),
      transferNo: `TRF-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
      fromBranchId: branchId,
      toBranchId,
      status: 'requested',
      items: [
        {
          productId: prod.id,
          name: prod.name,
          requestedQty: qty,
          dispatchedQty: 0,
          receivedQty: 0,
          unitCostCents: prod.costCents,
        },
      ],
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
    };
    await db.stockTransfers.add(tr);
    pushToast({ type: 'success', message: `Transfer ${tr.transferNo} requested!` });
  };

  const advanceTransferStatus = async (tr: StockTransfer, nextStatus: 'dispatched' | 'received') => {
    if (!activeUser) return;
    const nowIso = new Date().toISOString();
    if (nextStatus === 'dispatched') {
      for (const item of tr.items) {
        await recordStockAdjustmentTransaction({
          branchId: tr.fromBranchId,
          productId: item.productId,
          qtyChange: -item.requestedQty,
          kind: 'adjustment',
          reason: `Dispatched Transfer ${tr.transferNo}`,
          user: activeUser,
        });
      }
      await db.stockTransfers.update(tr.id, {
        status: 'dispatched',
        dispatchedAt: nowIso,
        items: tr.items.map((i) => ({ ...i, dispatchedQty: i.requestedQty })),
      });
      pushToast({ type: 'info', message: `${tr.transferNo} dispatched (In-Transit).` });
    } else {
      for (const item of tr.items) {
        await recordStockAdjustmentTransaction({
          branchId: tr.toBranchId,
          productId: item.productId,
          qtyChange: item.dispatchedQty || item.requestedQty,
          kind: 'adjustment',
          reason: `Received Transfer ${tr.transferNo}`,
          user: activeUser,
        });
      }
      await db.stockTransfers.update(tr.id, {
        status: 'received',
        receivedAt: nowIso,
        items: tr.items.map((i) => ({ ...i, receivedQty: i.dispatchedQty || i.requestedQty })),
      });
      pushToast({ type: 'success', message: `${tr.transferNo} received & verified at destination branch!` });
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Boxes className="w-6 h-6 text-emerald-600" />
            Smart Inventory, Freshness Expiry & Negative Stock Watchlist
          </h1>
          <p className="text-xs text-slate-500">
            FEFO batch tracking · Traffic-Light expiry prevention · Real-time valuation · Negative stock & retroactive COGS.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="font-bold text-slate-500">Valuation:</span>
          <select
            value={valuationMode}
            onChange={(e) => setValuationMode(e.target.value as 'fifo' | 'weighted_avg')}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
          >
            <option value="fifo">FIFO Batch Cost</option>
            <option value="weighted_avg">Weighted Average Cost</option>
          </select>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 tabular-nums">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-slate-500">Stock Cost Value ({valuationMode.toUpperCase()})</div>
          <div className="text-xl font-black mt-1">{formatMoney(totalCostValuation, sym, 0)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-slate-500">Potential Retail Value</div>
          <div className="text-xl font-black text-emerald-600 mt-1">{formatMoney(totalRetailValuation, sym, 0)}</div>
        </div>
        <button
          type="button"
          onClick={() => setTab('negative')}
          className="bg-red-50 dark:bg-red-950/40 p-4 rounded-2xl border border-red-200 dark:border-red-800 text-left cursor-pointer"
        >
          <div className="text-[11px] font-bold text-red-700 dark:text-red-300">Negative Stock Items</div>
          <div className="text-xl font-black text-red-600 mt-1">{negativeItems.length}</div>
        </button>
        <button
          type="button"
          onClick={() => setTab('expiry')}
          className="bg-amber-50 dark:bg-amber-950/40 p-4 rounded-2xl border border-amber-200 dark:border-amber-800 text-left cursor-pointer"
        >
          <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300">Expired / Near-Expiry</div>
          <div className="text-xl font-black text-amber-700 mt-1">
            🔴 {expiryBuckets.expired.length} · 🟡 {expiryBuckets.near.length}
          </div>
        </button>
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-semibold text-slate-500">Low-Stock Alerts</div>
          <div className="text-xl font-black text-blue-600 mt-1">{lowStockItems.length}</div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'overview' as const, label: 'Stock & Valuation' },
          { id: 'expiry' as const, label: `Traffic-Light Expiry (${expiryBuckets.expired.length + expiryBuckets.near.length})` },
          { id: 'negative' as const, label: `Negative Stock & COGS (${negativeItems.length})` },
          { id: 'adjust' as const, label: 'Adjustments & Spoilage' },
          { id: 'transfers' as const, label: `Branch Transfers (${transfers.length})` },
          { id: 'ledger' as const, label: `Stock Ledger (${ledger.length})` },
        ].map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            onClick={() => setTab(tItem.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              tab === tItem.id
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {tItem.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Overview & Valuation */}
      {tab === 'overview' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 uppercase text-slate-500 font-bold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3 text-right">Stock On Hand</th>
                <th className="px-4 py-3 text-right">Reorder Level</th>
                <th className="px-4 py-3 text-right">Cost Value</th>
                <th className="px-4 py-3 text-right">Retail Value</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {productMetrics.map((m) => (
                <tr key={m.product.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-bold">
                    {m.product.emoji} {m.product.name}
                    <div className="text-[10px] text-slate-400 font-normal">
                      {m.product.sku} · {m.sellableBatches.length} active batch(es)
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-black">
                    <span className={m.isNegative ? 'text-red-600' : ''}>
                      {m.totalStock} {m.product.unit}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-500">
                    {m.product.reorderLevel} {m.product.unit}
                  </td>
                  <td className="px-4 py-3 text-right">{formatMoney(m.costValueCents, sym)}</td>
                  <td className="px-4 py-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                    {formatMoney(m.retailValueCents, sym)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {m.isNegative ? (
                      <button
                        type="button"
                        onClick={() => setActiveSection('purchasing')}
                        className="px-2 py-1 rounded-lg bg-red-100 text-red-700 font-extrabold cursor-pointer"
                      >
                        Negative → Create GRN
                      </button>
                    ) : m.isLow ? (
                      <button
                        type="button"
                        onClick={() => setActiveSection('purchasing')}
                        className="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 font-bold cursor-pointer"
                      >
                        Low Stock → Order PO
                      </button>
                    ) : (
                      <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-700 font-bold">
                        Healthy
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: Traffic-Light Expiry Dashboard (F-09) */}
      {tab === 'expiry' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* RED: Expired */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-red-300 dark:border-red-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-red-700 dark:text-red-400 flex items-center gap-1.5 text-sm">
                <AlertOctagon className="w-4 h-4" /> 🔴 Expired — Blocked at POS ({expiryBuckets.expired.length})
              </h3>
            </div>
            {expiryBuckets.expired.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">Zero expired stock!</div>
            ) : (
              expiryBuckets.expired.map((b) => (
                <div key={b.id} className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 space-y-2 text-xs">
                  <div className="font-bold text-slate-900 dark:text-white">{b.productName}</div>
                  <div className="text-red-700 dark:text-red-300 font-semibold">
                    Batch {b.batchNumber} · Expired {Math.abs(b.daysLeft)} day(s) ago ({b.expiryDate})
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-black">Qty: {b.qtyOnHand} {b.unit}</span>
                    <button
                      type="button"
                      onClick={() => void handleWriteOffExpired(b)}
                      className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Write Off Waste
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* AMBER: Expiring <= 30 days */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-amber-300 dark:border-amber-800 p-4 space-y-3">
            <h3 className="font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5 text-sm">
              <Clock className="w-4 h-4" /> 🟡 Near-Expiry ≤ 30 Days ({expiryBuckets.near.length})
            </h3>
            {expiryBuckets.near.map((b) => (
              <div key={b.id} className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2 text-xs">
                <div className="font-bold text-slate-900 dark:text-white">{b.productName}</div>
                <div className="text-amber-800 dark:text-amber-300 font-semibold">
                  Batch {b.batchNumber} · Expires in <strong>{b.daysLeft} days</strong> ({b.expiryDate})
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-black">Qty: {b.qtyOnHand} {b.unit}</span>
                  {b.clearanceDiscountPercent ? (
                    <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-700 font-bold">
                      ✓ {b.clearanceDiscountPercent}% Off Active
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleApplyClearance(b.id, b.daysLeft <= 5 ? 30 : 20)}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" /> Apply {b.daysLeft <= 5 ? '30%' : '20%'} Clearance
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* GREEN: Fresh */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-emerald-200 dark:border-emerald-900 p-4 space-y-3">
            <h3 className="font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 text-sm">
              <CheckCircle2 className="w-4 h-4" /> 🟢 Fresh Stock &gt; 30 Days ({expiryBuckets.fresh.length})
            </h3>
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {expiryBuckets.fresh.map((b) => (
                <div key={b.id} className="p-2.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs flex justify-between items-center">
                  <div>
                    <div className="font-bold">{b.productName}</div>
                    <div className="text-[11px] text-slate-500">
                      {b.batchNumber} · Exp {b.expiryDate} ({b.daysLeft}d)
                    </div>
                  </div>
                  <span className="font-black text-emerald-700">{b.qtyOnHand} {b.unit}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Negative Stock Watchlist & Retroactive COGS Audit (Module I) */}
      {tab === 'negative' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-red-200 dark:border-red-900 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black text-base text-red-700 dark:text-red-400 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" />
                Active Negative Stock Watchlist ({negativeItems.length})
              </h3>
              <button
                type="button"
                onClick={() => setActiveSection('purchasing')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Go to GRN Approval to Clear Deficit →
              </button>
            </div>
            {negativeItems.length === 0 ? (
              <div className="py-8 text-center text-emerald-600 font-bold text-sm">
                ✓ Zero negative-stock deficits! All stock cleared cleanly.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {negativeItems.map((m) => (
                  <div key={m.product.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-black text-sm">
                        {m.product.emoji} {m.product.name} ({m.product.sku})
                      </div>
                      <div className="text-slate-500">
                        Provisional Last Cost: {formatMoney(m.product.costCents, sym)}/{m.product.unit} · Pending GRN clearance will auto-recalculate COGS!
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-lg font-black px-3 py-1 rounded-xl bg-red-100 text-red-700 tabular-nums">
                        {m.totalStock} {m.product.unit}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveSection('purchasing')}
                        className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer"
                      >
                        Create / Approve GRN
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Retroactive COGS Adjustment Ledger (Orig #90) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-black text-base flex items-center gap-2">
              <Flame className="w-5 h-5 text-amber-600" />
              Automatic Retroactive COGS & Profit Recalculations ({cogsAdjustments.length})
            </h3>
            {cogsAdjustments.length === 0 ? (
              <div className="p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                <strong>Try Workflow 3 Live:</strong> Go to <strong>PO & GRN</strong> and click{' '}
                <strong>Approve GRN</strong> on <code>GRN-2026-0088</code> (Keeri Samba Rice · 20 kg @ Rs. 220/kg). The system will clear the <code>-5 kg</code> deficit to <code>+15 kg</code> and post an automatic <code>+Rs. 100.00</code> COGS (<code>-Rs. 100.00</code> Profit) adjustment right here and in the P&L Statement!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-slate-50 dark:bg-slate-950 uppercase text-slate-500 font-bold">
                    <tr>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Product</th>
                      <th className="p-2.5">Original Sale</th>
                      <th className="p-2.5">Cleared By GRN</th>
                      <th className="p-2.5 text-right">Qty Cleared</th>
                      <th className="p-2.5 text-right">Est. → Actual Cost</th>
                      <th className="p-2.5 text-right">COGS Delta (P&L Impact)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {cogsAdjustments.map((c) => (
                      <tr key={c.id}>
                        <td className="p-2.5 text-slate-500">{new Date(c.createdAt).toLocaleString()}</td>
                        <td className="p-2.5 font-bold">{c.productName}</td>
                        <td className="p-2.5 font-mono">{c.invoiceNo}</td>
                        <td className="p-2.5 font-mono text-emerald-700 font-bold">{c.grnNumber}</td>
                        <td className="p-2.5 text-right font-bold">{c.qtyCleared}</td>
                        <td className="p-2.5 text-right">
                          {formatMoney(c.provisionalUnitCostCents, sym)} → {formatMoney(c.actualUnitCostCents, sym)}
                        </td>
                        <td className={`p-2.5 text-right font-black ${c.cogsDeltaCents > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {c.cogsDeltaCents >= 0 ? '+' : ''}
                          {formatMoney(c.cogsDeltaCents, sym)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Controlled Stock Adjustments & Spoilage Waste (F-05, F-07) */}
      {tab === 'adjust' && (
        <div className="max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h3 className="font-black text-base flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-emerald-600" />
            Record Cycle Count Adjustment or Grocery Spoilage / Shrinkage
          </h3>
          <form onSubmit={handleSubmitAdjustment} className="space-y-3 text-xs">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setAdjKind('waste');
                  setAdjReason('Spoiled Produce / Rotten');
                }}
                className={`flex-1 py-2.5 rounded-xl font-bold border cursor-pointer ${
                  adjKind === 'waste'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                Spoilage / Damaged Waste (P&L Loss)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdjKind('adjustment');
                  setAdjReason('Cycle Count Variance');
                }}
                className={`flex-1 py-2.5 rounded-xl font-bold border cursor-pointer ${
                  adjKind === 'adjustment'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                Cycle Count / Stocktake Adjustment (+/-)
              </button>
            </div>
            <div>
              <label className="font-bold block mb-1">Product</label>
              <select
                value={adjProdId}
                onChange={(e) => setAdjProdId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.emoji} {p.name} (Current: {summarizeProductStock(batches, p.id, branchId).totalStock} {p.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">
                {adjKind === 'waste' ? 'Quantity Wasted / Spoiled' : 'Quantity Change (+ to add, - to subtract)'}
              </label>
              <input
                type="number"
                step="0.1"
                required
                value={adjQty}
                onChange={(e) => setAdjQty(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Mandatory Audit Reason Code *</label>
              <input
                required
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer"
            >
              Submit {adjKind === 'waste' ? 'Waste Log' : 'Stock Adjustment'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: Inter-Branch Stock Transfers (F-06) */}
      {tab === 'transfers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateTransfer}
            className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs h-fit"
          >
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <ArrowRightLeft className="w-4 h-4 text-blue-600" /> New Inter-Branch Stock Transfer
            </h3>
            <div>
              <label className="font-bold block mb-1">From Branch</label>
              <input
                disabled
                value={activeBranch?.name ?? ''}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Destination Branch</label>
              <select
                value={toBranchId}
                onChange={(e) => setToBranchId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              >
                {branches
                  .filter((b) => b.id !== branchId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">Product</label>
              <select
                value={trProdId}
                onChange={(e) => setTrProdId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">Quantity to Transfer</label>
              <input
                type="number"
                min="1"
                value={trQty}
                onChange={(e) => setTrQty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer flex items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" /> Create Transfer Request
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-black text-sm">Transfer Pipeline (Requested → In-Transit → Received)</h3>
            {transfers.length === 0 ? (
              <div className="text-xs text-slate-400 py-8 text-center">No inter-branch transfers yet.</div>
            ) : (
              transfers.map((tr) => (
                <div key={tr.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-mono font-bold">
                      {tr.transferNo}{' '}
                      <span className="ml-2 px-2 py-0.5 rounded bg-blue-100 text-blue-700 uppercase text-[10px]">
                        {tr.status}
                      </span>
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {branches.find((b) => b.id === tr.fromBranchId)?.name} →{' '}
                      {branches.find((b) => b.id === tr.toBranchId)?.name}
                    </div>
                    <div className="font-semibold mt-1">
                      {tr.items.map((i) => `${i.name} × ${i.requestedQty}`).join(', ')}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {tr.status === 'requested' && (
                      <button
                        type="button"
                        onClick={() => void advanceTransferStatus(tr, 'dispatched')}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold cursor-pointer"
                      >
                        Dispatch Stock
                      </button>
                    )}
                    {tr.status === 'dispatched' && (
                      <button
                        type="button"
                        onClick={() => void advanceTransferStatus(tr, 'received')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                      >
                        Receive & Verify
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 6: Immutable Append-Only Stock Ledger */}
      {tab === 'ledger' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-bold text-xs flex items-center gap-1.5">
            <History className="w-4 h-4 text-emerald-600" /> Append-Only Stock Movement History
          </div>
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-slate-50 dark:bg-slate-950 uppercase text-slate-500 font-bold">
              <tr>
                <th className="p-3">Time</th>
                <th className="p-3">Product</th>
                <th className="p-3">Type / Ref</th>
                <th className="p-3 text-right">Change</th>
                <th className="p-3 text-right">Balance</th>
                <th className="p-3">Audit Allocation Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ledger.slice(0, 60).map((entry) => {
                const prod = products.find((p) => p.id === entry.productId);
                return (
                  <tr key={entry.id}>
                    <td className="p-3 text-slate-500">{new Date(entry.createdAt).toLocaleString()}</td>
                    <td className="p-3 font-bold">{prod?.name ?? entry.productId}</td>
                    <td className="p-3">
                      <span className="font-mono font-semibold">{entry.referenceNo}</span>
                      <div className="text-[10px] text-slate-400">{entry.referenceType}</div>
                    </td>
                    <td
                      className={`p-3 text-right font-black ${
                        entry.qtyChange > 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {entry.qtyChange > 0 ? '+' : ''}
                      {entry.qtyChange}
                    </td>
                    <td className="p-3 text-right font-bold">{entry.balanceAfter}</td>
                    <td className="p-3 text-slate-600 dark:text-slate-300">{entry.reason ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
