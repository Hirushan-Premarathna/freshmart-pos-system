import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Brain,
  ExternalLink,
  Globe,
  Megaphone,
  MonitorPlay,
  QrCode,
  Send,
  ShoppingCart,
  Sparkles,
  Tablet,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { daysUntil, formatMoney, multiplyPriceByQty, toCents, uid } from '../../lib/money';
import { summarizeProductStock } from '../../services/posEngine';
import type { CartItem, GroceryOrder, HeldCart, ScheduledPricePush } from '../../types/pos';
import { QrCodeImg } from '../common/CodeRenderers';

export const OmnichannelScreen: React.FC = () => {
  const { settings, branches, activeBranch, activeCounter, activeUser, loadIntoCheckout, pushToast } =
    usePos();
  const branchId = activeBranch?.id ?? 'br_main';
  const counterId = activeCounter?.id ?? 'cnt_main_1';
  const sym = settings?.currencySymbol ?? 'Rs.';

  const products = useLiveQuery(() => db.products.filter((p) => !p.archived).toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const sales = useLiveQuery(() => db.sales.toArray(), []) ?? [];
  const pricePushes =
    useLiveQuery(() => db.scheduledPricePushes.reverse().sortBy('createdAt'), []) ?? [];

  const [tab, setTab] = useState<'kiosk' | 'qbuster' | 'storefront' | 'ai' | 'headoffice'>('kiosk');

  // Queue-Buster Pre-Scan State (O-02)
  const [qbItems, setQbItems] = useState<CartItem[]>([]);
  const [qbTicket, setQbTicket] = useState<HeldCart | null>(null);

  // Click & Collect Storefront State (O-03)
  const [sfName, setSfName] = useState('Tharindu Perera');
  const [sfPhone, setSfPhone] = useState('0778899001');
  const [sfType, setSfType] = useState<'pickup' | 'delivery'>('pickup');
  const [sfCart, setSfCart] = useState<Record<string, number>>({});

  // Head Office Scheduled Price Push State (O-05)
  const [pushTitle, setPushTitle] = useState('Weekend Fresh Produce Special');
  const [pushProdId, setPushProdId] = useState('prod_mango');
  const [pushNewPrice, setPushNewPrice] = useState('520');

  // AI Demand Forecasting & Waste Optimizer (O-04)
  const aiInsights = useMemo(() => {
    const soldMap = new Map<string, number>();
    for (const s of sales) {
      for (const it of s.items) {
        soldMap.set(it.productId, (soldMap.get(it.productId) ?? 0) + it.qty);
      }
    }
    const forecasts = products
      .filter((p) => !p.isService)
      .map((p) => {
        const stock = summarizeProductStock(batches, p.id, branchId).totalStock;
        const totalSold = soldMap.get(p.id) ?? 0;
        const dailyVelocity = Math.max(0.4, Math.round((totalSold / 7) * 10) / 10);
        const weekendSpikeFactor = 1.35;
        const daysOfCover = stock > 0 ? Math.round((stock / dailyVelocity) * 10) / 10 : 0;
        const recommendedPoQty = Math.max(
          0,
          Math.ceil(dailyVelocity * 10 * weekendSpikeFactor - stock)
        );
        return { product: p, stock, dailyVelocity, daysOfCover, recommendedPoQty };
      })
      .sort((a, b) => a.daysOfCover - b.daysOfCover)
      .slice(0, 8);

    const wasteRecommendations = batches
      .filter((b) => b.branchId === branchId && b.qtyOnHand > 0 && b.expiryDate)
      .map((b) => {
        const left = daysUntil(b.expiryDate) ?? 99;
        const p = products.find((x) => x.id === b.productId);
        const recMarkdown = left <= 3 ? 40 : left <= 7 ? 25 : left <= 14 ? 15 : 0;
        return { batch: b, product: p, daysLeft: left, recMarkdown };
      })
      .filter((x) => x.product && x.daysLeft >= 0 && x.recMarkdown > 0);

    return { forecasts, wasteRecommendations };
  }, [products, batches, branchId, sales]);

  const handleGenerateQueueBusterTicket = async () => {
    if (qbItems.length === 0 || !activeUser) return;
    const code = `QBUST-${Math.floor(1000 + Math.random() * 9000)}`;
    const held: HeldCart = {
      id: uid('qb'),
      branchId,
      counterId,
      label: `Queue-Buster Pre-Scan (${qbItems.length} items)`,
      ticketCode: code,
      items: qbItems,
      billDiscountCents: 0,
      billDiscountPercent: 0,
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
      isQueueBuster: true,
    };
    await db.heldCarts.add(held);
    setQbTicket(held);
    setQbItems([]);
    pushToast({
      type: 'success',
      message: `Generated Queue-Buster Ticket ${code}! Scan it at Main POS Counter to load instantly.`,
    });
  };

  const handleSubmitStorefrontOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = Object.entries(sfCart)
      .filter(([, q]) => q > 0)
      .map(([pid, qty]) => {
        const p = products.find((x) => x.id === pid)!;
        return {
          productId: p.id,
          name: p.name,
          qty,
          unitPriceCents: p.sellingPriceCents,
          lineTotalCents: multiplyPriceByQty(p.sellingPriceCents, qty),
        };
      });
    if (lines.length === 0) return;

    const order: GroceryOrder = {
      id: uid('ord'),
      orderNo: `WEB-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
      branchId,
      channel: 'web_click_collect',
      fulfillmentType: sfType,
      customerName: sfName.trim(),
      customerPhone: sfPhone.trim(),
      status: 'new',
      items: lines,
      totalCents: lines.reduce((s, i) => s + i.lineTotalCents, 0),
      paid: false,
      createdAt: new Date().toISOString(),
    };
    await db.orders.add(order);
    setSfCart({});
    pushToast({
      type: 'success',
      message: `Click & Collect Order ${order.orderNo} submitted to POS Order Tracker!`,
    });
  };

  const handleApplyHeadOfficePush = async (e: React.FormEvent, applyNow: boolean) => {
    e.preventDefault();
    if (!activeUser) return;
    const prod = products.find((p) => p.id === pushProdId);
    const nextCents = toCents(pushNewPrice);
    if (!prod || nextCents <= 0) return;

    const push: ScheduledPricePush = {
      id: uid('hop'),
      title: pushTitle.trim() || 'Head-Office Price Push',
      branchIds: ['*'],
      effectiveAt: new Date().toISOString(),
      status: applyNow ? 'applied' : 'scheduled',
      changes: [
        {
          productId: prod.id,
          productName: prod.name,
          oldPriceCents: prod.sellingPriceCents,
          newPriceCents: nextCents,
        },
      ],
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
    };
    await db.scheduledPricePushes.add(push);

    if (applyNow) {
      await db.products.update(prod.id, { sellingPriceCents: nextCents, mrpCents: nextCents });
      const prodBatches = await db.batches.where('productId').equals(prod.id).toArray();
      for (const b of prodBatches) {
        await db.batches.update(b.id, { sellingPriceCents: nextCents, mrpCents: nextCents });
      }
      pushToast({
        type: 'success',
        message: `Pushed new price ${formatMoney(nextCents, sym)} for "${prod.name}" across all ${branches.length} branches! Shelf-tag reprint flagged.`,
      });
    } else {
      pushToast({ type: 'info', message: `Scheduled Head-Office price campaign "${push.title}".` });
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Globe className="w-6 h-6 text-emerald-600" />
          Self-Checkout, Queue-Buster, Click & Collect & AI Extensions
        </h1>
        <p className="text-xs text-slate-500">
          Module O Supermarket-Scale Innovations: SCO Kiosk · mPOS Pre-Scan QR · Storefront Orders · AI Forecasting · Head-Office Price Push.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'kiosk' as const, label: 'SCO Kiosk & CFD Launchers (O-01)' },
          { id: 'qbuster' as const, label: 'Queue-Busting Pre-Scan (O-02)' },
          { id: 'storefront' as const, label: 'Click & Collect Storefront (O-03)' },
          { id: 'ai' as const, label: 'AI Demand & Waste Optimizer (O-04)' },
          { id: 'headoffice' as const, label: 'Head-Office Price Push (O-05)' },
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

      {/* TAB 1: Launchers */}
      {tab === 'kiosk' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center">
              <Tablet className="w-6 h-6" />
            </div>
            <h3 className="font-black text-lg">Self-Checkout (SCO) Kiosk Mode (O-01)</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Converts any touchscreen terminal into a big-button 3-step self-service checkout lane (1. Scan → 2. Bagging Weight Check → 3. LankaQR / Tap Pay) with a discreet "Need Help?" attendant call alert.
            </p>
            <button
              type="button"
              onClick={() => window.open('/kiosk', '_blank')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs cursor-pointer"
            >
              Launch Self-Checkout Kiosk (`/kiosk`) <ExternalLink className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-950 text-blue-600 flex items-center justify-center">
              <MonitorPlay className="w-6 h-6" />
            </div>
            <h3 className="font-black text-lg">Live Customer-Facing Display (CFD) (C-16)</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Open on a second counter monitor or tablet. Syncs in real time (&lt;10ms) with the POS Checkout screen — showing itemized scans, promo savings, loyalty points, dynamic LankaQR payment code, and paperless receipt QR!
            </p>
            <button
              type="button"
              onClick={() => window.open('/cfd', 'freshmart_cfd', 'width=1100,height=680')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs cursor-pointer"
            >
              Launch Customer Display (`/cfd`) <ExternalLink className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: Queue-Buster Mobile Pre-Scan (O-02) */}
      {tab === 'qbuster' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-black text-sm flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-600" /> Walk the Queue · Pre-Scan Shopper Basket
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {products.slice(0, 9).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    setQbItems((prev) => [
                      ...prev,
                      {
                        id: uid('qbi'),
                        productId: p.id,
                        sku: p.sku,
                        name: p.name,
                        unit: p.unit,
                        isWeighted: p.isWeighted,
                        qty: 1,
                        mrpCents: p.mrpCents,
                        unitPriceCents: p.sellingPriceCents,
                        unitCostCents: p.costCents,
                        manualDiscountCents: 0,
                        manualDiscountPercent: 0,
                        promoDiscountCents: 0,
                        taxClass: p.taxClass,
                        taxRate: p.taxRate,
                        taxAmountCents: 0,
                        lineTotalCents: p.sellingPriceCents,
                      },
                    ])
                  }
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 text-left text-xs cursor-pointer"
                >
                  <span className="text-lg mr-1">{p.emoji}</span>
                  <div className="font-bold truncate">{p.name}</div>
                  <div className="text-emerald-600 font-black tabular-nums">
                    {formatMoney(p.sellingPriceCents, sym, 0)}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="font-black text-sm">Pre-Scanned Items ({qbItems.length})</h3>
            {qbItems.length > 0 && (
              <div className="space-y-1 text-xs max-h-40 overflow-y-auto">
                {qbItems.map((i) => (
                  <div key={i.id} className="flex justify-between">
                    <span>{i.name}</span>
                    <span className="font-bold tabular-nums">{formatMoney(i.lineTotalCents, sym)}</span>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              disabled={qbItems.length === 0}
              onClick={() => void handleGenerateQueueBusterTicket()}
              className="w-full py-3 rounded-xl bg-emerald-600 text-white font-extrabold text-xs disabled:opacity-40 cursor-pointer"
            >
              Generate Suspended Cart QR Ticket
            </button>

            {qbTicket && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-emerald-400 text-center space-y-2">
                <div className="font-mono font-black text-lg text-emerald-700">{qbTicket.ticketCode}</div>
                <div className="flex justify-center">
                  <QrCodeImg value={qbTicket.ticketCode} size={140} />
                </div>
                <p className="text-[11px] text-slate-500">
                  Scan or type <code>{qbTicket.ticketCode}</code> into Main POS Search Bar, or click below:
                </p>
                <button
                  type="button"
                  onClick={() => {
                    loadIntoCheckout({
                      items: qbTicket.items,
                      label: `Loaded Queue-Buster Ticket ${qbTicket.ticketCode} into Checkout!`,
                    });
                    void db.heldCarts.delete(qbTicket.id);
                    setQbTicket(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
                >
                  Load Instantly at POS Counter →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Click & Collect Mini Storefront (O-03) */}
      {tab === 'storefront' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-3">
            {products.slice(0, 9).map((p) => {
              const qty = sfCart[p.id] ?? 0;
              return (
                <div
                  key={p.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="text-2xl mb-1">{p.emoji}</div>
                    <div className="font-bold">{p.name}</div>
                    <div className="text-emerald-600 font-black mt-1 tabular-nums">
                      {formatMoney(p.sellingPriceCents, sym)} / {p.unit}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSfCart((prev) => ({ ...prev, [p.id]: (prev[p.id] ?? 0) + 1 }))}
                    className="w-full py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold cursor-pointer"
                  >
                    {qty > 0 ? `In Basket (${qty}) · +1` : '+ Add to Order'}
                  </button>
                </div>
              );
            })}
          </div>
          <form
            onSubmit={handleSubmitStorefrontOrder}
            className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs h-fit"
          >
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <ShoppingCart className="w-4 h-4 text-emerald-600" /> Neighborhood Click & Collect
            </h3>
            <input
              required
              value={sfName}
              onChange={(e) => setSfName(e.target.value)}
              placeholder="Shopper Name"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              required
              value={sfPhone}
              onChange={(e) => setSfPhone(e.target.value)}
              placeholder="WhatsApp / Mobile"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={sfType}
              onChange={(e) => setSfType(e.target.value as 'pickup' | 'delivery')}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
            >
              <option value="pickup">Curbside Store Pickup</option>
              <option value="delivery">Local Neighborhood Delivery</option>
            </select>
            <button
              type="submit"
              disabled={Object.values(sfCart).every((q) => q === 0)}
              className="w-full py-3 rounded-xl bg-emerald-600 text-white font-extrabold text-sm disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Send className="w-4 h-4" /> Submit Order to POS Tracker
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: AI Demand Forecasting & Expiry Waste Optimizer (O-04) */}
      {tab === 'ai' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Brain className="w-4 h-4 text-violet-600" /> AI 10-Day Demand Forecast (Weekend +35% Spike)
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {aiInsights.forecasts.map((f) => (
                <div key={f.product.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">
                      {f.product.emoji} {f.product.name}
                    </div>
                    <div className="text-slate-500">
                      Stock: {f.stock} · Velocity: {f.dailyVelocity}/day · Cover: <strong>{f.daysOfCover}d</strong>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 font-black">
                    Suggest PO: +{f.recommendedPoQty} {f.product.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-600" /> AI Perishable Waste Prevention Markdowns
            </h3>
            {aiInsights.wasteRecommendations.map((w) => (
              <div key={w.batch.id} className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{w.product?.name}</div>
                  <div className="text-slate-500">
                    Expires in <strong>{w.daysLeft} days</strong> · Qty {w.batch.qtyOnHand}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await db.batches.update(w.batch.id, { clearanceDiscountPercent: w.recMarkdown });
                    pushToast({
                      type: 'success',
                      message: `Applied AI-recommended ${w.recMarkdown}% clearance markdown on ${w.product?.name}!`,
                    });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer shrink-0"
                >
                  Apply -{w.recMarkdown}% Now
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: Centralized Head-Office Price & Promo Push (O-05) */}
      {tab === 'headoffice' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          <form
            onSubmit={(e) => void handleApplyHeadOfficePush(e, true)}
            className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-blue-600" /> Push Price Update Across All Branches
            </h3>
            <input
              required
              value={pushTitle}
              onChange={(e) => setPushTitle(e.target.value)}
              placeholder="Campaign Title"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={pushProdId}
              onChange={(e) => setPushProdId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Current: {formatMoney(p.sellingPriceCents, sym, 0)})
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              value={pushNewPrice}
              onChange={(e) => setPushNewPrice(e.target.value)}
              placeholder={`New Branch Price (${sym})`}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-black"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold cursor-pointer"
            >
              Push Live to All {branches.length} Branches Now
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
            <h3 className="font-black text-sm">Head-Office Price Push History ({pricePushes.length})</h3>
            {pricePushes.length === 0 ? (
              <div className="text-slate-400 py-8 text-center">No centralized price pushes sent yet.</div>
            ) : (
              pricePushes.map((pp) => (
                <div key={pp.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex justify-between">
                  <div>
                    <div className="font-bold">{pp.title}</div>
                    <div className="text-slate-500">
                      {pp.changes.map((c) => `${c.productName}: ${formatMoney(c.oldPriceCents, sym, 0)} → ${formatMoney(c.newPriceCents, sym, 0)}`).join(', ')}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 h-fit rounded bg-emerald-100 text-emerald-700 font-bold uppercase text-[10px]">
                    {pp.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
