import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  FileText,
  PackagePlus,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { exportTableToPdf } from '../../lib/exportUtils';
import { addDaysIso, formatMoney, multiplyPriceByQty, toCents, todayIsoDate, uid } from '../../lib/money';
import {
  approveGrnTransaction,
  processPurchaseReturnTransaction,
  summarizeProductStock,
} from '../../services/posEngine';
import type { GRN, GRNItem, PurchaseOrder } from '../../types/pos';

export const PurchasingGrnScreen: React.FC = () => {
  const { settings, activeBranch, activeUser, setActiveSection, pushToast } = usePos();
  const branchId = activeBranch?.id ?? 'br_main';
  const sym = settings?.currencySymbol ?? 'Rs.';

  const products = useLiveQuery(() => db.products.filter((p) => !p.archived && !p.isService).toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const suppliers = useLiveQuery(() => db.suppliers.toArray(), []) ?? [];
  const sales = useLiveQuery(() => db.sales.where('branchId').equals(branchId).toArray(), [branchId]) ?? [];
  const purchaseOrders =
    useLiveQuery(
      () => db.purchaseOrders.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];
  const grns =
    useLiveQuery(
      () => db.grns.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];
  const purchaseReturns =
    useLiveQuery(
      () => db.purchaseReturns.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];

  const [tab, setTab] = useState<'grn' | 'po' | 'debit_notes'>('grn');
  const [approvalBanner, setApprovalBanner] = useState<{
    grnNumber: string;
    cleared: string[];
    cogs: string[];
  } | null>(null);

  // New GRN Modal State
  const [showGrnModal, setShowGrnModal] = useState(false);
  const [grnPoId, setGrnPoId] = useState<string>('');
  const [grnSupplierId, setGrnSupplierId] = useState<string>(suppliers[0]?.id ?? 'sup_araliya');
  const [grnInvoiceNo, setGrnInvoiceNo] = useState('');
  const [grnInvoiceDate, setGrnInvoiceDate] = useState(todayIsoDate());
  const [grnAttachmentName, setGrnAttachmentName] = useState('');
  const [grnItems, setGrnItems] = useState<GRNItem[]>([]);

  // New PO Modal State
  const [showPoModal, setShowPoModal] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState(suppliers[0]?.id ?? 'sup_fonterra');
  const [poItems, setPoItems] = useState<{ productId: string; qty: number; cost: number }[]>([]);

  // Purchase Return (Debit Note) Modal State (G-07)
  const [debitGrn, setDebitGrn] = useState<GRN | null>(null);
  const [debitQtys, setDebitQtys] = useState<Record<string, number>>({});
  const [debitReason, setDebitReason] = useState('Damaged / Short Expiry on Delivery');

  // Smart Sales-Velocity Reorder Suggestions (F-01)
  const reorderSuggestions = useMemo(() => {
    const soldMap = new Map<string, number>();
    for (const s of sales) {
      for (const it of s.items) {
        soldMap.set(it.productId, (soldMap.get(it.productId) ?? 0) + it.qty);
      }
    }
    return products
      .map((p) => {
        const stock = summarizeProductStock(batches, p.id, branchId).totalStock;
        const recentSold = soldMap.get(p.id) ?? 0;
        const suggestedQty = Math.max(
          p.reorderLevel * 2,
          Math.ceil(Math.max(0, p.reorderLevel - stock) + recentSold * 1.5)
        );
        return { product: p, stock, recentSold, suggestedQty };
      })
      .filter((x) => x.stock <= x.product.reorderLevel);
  }, [products, batches, branchId, sales]);

  const openGrnFromPo = (po?: PurchaseOrder) => {
    if (po) {
      setGrnPoId(po.id);
      setGrnSupplierId(po.supplierId);
      setGrnInvoiceNo(`INV-${Date.now().toString().slice(-5)}`);
      setGrnItems(
        po.items
          .filter((i) => i.orderedQty > i.receivedQty)
          .map((i) => {
            const p = products.find((x) => x.id === i.productId);
            const rem = Math.max(0, i.orderedQty - i.receivedQty);
            return {
              id: uid('gi'),
              productId: i.productId,
              sku: i.sku,
              name: i.name,
              orderedQty: rem,
              receivedQty: rem,
              freeBonusQty: 0,
              previousCostCents: p?.costCents ?? i.unitCostCents,
              unitCostCents: i.unitCostCents,
              newSellingPriceCents: p?.sellingPriceCents ?? Math.round(i.unitCostCents * 1.25),
              mrpCents: p?.mrpCents ?? Math.round(i.unitCostCents * 1.25),
              batchNumber: `B-${todayIsoDate().replace(/-/g, '')}`,
              expiryDate: p?.trackExpiry ? addDaysIso(todayIsoDate(), 120) : undefined,
              taxRate: p?.taxRate ?? 0,
              lineTotalCents: multiplyPriceByQty(i.unitCostCents, rem),
            };
          })
      );
    } else {
      setGrnPoId('');
      setGrnSupplierId(suppliers[0]?.id ?? 'sup_dambulla');
      setGrnInvoiceNo(`WALKIN-${Date.now().toString().slice(-4)}`);
      const firstProd = products[0];
      setGrnItems(
        firstProd
          ? [
              {
                id: uid('gi'),
                productId: firstProd.id,
                sku: firstProd.sku,
                name: firstProd.name,
                orderedQty: 0,
                receivedQty: 10,
                freeBonusQty: 1,
                previousCostCents: firstProd.costCents,
                unitCostCents: firstProd.costCents,
                newSellingPriceCents: firstProd.sellingPriceCents,
                mrpCents: firstProd.mrpCents,
                batchNumber: `DIR-${todayIsoDate().replace(/-/g, '')}`,
                expiryDate: firstProd.trackExpiry ? addDaysIso(todayIsoDate(), 90) : undefined,
                taxRate: firstProd.taxRate,
                lineTotalCents: multiplyPriceByQty(firstProd.costCents, 10),
              },
            ]
          : []
      );
    }
    setShowGrnModal(true);
  };

  const handleCreateGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser || grnItems.length === 0) return;
    const sup = suppliers.find((s) => s.id === grnSupplierId);
    const po = purchaseOrders.find((p) => p.id === grnPoId);

    const normalizedItems = grnItems.map((it) => {
      const lineTotalCents = multiplyPriceByQty(it.unitCostCents, it.receivedQty);
      const hike =
        it.previousCostCents > 0
          ? Math.round(((it.unitCostCents - it.previousCostCents) / it.previousCostCents) * 1000) / 10
          : 0;
      return { ...it, lineTotalCents, costHikePercent: hike };
    });

    const subtotalCents = normalizedItems.reduce((s, i) => s + i.lineTotalCents, 0);
    const taxTotalCents = normalizedItems.reduce(
      (s, i) => s + (i.taxRate > 0 ? Math.round((i.lineTotalCents * i.taxRate) / (100 + i.taxRate)) : 0),
      0
    );
    const grn: GRN = {
      id: uid('grn'),
      grnNumber: `GRN-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
      branchId,
      poId: po?.id,
      poNumber: po?.poNumber,
      supplierId: sup?.id ?? grnSupplierId,
      supplierName: sup?.name ?? 'Supplier',
      supplierInvoiceNo: grnInvoiceNo.trim() || 'N/A',
      supplierInvoiceDate: grnInvoiceDate,
      dueDate: addDaysIso(grnInvoiceDate, sup?.creditDays ?? 15),
      attachmentName: grnAttachmentName || undefined,
      items: normalizedItems,
      subtotalCents,
      taxTotalCents,
      grandTotalCents: subtotalCents,
      paidCents: 0,
      returnedTotalCents: 0,
      paymentStatus: 'unpaid',
      status: 'pending_approval',
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
    };

    await db.grns.add(grn);
    setShowGrnModal(false);

    if (settings?.autoApproveOwnerGrn && activeUser.role === 'owner') {
      await handleApproveGrn(grn.id);
    } else {
      pushToast({
        type: 'info',
        message: `${grn.grnNumber} saved as Pending Approval. Review variances & Approve to update stock & payables.`,
      });
    }
  };

  const handleApproveGrn = async (grnId: string) => {
    if (!activeUser) return;
    if (!activeUser.permissions.canApproveGrn) {
      pushToast({
        type: 'error',
        message: 'Only Store Manager or Owner can approve GRNs (Two-Step Approval Control G-05).',
      });
      return;
    }
    const res = await approveGrnTransaction(grnId, activeUser);
    if (res.clearedSummaries.length > 0 || res.cogsSummaries.length > 0) {
      setApprovalBanner({
        grnNumber: res.grn.grnNumber,
        cleared: res.clearedSummaries,
        cogs: res.cogsSummaries,
      });
    }
    pushToast({
      type: 'success',
      message: `${res.grn.grnNumber} Approved! Stock updated & Supplier Payable posted automatically.`,
    });
  };

  const handleExportGrnPdf = (grn: GRN) => {
    exportTableToPdf({
      filename: `${grn.grnNumber}.pdf`,
      businessName: settings?.businessName ?? 'FreshMart POS',
      title: `Goods Received Note — ${grn.grnNumber}`,
      subtitle: `Supplier: ${grn.supplierName} · Invoice: ${grn.supplierInvoiceNo} · Status: ${grn.status.toUpperCase()}`,
      headers: ['Product', 'Batch', 'Expiry', 'Ordered', 'Received', 'Free', 'Unit Cost', 'Line Total'],
      rows: grn.items.map((i) => [
        i.name,
        i.batchNumber,
        i.expiryDate ?? '-',
        i.orderedQty,
        i.receivedQty,
        i.freeBonusQty,
        formatMoney(i.unitCostCents, sym),
        formatMoney(i.lineTotalCents, sym),
      ]),
      footerSummary: [
        `Grand Total Payable: ${formatMoney(grn.grandTotalCents, sym)} (Due: ${grn.dueDate})`,
        `Prepared by: ${grn.createdBy} | Approved by: ${grn.approvedBy ?? 'Pending'}`,
      ],
    });
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser || poItems.length === 0) return;
    const sup = suppliers.find((s) => s.id === poSupplierId);
    const items = poItems.map((pi) => {
      const prod = products.find((p) => p.id === pi.productId)!;
      const unitCostCents = toCents(pi.cost);
      return {
        productId: prod.id,
        sku: prod.sku,
        name: prod.name,
        orderedQty: pi.qty,
        receivedQty: 0,
        unitCostCents,
        lineTotalCents: multiplyPriceByQty(unitCostCents, pi.qty),
      };
    });
    const po: PurchaseOrder = {
      id: uid('po'),
      poNumber: `PO-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
      branchId,
      supplierId: sup?.id ?? poSupplierId,
      supplierName: sup?.name ?? 'Supplier',
      status: 'sent',
      items,
      totalCents: items.reduce((s, i) => s + i.lineTotalCents, 0),
      expectedDate: addDaysIso(todayIsoDate(), 2),
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
    };
    await db.purchaseOrders.add(po);
    setShowPoModal(false);
    setPoItems([]);
    pushToast({ type: 'success', message: `Purchase Order ${po.poNumber} created!` });
  };

  const handleSubmitDebitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!debitGrn || !activeUser) return;
    const itemsToReturn = Object.entries(debitQtys)
      .filter(([, q]) => q > 0)
      .map(([productId, qty]) => ({ productId, qty, reason: debitReason }));
    if (itemsToReturn.length === 0) return;
    const pr = await processPurchaseReturnTransaction({
      grnId: debitGrn.id,
      itemsToReturn,
      user: activeUser,
    });
    setDebitGrn(null);
    setDebitQtys({});
    pushToast({
      type: 'success',
      message: `Debit Note ${pr.debitNoteNo} issued! Supplier Payable reduced by ${formatMoney(pr.totalCents, sym)}.`,
    });
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-emerald-600" />
            Purchase Orders, GRN Approval & Supplier Debit Notes
          </h1>
          <p className="text-xs text-slate-500">
            Two-step GRN verification · Variance & Cost-Hike highlights · Auto Negative-Stock Clearance & Retroactive COGS.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setPoItems(
                products[0]
                  ? [{ productId: products[0].id, qty: 20, cost: products[0].costCents / 100 }]
                  : []
              );
              setShowPoModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4 text-blue-600" /> Create PO
          </button>
          <button
            type="button"
            onClick={() => openGrnFromPo(undefined)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
          >
            <PackagePlus className="w-4 h-4" /> New Direct GRN (No PO)
          </button>
        </div>
      </div>

      {/* Live Workflow 3 Approval Result Banner (Negative Stock + Retroactive COGS!) */}
      {approvalBanner && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border-2 border-emerald-500 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <Sparkles className="w-5 h-5" />
              {approvalBanner.grnNumber} Approved — Automatic Negative Stock Clearance & Retroactive COGS Complete!
            </div>
            <button
              type="button"
              onClick={() => setApprovalBanner(null)}
              className="p-1 text-emerald-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {approvalBanner.cleared.map((line, i) => (
            <div key={i} className="text-xs font-bold text-slate-800 dark:text-slate-200">
              ✓ Stock Cleared: {line}
            </div>
          ))}
          {approvalBanner.cogs.map((line, i) => (
            <div key={i} className="text-xs font-bold text-amber-800 dark:text-amber-300">
              ★ Retroactive COGS Adjusted: {line}
            </div>
          ))}
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'grn' as const, label: `Goods Received Notes (${grns.length})` },
          { id: 'po' as const, label: `Purchase Orders & Smart Reorder (${purchaseOrders.length})` },
          { id: 'debit_notes' as const, label: `Purchase Returns / Debit Notes (${purchaseReturns.length})` },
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

      {/* TAB 1: GRN List & Approval Review */}
      {tab === 'grn' && (
        <div className="space-y-4">
          {grns.map((grn) => (
            <div
              key={grn.id}
              className={`bg-white dark:bg-slate-900 rounded-2xl border p-5 space-y-3 shadow-xs ${
                grn.status === 'pending_approval'
                  ? 'border-amber-400 dark:border-amber-600 ring-2 ring-amber-400/20'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-base">{grn.grnNumber}</span>
                    <span
                      className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                        grn.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {grn.status.replace('_', ' ')}
                    </span>
                    {grn.poNumber && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                        PO: {grn.poNumber}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500">
                      Supplier Inv: <strong>{grn.supplierInvoiceNo}</strong> · Due: {grn.dueDate}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Supplier: <strong className="text-slate-900 dark:text-white">{grn.supplierName}</strong> · Entered by {grn.createdBy}
                    {grn.approvedBy ? ` · Approved by ${grn.approvedBy}` : ''}
                  </div>
                  {grn.notes && (
                    <div className="text-xs text-amber-700 dark:text-amber-300 font-semibold mt-1">
                      💡 {grn.notes}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="text-right mr-2 tabular-nums">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">GRN Invoice Total</div>
                    <div className="text-lg font-black">{formatMoney(grn.grandTotalCents, sym)}</div>
                  </div>
                  {grn.status === 'pending_approval' && (
                    <button
                      type="button"
                      onClick={() => void handleApproveGrn(grn.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-md cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Approve GRN & Post Stock
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleExportGrnPdf(grn)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSection('catalog')}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                  >
                    <Tag className="w-3.5 h-3.5 text-emerald-600" /> Print Labels
                  </button>
                  {grn.status === 'approved' && (
                    <button
                      type="button"
                      onClick={() => {
                        setDebitGrn(grn);
                        setDebitQtys({});
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-bold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Return to Supplier
                    </button>
                  )}
                </div>
              </div>

              {/* Ordered vs Received Variance & Cost Hike Table (G-06) */}
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 font-bold">
                    <tr>
                      <th className="p-2.5">Item</th>
                      <th className="p-2.5">Batch / Expiry</th>
                      <th className="p-2.5 text-right">Ordered</th>
                      <th className="p-2.5 text-right">Received (+Free)</th>
                      <th className="p-2.5 text-right">Variance</th>
                      <th className="p-2.5 text-right">Prev → Unit Cost</th>
                      <th className="p-2.5 text-right">New MRP</th>
                      <th className="p-2.5 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {grn.items.map((item) => {
                      const variance = item.orderedQty > 0 ? item.receivedQty - item.orderedQty : 0;
                      const costUp = item.unitCostCents > item.previousCostCents;
                      return (
                        <tr key={item.id}>
                          <td className="p-2.5 font-bold">{item.name}</td>
                          <td className="p-2.5 font-mono text-[11px]">
                            {item.batchNumber}
                            {item.expiryDate ? ` · Exp ${item.expiryDate}` : ''}
                          </td>
                          <td className="p-2.5 text-right">{item.orderedQty || 'Direct'}</td>
                          <td className="p-2.5 text-right font-bold">
                            {item.receivedQty}
                            {item.freeBonusQty > 0 && (
                              <span className="ml-1 text-emerald-600">(+{item.freeBonusQty} free)</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right">
                            {variance === 0 ? (
                              <span className="text-emerald-600 font-bold">Match</span>
                            ) : variance < 0 ? (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">
                                Short {variance}
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-bold">
                                Over +{variance}
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-right">
                            <span className="text-slate-400 line-through mr-1">
                              {formatMoney(item.previousCostCents, sym, 0)}
                            </span>
                            <span className={`font-bold ${costUp ? 'text-amber-600' : ''}`}>
                              {formatMoney(item.unitCostCents, sym)}
                            </span>
                            {costUp && (
                              <span className="ml-1 text-[10px] font-black px-1 py-0.5 rounded bg-amber-100 text-amber-800">
                                ↑ Cost Hike
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-right font-bold">{formatMoney(item.mrpCents, sym)}</td>
                          <td className="p-2.5 text-right font-black">{formatMoney(item.lineTotalCents, sym)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: Purchase Orders & Smart Reorder */}
      {tab === 'po' && (
        <div className="space-y-5">
          {reorderSuggestions.length > 0 && (
            <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-extrabold text-sm text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> Smart Reorder Assistant ({reorderSuggestions.length} Items Low / Negative)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPoItems(
                      reorderSuggestions.map((r) => ({
                        productId: r.product.id,
                        qty: r.suggestedQty,
                        cost: r.product.costCents / 100,
                      }))
                    );
                    setShowPoModal(true);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
                >
                  Auto-Draft PO for All Low Items
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {reorderSuggestions.map((r) => (
                  <div
                    key={r.product.id}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-xs"
                  >
                    <strong>{r.product.name}</strong>: Stock{' '}
                    <span className={r.stock < 0 ? 'text-red-600 font-black' : 'text-amber-600 font-bold'}>
                      {r.stock}
                    </span>{' '}
                    → Suggest Order <strong>+{r.suggestedQty} {r.product.unit}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            {purchaseOrders.map((po) => (
              <div
                key={po.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-sm">{po.poNumber}</span>
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                      {po.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {po.supplierName} · Expected {po.expectedDate} ·{' '}
                    {po.items.map((i) => `${i.name} (${i.receivedQty}/${i.orderedQty})`).join(', ')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-black text-sm tabular-nums mr-2">
                    {formatMoney(po.totalCents, sym)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      exportTableToPdf({
                        filename: `${po.poNumber}.pdf`,
                        businessName: settings?.businessName ?? 'FreshMart',
                        title: `Purchase Order — ${po.poNumber}`,
                        subtitle: `Supplier: ${po.supplierName} · Expected: ${po.expectedDate}`,
                        headers: ['SKU', 'Item', 'Ordered Qty', 'Unit Cost', 'Line Total'],
                        rows: po.items.map((i) => [
                          i.sku,
                          i.name,
                          i.orderedQty,
                          formatMoney(i.unitCostCents, sym),
                          formatMoney(i.lineTotalCents, sym),
                        ]),
                      })
                    }
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <FileDown className="w-3.5 h-3.5" /> PDF
                  </button>
                  {po.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => openGrnFromPo(po)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Receive Goods (Create GRN)
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Purchase Returns / Debit Notes (G-07) */}
      {tab === 'debit_notes' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="font-black text-sm">Supplier Purchase Returns / Debit Notes</h3>
          {purchaseReturns.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">
              No supplier returns yet. Click "Return to Supplier" on any Approved GRN to issue a Debit Note.
            </div>
          ) : (
            purchaseReturns.map((pr) => (
              <div key={pr.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <div className="font-mono font-black text-rose-600">{pr.debitNoteNo}</div>
                  <div className="font-bold">{pr.supplierName} (against {pr.grnNumber})</div>
                  <div className="text-slate-500">
                    {pr.items.map((i) => `${i.name} × ${i.qty} (${i.reason})`).join(', ')}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-black text-base text-rose-600">-{formatMoney(pr.totalCents, sym)}</div>
                  <button
                    type="button"
                    onClick={() =>
                      exportTableToPdf({
                        filename: `${pr.debitNoteNo}.pdf`,
                        businessName: settings?.businessName ?? 'FreshMart',
                        title: `Supplier Debit Note — ${pr.debitNoteNo}`,
                        subtitle: `Supplier: ${pr.supplierName} · Reference GRN: ${pr.grnNumber}`,
                        headers: ['Item', 'Batch', 'Qty Returned', 'Unit Cost', 'Credit Total', 'Reason'],
                        rows: pr.items.map((i) => [
                          i.name,
                          i.batchNumber,
                          i.qty,
                          formatMoney(i.unitCostCents, sym),
                          formatMoney(i.lineTotalCents, sym),
                          i.reason,
                        ]),
                      })
                    }
                    className="mt-1 inline-flex items-center gap-1 text-blue-600 font-bold cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> Print Debit Note PDF
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Create GRN Modal */}
      {showGrnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateGrn}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full p-6 space-y-4 my-auto max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800"
          >
            <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-black text-lg">
                {grnPoId ? 'Create GRN Against Purchase Order' : 'Create Direct Walk-In GRN (No PO)'}
              </h3>
              <button type="button" onClick={() => setShowGrnModal(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Supplier</label>
                <select
                  value={grnSupplierId}
                  onChange={(e) => setGrnSupplierId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Supplier Invoice # *</label>
                <input
                  required
                  value={grnInvoiceNo}
                  onChange={(e) => setGrnInvoiceNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Invoice Date</label>
                <input
                  type="date"
                  value={grnInvoiceDate}
                  onChange={(e) => setGrnInvoiceDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Attach Supplier Bill Photo/PDF</label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setGrnAttachmentName(e.target.files?.[0]?.name ?? '')}
                  className="w-full text-[11px]"
                />
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold uppercase text-slate-500">Received Line Items</span>
                <select
                  value=""
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    if (!p) return;
                    setGrnItems((prev) => [
                      ...prev,
                      {
                        id: uid('gi'),
                        productId: p.id,
                        sku: p.sku,
                        name: p.name,
                        orderedQty: 0,
                        receivedQty: 10,
                        freeBonusQty: 0,
                        previousCostCents: p.costCents,
                        unitCostCents: p.costCents,
                        newSellingPriceCents: p.sellingPriceCents,
                        mrpCents: p.mrpCents,
                        batchNumber: `B-${todayIsoDate().replace(/-/g, '')}`,
                        expiryDate: p.trackExpiry ? addDaysIso(todayIsoDate(), 120) : undefined,
                        taxRate: p.taxRate,
                        lineTotalCents: multiplyPriceByQty(p.costCents, 10),
                      },
                    ]);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold bg-white dark:bg-slate-950"
                >
                  <option value="">+ Add Product to GRN...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.emoji} {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {grnItems.map((gi, idx) => (
                  <div
                    key={gi.id}
                    className="grid grid-cols-2 sm:grid-cols-7 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs items-end"
                  >
                    <div className="sm:col-span-2">
                      <div className="font-bold truncate">{gi.name}</div>
                      <input
                        placeholder="Batch #"
                        value={gi.batchNumber}
                        onChange={(e) =>
                          setGrnItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, batchNumber: e.target.value } : x))
                          )
                        }
                        className="mt-1 w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold">Recv Qty</label>
                      <input
                        type="number"
                        step="0.5"
                        value={gi.receivedQty}
                        onChange={(e) =>
                          setGrnItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, receivedQty: parseFloat(e.target.value) || 0 } : x
                            )
                          )
                        }
                        className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-emerald-600">Free Bonus</label>
                      <input
                        type="number"
                        min="0"
                        value={gi.freeBonusQty}
                        onChange={(e) =>
                          setGrnItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, freeBonusQty: parseFloat(e.target.value) || 0 } : x
                            )
                          )
                        }
                        className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold">Unit Cost</label>
                      <input
                        type="number"
                        step="0.01"
                        value={(gi.unitCostCents / 100).toFixed(2)}
                        onChange={(e) =>
                          setGrnItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, unitCostCents: toCents(e.target.value) } : x
                            )
                          )
                        }
                        className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold">New MRP</label>
                      <input
                        type="number"
                        step="0.01"
                        value={(gi.mrpCents / 100).toFixed(2)}
                        onChange={(e) => {
                          const c = toCents(e.target.value);
                          setGrnItems((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, mrpCents: c, newSellingPriceCents: c } : x
                            )
                          );
                        }}
                        className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold">Expiry Date</label>
                      <input
                        type="date"
                        value={gi.expiryDate ?? ''}
                        onChange={(e) =>
                          setGrnItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, expiryDate: e.target.value } : x))
                          )
                        }
                        className="w-full px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowGrnModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Submit GRN for Manager Approval
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create PO Modal */}
      {showPoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleCreatePo}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-black text-base">Create Purchase Order</h3>
              <button type="button" onClick={() => setShowPoModal(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <select
              value={poSupplierId}
              onChange={(e) => setPoSupplierId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold"
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
              {poItems.map((pi, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={pi.productId}
                    onChange={(e) =>
                      setPoItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, productId: e.target.value } : x))
                      )
                    }
                    className="col-span-6 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={pi.qty}
                    onChange={(e) =>
                      setPoItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, qty: parseFloat(e.target.value) || 1 } : x))
                      )
                    }
                    className="col-span-3 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={pi.cost}
                    onChange={(e) =>
                      setPoItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, cost: parseFloat(e.target.value) || 0 } : x))
                      )
                    }
                    className="col-span-3 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                products[0] &&
                setPoItems((prev) => [
                  ...prev,
                  { productId: products[0].id, qty: 10, cost: products[0].costCents / 100 },
                ])
              }
              className="text-xs font-bold text-blue-600 cursor-pointer"
            >
              + Add Line Item
            </button>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer"
            >
              Save & Issue Purchase Order
            </button>
          </form>
        </div>
      )}

      {/* Supplier Purchase Return / Debit Note Modal (G-07) */}
      {debitGrn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleSubmitDebitNote}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 border border-rose-300 dark:border-rose-800"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-black text-base text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                <AlertTriangle className="w-5 h-5" /> Return Goods to Supplier ({debitGrn.grnNumber})
              </h3>
              <button type="button" onClick={() => setDebitGrn(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Automatically deducts stock from batch, generates Debit Note, and reduces {debitGrn.supplierName}'s payable balance.
            </p>
            <div className="space-y-2 text-xs">
              {debitGrn.items.map((item) => {
                const avail = Math.max(0, item.receivedQty - (item.returnedQty ?? 0));
                return (
                  <div key={item.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950">
                    <div>
                      <div className="font-bold">{item.name}</div>
                      <div className="text-[10px] text-slate-500">
                        Max Returnable: {avail} @ {formatMoney(item.unitCostCents, sym)}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={avail}
                      value={debitQtys[item.productId] ?? 0}
                      onChange={(e) =>
                        setDebitQtys((prev) => ({
                          ...prev,
                          [item.productId]: Math.min(avail, Math.max(0, parseFloat(e.target.value) || 0)),
                        }))
                      }
                      className="w-20 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-center"
                    />
                  </div>
                );
              })}
            </div>
            <input
              value={debitReason}
              onChange={(e) => setDebitReason(e.target.value)}
              placeholder="Return Reason"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm cursor-pointer"
            >
              Confirm Return & Issue Debit Note
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
