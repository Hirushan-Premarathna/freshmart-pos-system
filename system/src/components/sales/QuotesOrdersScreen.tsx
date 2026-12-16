import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  FileDown,
  FileText,
  Package,
  Plus,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { exportTableToPdf } from '../../lib/exportUtils';
import { addDaysIso, formatMoney, multiplyPriceByQty, toCents, todayIsoDate, uid } from '../../lib/money';
import type { CartItem, GroceryOrder, Promotion, Quotation } from '../../types/pos';

export const QuotesOrdersScreen: React.FC<{ initialTab?: 'quotes' | 'orders' | 'promos' }> = ({
  initialTab = 'quotes',
}) => {
  const { settings, activeBranch, activeUser, loadIntoCheckout, pushToast } = usePos();
  const branchId = activeBranch?.id ?? 'br_main';
  const sym = settings?.currencySymbol ?? 'Rs.';

  const products = useLiveQuery(() => db.products.filter((p) => !p.archived).toArray(), []) ?? [];
  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? [];
  const quotations =
    useLiveQuery(
      () => db.quotations.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];
  const orders =
    useLiveQuery(
      () => db.orders.where('branchId').equals(branchId).reverse().sortBy('createdAt'),
      [branchId]
    ) ?? [];
  const promotions = useLiveQuery(() => db.promotions.toArray(), []) ?? [];

  const [tab, setTab] = useState<'quotes' | 'orders' | 'promos'>(initialTab);
  const [showNewQuote, setShowNewQuote] = useState(false);
  const [qtCustomerId, setQtCustomerId] = useState(customers[0]?.id ?? '');
  const [qtItems, setQtItems] = useState<{ productId: string; qty: number }[]>([]);
  const [qtNotes, setQtNotes] = useState('');

  const [showNewOrder, setShowNewOrder] = useState(false);
  const [ordName, setOrdName] = useState('');
  const [ordPhone, setOrdPhone] = useState('');
  const [ordChannel, setOrdChannel] = useState<GroceryOrder['channel']>('whatsapp');
  const [ordFulfillment, setOrdFulfillment] = useState<GroceryOrder['fulfillmentType']>('delivery');
  const [ordAddress, setOrdAddress] = useState('');
  const [ordProdId, setOrdProdId] = useState('prod_anchor_400');
  const [ordQty, setOrdQty] = useState('2');

  // New Promo Modal
  const [showNewPromo, setShowNewPromo] = useState(false);
  const [promoForm, setPromoForm] = useState({
    name: '',
    type: 'coupon' as Promotion['type'],
    couponCode: 'SAVE15',
    discountPercent: '15',
    productId: 'prod_munchee',
    buyQty: '2',
    getQty: '1',
    description: '',
  });

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser || qtItems.length === 0) return;
    const cust = customers.find((c) => c.id === qtCustomerId);
    const items: CartItem[] = qtItems.map((qi) => {
      const p = products.find((x) => x.id === qi.productId)!;
      const lineTotalCents = multiplyPriceByQty(p.sellingPriceCents, qi.qty);
      return {
        id: uid('qti'),
        productId: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        isWeighted: p.isWeighted,
        qty: qi.qty,
        mrpCents: p.mrpCents,
        unitPriceCents: p.sellingPriceCents,
        unitCostCents: p.costCents,
        manualDiscountCents: 0,
        manualDiscountPercent: 0,
        promoDiscountCents: 0,
        taxClass: p.taxClass,
        taxRate: p.taxRate,
        taxAmountCents: p.taxRate > 0 ? Math.round((lineTotalCents * p.taxRate) / (100 + p.taxRate)) : 0,
        lineTotalCents,
      };
    });
    const total = items.reduce((s, i) => s + i.lineTotalCents, 0);
    const quote: Quotation = {
      id: uid('qt'),
      quoteNo: `QT-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
      branchId,
      customerId: cust?.id,
      customerName: cust?.name ?? 'Corporate Buyer',
      customerPhone: cust?.phone,
      validUntil: addDaysIso(todayIsoDate(), 14),
      status: 'open',
      items,
      subtotalCents: total,
      discountCents: 0,
      taxCents: items.reduce((s, i) => s + i.taxAmountCents, 0),
      grandTotalCents: total,
      notes: qtNotes.trim() || undefined,
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
    };
    await db.quotations.add(quote);
    setShowNewQuote(false);
    setQtItems([]);
    pushToast({ type: 'success', message: `Quotation ${quote.quoteNo} created!` });
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === ordProdId);
    if (!prod || !ordName.trim()) return;
    const qty = Math.max(1, parseFloat(ordQty) || 1);
    const lineTotalCents = multiplyPriceByQty(prod.sellingPriceCents, qty);
    const order: GroceryOrder = {
      id: uid('ord'),
      orderNo: `ORD-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
      branchId,
      channel: ordChannel,
      fulfillmentType: ordFulfillment,
      customerName: ordName.trim(),
      customerPhone: ordPhone.trim(),
      deliveryAddress: ordAddress.trim() || undefined,
      status: 'new',
      items: [{ productId: prod.id, name: prod.name, qty, unitPriceCents: prod.sellingPriceCents, lineTotalCents }],
      totalCents: lineTotalCents,
      paid: false,
      createdAt: new Date().toISOString(),
    };
    await db.orders.add(order);
    setShowNewOrder(false);
    setOrdName('');
    setOrdPhone('');
    pushToast({ type: 'success', message: `Order ${order.orderNo} created in fulfillment queue!` });
  };

  const advanceOrderStatus = async (ord: GroceryOrder) => {
    const flow: GroceryOrder['status'][] =
      ord.fulfillmentType === 'delivery'
        ? ['new', 'packing', 'out_for_delivery', 'completed']
        : ['new', 'packing', 'ready', 'completed'];
    const idx = flow.indexOf(ord.status);
    const next = flow[Math.min(flow.length - 1, idx + 1)];
    await db.orders.update(ord.id, { status: next });
    pushToast({ type: 'info', message: `${ord.orderNo} moved to "${next.replace(/_/g, ' ')}".` });
  };

  const handleSendOrderToCheckout = (ord: GroceryOrder) => {
    const cartItems: CartItem[] = ord.items.map((oi) => {
      const p = products.find((x) => x.id === oi.productId);
      return {
        id: uid('ci'),
        productId: oi.productId,
        sku: p?.sku ?? 'ORD',
        name: oi.name,
        unit: p?.unit ?? 'pcs',
        isWeighted: p?.isWeighted ?? false,
        qty: oi.qty,
        mrpCents: p?.mrpCents ?? oi.unitPriceCents,
        unitPriceCents: oi.unitPriceCents,
        unitCostCents: p?.costCents ?? 0,
        manualDiscountCents: 0,
        manualDiscountPercent: 0,
        promoDiscountCents: 0,
        taxClass: p?.taxClass ?? 'inclusive',
        taxRate: p?.taxRate ?? 0,
        taxAmountCents: 0,
        lineTotalCents: oi.lineTotalCents,
      };
    });
    loadIntoCheckout({
      items: cartItems,
      customerId: ord.customerId,
      source: 'order',
      sourceRefId: ord.id,
      label: `Loaded Order ${ord.orderNo} (${ord.customerName}) for checkout payment`,
    });
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const promo: Promotion = {
      id: uid('prm'),
      name: promoForm.name.trim(),
      type: promoForm.type,
      active: true,
      couponCode: promoForm.type === 'coupon' ? promoForm.couponCode.toUpperCase() : undefined,
      productIds: promoForm.type === 'bogo' ? [promoForm.productId] : undefined,
      buyQty: promoForm.type === 'bogo' ? parseInt(promoForm.buyQty, 10) || 2 : undefined,
      getQty: promoForm.type === 'bogo' ? parseInt(promoForm.getQty, 10) || 1 : undefined,
      discountPercent: promoForm.type !== 'bogo' ? parseFloat(promoForm.discountPercent) || 10 : undefined,
      description: promoForm.description.trim() || promoForm.name.trim(),
    };
    await db.promotions.add(promo);
    setShowNewPromo(false);
    pushToast({ type: 'success', message: `Promotion "${promo.name}" activated!` });
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-emerald-600" />
            Quotations, Fulfillment Orders & Auto-Promotions
          </h1>
          <p className="text-xs text-slate-500">
            1-click Quote-to-Invoice conversion · WhatsApp/Pickup order tracking · Automated BOGO, Combos & Coupons.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setQtItems(products[0] ? [{ productId: products[0].id, qty: 2 }] : []);
              setShowNewQuote(true);
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> New Quote
          </button>
          <button
            type="button"
            onClick={() => setShowNewOrder(true)}
            className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
          >
            <Truck className="w-3.5 h-3.5" /> New Order
          </button>
          <button
            type="button"
            onClick={() => setShowNewPromo(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1"
          >
            <Sparkles className="w-3.5 h-3.5" /> New Promo Rule
          </button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'quotes' as const, label: `Quotations (${quotations.length})` },
          { id: 'orders' as const, label: `Delivery & Pickup Orders (${orders.length})` },
          { id: 'promos' as const, label: `Automated Promotions (${promotions.length})` },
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

      {/* QUOTATIONS (C-14) */}
      {tab === 'quotes' && (
        <div className="space-y-3">
          {quotations.map((q) => (
            <div
              key={q.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  <span className="font-mono font-black text-sm">{q.quoteNo}</span>
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                      q.status === 'converted'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-blue-100 text-blue-700'
                    }`}
                  >
                    {q.status}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {q.customerName} · Valid until {q.validUntil} · {q.items.length} line(s)
                  {q.convertedInvoiceNo ? ` · Converted -> ${q.convertedInvoiceNo}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-black text-base tabular-nums mr-2">
                  {formatMoney(q.grandTotalCents, sym)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    exportTableToPdf({
                      filename: `${q.quoteNo}.pdf`,
                      businessName: settings?.businessName ?? 'FreshMart',
                      title: `Price Quotation — ${q.quoteNo}`,
                      subtitle: `Customer: ${q.customerName} · Valid Until: ${q.validUntil}`,
                      headers: ['Item', 'Qty', 'Unit Price', 'Line Total'],
                      rows: q.items.map((i) => [
                        i.name,
                        i.qty,
                        formatMoney(i.unitPriceCents, sym),
                        formatMoney(i.lineTotalCents, sym),
                      ]),
                      footerSummary: [`Quoted Total: ${formatMoney(q.grandTotalCents, sym)}`],
                    })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <FileDown className="w-3.5 h-3.5" /> PDF
                </button>
                {q.status === 'open' && (
                  <button
                    type="button"
                    onClick={() =>
                      loadIntoCheckout({
                        items: q.items,
                        customerId: q.customerId,
                        source: 'quote',
                        sourceRefId: q.id,
                        label: `Converted Quotation ${q.quoteNo} to POS Checkout!`,
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1"
                  >
                    1-Click Convert to Invoice <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ORDERS FULFILLMENT PIPELINE (C-15) */}
      {tab === 'orders' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {orders.map((ord) => (
            <div
              key={ord.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-emerald-600" />
                    <span className="font-mono font-black text-sm">{ord.orderNo}</span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      {ord.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {ord.customerName} ({ord.customerPhone}) ·{' '}
                    <span className="uppercase font-semibold">{ord.channel.replace(/_/g, ' ')}</span> ·{' '}
                    {ord.fulfillmentType}
                  </div>
                  {ord.deliveryAddress && (
                    <div className="text-[11px] text-slate-400">📍 {ord.deliveryAddress}</div>
                  )}
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-black text-base">{formatMoney(ord.totalCents, sym)}</div>
                  <span
                    className={`text-[10px] font-bold ${ord.paid ? 'text-emerald-600' : 'text-amber-600'}`}
                  >
                    {ord.paid ? `Paid (${ord.invoiceNo})` : 'Payment Pending'}
                  </span>
                </div>
              </div>
              <div className="text-xs bg-slate-50 dark:bg-slate-950 p-2.5 rounded-xl space-y-0.5">
                {ord.items.map((i, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>
                      {i.name} × {i.qty}
                    </span>
                    <span className="font-bold tabular-nums">{formatMoney(i.lineTotalCents, sym)}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between items-center gap-2 pt-1">
                {ord.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => void advanceOrderStatus(ord)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Advance Status →
                  </button>
                )}
                {!ord.paid && (
                  <button
                    type="button"
                    onClick={() => handleSendOrderToCheckout(ord)}
                    className="ml-auto px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Bill at POS Checkout
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* AUTOMATED GROCERY PROMOTIONS ENGINE (C-04) */}
      {tab === 'promos' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {promotions.map((p) => (
            <div
              key={p.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-start justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-emerald-600" />
                  <span className="font-extrabold text-sm">{p.name}</span>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-violet-100 text-violet-700">
                    {p.type.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{p.description}</p>
                {p.couponCode && (
                  <div className="inline-block font-mono text-xs font-black px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    Code: {p.couponCode}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => void db.promotions.update(p.id, { active: !p.active })}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer shrink-0 ${
                  p.active
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {p.active ? 'ACTIVE' : 'PAUSED'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* New Quote Modal */}
      {showNewQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleCreateQuote}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-3 border border-slate-200 dark:border-slate-800 text-xs"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-black text-base">Create B2B / Bulk Price Quotation</h3>
              <button type="button" onClick={() => setShowNewQuote(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <select
              value={qtCustomerId}
              onChange={(e) => setQtCustomerId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {qtItems.map((qi, idx) => (
              <div key={idx} className="flex gap-2">
                <select
                  value={qi.productId}
                  onChange={(e) =>
                    setQtItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, productId: e.target.value } : x))
                    )
                  }
                  className="flex-1 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatMoney(p.sellingPriceCents, sym, 0)})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  value={qi.qty}
                  onChange={(e) =>
                    setQtItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, qty: parseFloat(e.target.value) || 1 } : x))
                    )
                  }
                  className="w-20 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                products[0] && setQtItems((prev) => [...prev, { productId: products[0].id, qty: 1 }])
              }
              className="font-bold text-blue-600 cursor-pointer"
            >
              + Add Product
            </button>
            <input
              placeholder="Quotation Notes"
              value={qtNotes}
              onChange={(e) => setQtNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 text-white font-extrabold text-sm cursor-pointer"
            >
              Save Quotation
            </button>
          </form>
        </div>
      )}

      {/* New Order Modal */}
      {showNewOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleCreateOrder}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-3 border border-slate-200 dark:border-slate-800 text-xs"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-black text-base">New Pickup / Delivery Order</h3>
              <button type="button" onClick={() => setShowNewOrder(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              placeholder="Customer Name *"
              value={ordName}
              onChange={(e) => setOrdName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              required
              placeholder="Phone *"
              value={ordPhone}
              onChange={(e) => setOrdPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={ordChannel}
                onChange={(e) => setOrdChannel(e.target.value as GroceryOrder['channel'])}
                className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              >
                <option value="whatsapp">WhatsApp Order</option>
                <option value="web_click_collect">Web Click & Collect</option>
                <option value="phone">Phone Order</option>
              </select>
              <select
                value={ordFulfillment}
                onChange={(e) => setOrdFulfillment(e.target.value as GroceryOrder['fulfillmentType'])}
                className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              >
                <option value="delivery">Local Delivery</option>
                <option value="pickup">Curbside Pickup</option>
              </select>
            </div>
            <input
              placeholder="Delivery Address (if delivery)"
              value={ordAddress}
              onChange={(e) => setOrdAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="flex gap-2">
              <select
                value={ordProdId}
                onChange={(e) => setOrdProdId(e.target.value)}
                className="flex-1 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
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
                value={ordQty}
                onChange={(e) => setOrdQty(e.target.value)}
                className="w-20 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-blue-600 text-white font-extrabold text-sm cursor-pointer"
            >
              Add to Fulfillment Queue
            </button>
          </form>
        </div>
      )}

      {/* New Promo Rule Modal */}
      {showNewPromo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleCreatePromo}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-3 border border-slate-200 dark:border-slate-800 text-xs"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-black text-base">Create Automated Promotion</h3>
              <button type="button" onClick={() => setShowNewPromo(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              placeholder="Promotion Name *"
              value={promoForm.name}
              onChange={(e) => setPromoForm({ ...promoForm, name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={promoForm.type}
              onChange={(e) => setPromoForm({ ...promoForm, type: e.target.value as Promotion['type'] })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
            >
              <option value="coupon">Promo Coupon Code (% Off)</option>
              <option value="bogo">Buy X Get Y Free (BOGO)</option>
              <option value="happy_hour">Happy Hour Markdown (%)</option>
            </select>
            {promoForm.type === 'coupon' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Coupon Code"
                  value={promoForm.couponCode}
                  onChange={(e) => setPromoForm({ ...promoForm, couponCode: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold uppercase"
                />
                <input
                  type="number"
                  placeholder="Discount %"
                  value={promoForm.discountPercent}
                  onChange={(e) => setPromoForm({ ...promoForm, discountPercent: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            )}
            {promoForm.type === 'bogo' && (
              <div className="space-y-2">
                <select
                  value={promoForm.productId}
                  onChange={(e) => setPromoForm({ ...promoForm, productId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    placeholder="Buy Qty"
                    value={promoForm.buyQty}
                    onChange={(e) => setPromoForm({ ...promoForm, buyQty: e.target.value })}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    placeholder="Get Free Qty"
                    value={promoForm.getQty}
                    onChange={(e) => setPromoForm({ ...promoForm, getQty: e.target.value })}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            )}
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 text-white font-extrabold text-sm cursor-pointer"
            >
              Activate Promotion
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
