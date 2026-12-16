import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  CreditCard,
  Minus,
  Plus,
  QrCode,
  Scale,
  ScanLine,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { db } from '../../db/database';
import { posAudio } from '../../lib/audio';
import { findProductByScalePlu, normalizePlu, parseScaleBarcode } from '../../lib/barcode';
import { formatMoney, multiplyPriceByQty, uid } from '../../lib/money';
import { evaluateCartWithPromotions } from '../../lib/promotions';
import { completeSaleTransaction } from '../../services/posEngine';
import type { CartItem, Product, Sale } from '../../types/pos';
import { QrCodeImg } from '../common/CodeRenderers';

export const SelfCheckoutKiosk: React.FC<{ onExit?: () => void }> = ({ onExit }) => {
  const settings = useLiveQuery(() => db.settings.get('default'), []);
  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const counters = useLiveQuery(() => db.counters.toArray(), []) ?? [];
  const users = useLiveQuery(() => db.users.toArray(), []) ?? [];
  const products = useLiveQuery(() => db.products.filter((p) => !p.archived && !p.ageRestricted).toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const promotions = useLiveQuery(() => db.promotions.toArray(), []) ?? [];

  const [step, setStep] = useState<'scan' | 'bag' | 'pay' | 'done'>('scan');
  const [scanInput, setScanInput] = useState('');
  const [rawItems, setRawItems] = useState<CartItem[]>([]);
  const [bagWeightVerified, setBagWeightVerified] = useState(false);
  const [payMethod, setPayMethod] = useState<'lanka_qr' | 'card' | 'koko'>('lanka_qr');
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [helpCalled, setHelpCalled] = useState(false);

  const sym = settings?.currencySymbol ?? 'Rs.';
  const branchId = branches[0]?.id ?? 'br_main';
  const counterId = counters[0]?.id ?? 'cnt_main_1';

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const batchesById = useMemo(() => new Map(batches.map((b) => [b.id, b])), [batches]);

  const evaluated = useMemo(
    () =>
      evaluateCartWithPromotions({
        rawItems,
        promotions,
        productsById,
        batchesById,
        branchId,
        promotionsEnabled: true,
        bottleDepositsEnabled: true,
        billDiscountPercent: 0,
        billDiscountFixedCents: 0,
      }),
    [rawItems, promotions, productsById, batchesById, branchId]
  );

  const addProduct = (p: Product, qtyOverride?: number) => {
    posAudio.playScan();
    setBagWeightVerified(false);
    const isScaleScan = qtyOverride !== undefined;
    const q = qtyOverride ?? (p.isWeighted ? 0.5 : 1);
    setRawItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === p.id && !p.isWeighted && !isScaleScan);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: Math.round((next[idx].qty + q) * 1000) / 1000 };
        return next;
      }
      return [
        {
          id: uid('kci'),
          productId: p.id,
          sku: p.sku,
          name: p.name,
          unit: isScaleScan && p.unit === 'pcs' ? 'kg' : p.unit,
          isWeighted: p.isWeighted || isScaleScan,
          qty: Math.round(q * 1000) / 1000,
          mrpCents: p.mrpCents,
          unitPriceCents: p.sellingPriceCents,
          unitCostCents: p.costCents,
          manualDiscountCents: 0,
          manualDiscountPercent: 0,
          promoDiscountCents: 0,
          taxClass: p.taxClass,
          taxRate: p.taxRate,
          taxAmountCents: 0,
          lineTotalCents: multiplyPriceByQty(p.sellingPriceCents, q),
          bottleDepositCents: p.bottleDepositCents,
        },
        ...prev,
      ];
    });
  };

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = scanInput.trim();
    const q = raw.toLowerCase();
    if (!q) return;

    const scaleParsed = parseScaleBarcode(raw);
    if (scaleParsed.isWeightBarcode) {
      const scaleMatch = findProductByScalePlu(products, scaleParsed.plu);
      if (scaleMatch) {
        const wQty =
          scaleParsed.weightKg ??
          (scaleParsed.embeddedPriceCents && scaleMatch.sellingPriceCents > 0
            ? Math.round((scaleParsed.embeddedPriceCents / scaleMatch.sellingPriceCents) * 1000) / 1000
            : 1);
        addProduct(scaleMatch, wQty);
        setScanInput('');
        return;
      }
    }

    const qNorm = normalizePlu(raw);
    const match = products.find(
      (p) =>
        p.barcodes.some((b) => b.toLowerCase() === q) ||
        p.sku.toLowerCase() === q ||
        (p.plu && (p.plu.toLowerCase() === q || normalizePlu(p.plu) === qNorm)) ||
        p.name.toLowerCase().includes(q)
    );
    if (match) {
      addProduct(match);
      setScanInput('');
    } else {
      posAudio.playWarning();
    }
  };

  const handleCallAttendant = async () => {
    setHelpCalled(true);
    posAudio.playWarning();
    await db.remoteApprovals.add({
      id: uid('sco'),
      branchId,
      requestedById: 'kiosk_1',
      requestedByName: 'Self-Checkout Kiosk #1',
      actionType: 'void_item',
      summary: 'Shopper tapped "Need Help?" at Self-Checkout Kiosk #1',
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
  };

  const handleCompleteKioskPay = async () => {
    const kioskUser = users[0];
    if (!kioskUser || evaluated.items.length === 0) return;
    const sale = await completeSaleTransaction({
      branchId,
      counterId,
      user: kioskUser,
      items: evaluated.items,
      subtotalCents: evaluated.subtotalCents,
      itemDiscountTotalCents: evaluated.itemDiscountTotalCents,
      promoDiscountTotalCents: evaluated.promoDiscountTotalCents,
      billDiscountCents: evaluated.billDiscountCents,
      bottleDepositTotalCents: evaluated.bottleDepositTotalCents,
      taxTotalCents: evaluated.taxTotalCents,
      grandTotalCents: evaluated.grandTotalCents,
      payments: [
        {
          id: uid('kpay'),
          method: payMethod,
          amountCents: evaluated.grandTotalCents,
          reference: `SCO-${Date.now().toString().slice(-5)}`,
        },
      ],
      isOfflineMode: false,
      source: 'kiosk',
    });
    posAudio.playSaleComplete();
    setCompletedSale(sale);
    setStep('done');
  };

  const expectedBagKg = useMemo(
    () =>
      evaluated.items.reduce(
        (sum, it) => sum + (it.isWeighted ? it.qty : it.qty * 0.35),
        0
      ),
    [evaluated.items]
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white flex flex-col">
      {/* Kiosk Top Bar */}
      <div className="bg-emerald-600 text-white px-6 py-4 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3">
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div>
            <h1 className="text-xl font-black tracking-tight">
              {settings?.businessName ?? 'FreshMart'} · Self-Checkout Kiosk
            </h1>
            <p className="text-xs text-emerald-100">Fast 3-Step Self-Service: 1. Scan · 2. Bag · 3. Pay</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleCallAttendant()}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm cursor-pointer transition ${
            helpCalled
              ? 'bg-amber-400 text-slate-950 animate-pulse'
              : 'bg-white text-emerald-800 hover:bg-emerald-50'
          }`}
        >
          <Bell className="w-4 h-4" />
          {helpCalled ? 'Attendant Notified!' : 'Need Help?'}
        </button>
      </div>

      {/* Stepper */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-3 flex justify-center gap-4 text-sm font-bold">
        {[
          { id: 'scan', label: '1. Scan Items' },
          { id: 'bag', label: '2. Bag & Verify Weight' },
          { id: 'pay', label: '3. QR / Tap Pay' },
        ].map((s) => (
          <div
            key={s.id}
            className={`px-4 py-1.5 rounded-full ${
              step === s.id
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
            }`}
          >
            {s.label}
          </div>
        ))}
      </div>

      {/* Step Body */}
      <div className="flex-1 max-w-6xl mx-auto w-full p-6">
        {step === 'scan' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <form onSubmit={handleScanSubmit} className="relative">
                <ScanLine className="w-6 h-6 text-emerald-600 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  autoFocus
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="Scan item barcode or search fresh produce..."
                  className="w-full pl-14 pr-4 py-4 text-lg font-semibold rounded-2xl border-2 border-emerald-500 bg-white dark:bg-slate-900 shadow-sm outline-none"
                />
              </form>
              <div className="text-xs font-bold uppercase text-slate-500">
                Or Tap Fresh Produce & Popular Items
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {products.slice(0, 12).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addProduct(p)}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 hover:shadow-md text-left transition cursor-pointer"
                  >
                    <div className="text-3xl mb-1.5">{p.emoji}</div>
                    <div className="font-bold text-sm line-clamp-1">{p.name}</div>
                    <div className="text-base font-black text-emerald-600 tabular-nums mt-1">
                      {formatMoney(p.sellingPriceCents, sym, 0)}/{p.unit}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between shadow-sm">
              <div>
                <h2 className="font-black text-lg flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <ShoppingBag className="w-5 h-5 text-emerald-600" />
                  Your Basket ({evaluated.items.length})
                </h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
                  {evaluated.items.length === 0 ? (
                    <div className="py-16 text-center text-slate-400 text-sm">
                      Scan your first item to begin!
                    </div>
                  ) : (
                    evaluated.items.map((it) => (
                      <div key={it.id} className="py-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-sm">{it.name}</div>
                          {it.promoLabel && (
                            <div className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                              <Sparkles className="w-3 h-3" /> {it.promoLabel}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setRawItems((prev) =>
                                prev
                                  .map((x) => (x.id === it.id ? { ...x, qty: Math.max(0, x.qty - 1) } : x))
                                  .filter((x) => x.qty > 0)
                              )
                            }
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-bold text-xs w-8 text-center">{it.qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRawItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, qty: x.qty + 1 } : x))
                              )
                            }
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-black text-sm tabular-nums w-20 text-right">
                            {formatMoney(it.lineTotalCents, sym, 0)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setRawItems((prev) => prev.filter((x) => x.id !== it.id))}
                            className="text-rose-500 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex justify-between items-baseline">
                  <span className="font-bold text-slate-500">TOTAL</span>
                  <span className="text-3xl font-black tabular-nums text-emerald-600">
                    {formatMoney(evaluated.grandTotalCents, sym)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={evaluated.items.length === 0}
                  onClick={() => setStep('bag')}
                  className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-lg disabled:opacity-40 cursor-pointer"
                >
                  Continue to Bagging →
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 'bag' && (
          <div className="max-w-xl mx-auto bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-5 shadow-lg">
            <Scale className="w-16 h-16 text-emerald-600 mx-auto" />
            <h2 className="text-2xl font-black">Place All Scanned Items in the Bagging Area</h2>
            <p className="text-sm text-slate-500">
              Security Scale Verification: Expected bag weight ≈{' '}
              <strong className="text-slate-900 dark:text-white">{expectedBagKg.toFixed(2)} kg</strong>
            </p>
            {!bagWeightVerified ? (
              <button
                type="button"
                onClick={() => {
                  posAudio.playPromo();
                  setBagWeightVerified(true);
                }}
                className="w-full py-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-base cursor-pointer"
              >
                Confirm Items Placed on Bagging Scale ({expectedBagKg.toFixed(2)} kg)
              </button>
            ) : (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold flex items-center justify-center gap-2">
                <CheckCircle2 className="w-5 h-5" /> Weight Verified — Ready for Payment!
              </div>
            )}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep('scan')}
                className="px-6 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
              >
                ← Add More
              </button>
              <button
                type="button"
                disabled={!bagWeightVerified}
                onClick={() => setStep('pay')}
                className="flex-1 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base disabled:opacity-40 cursor-pointer"
              >
                Proceed to Pay {formatMoney(evaluated.grandTotalCents, sym)} →
              </button>
            </div>
          </div>
        )}

        {step === 'pay' && (
          <div className="max-w-xl mx-auto bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-5 shadow-lg">
            <h2 className="text-2xl font-black">Select Digital Payment</h2>
            <div className="text-4xl font-black text-emerald-600 tabular-nums">
              {formatMoney(evaluated.grandTotalCents, sym)}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { id: 'lanka_qr' as const, label: 'LankaQR', icon: <QrCode className="w-5 h-5" /> },
                { id: 'card' as const, label: 'Tap Card', icon: <CreditCard className="w-5 h-5" /> },
                { id: 'koko' as const, label: 'Koko BNPL', icon: <Sparkles className="w-5 h-5" /> },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPayMethod(m.id)}
                  className={`p-4 rounded-2xl border-2 flex flex-col items-center gap-1.5 font-bold cursor-pointer ${
                    payMethod === m.id
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
            <div className="flex justify-center py-2">
              <QrCodeImg
                value={`SCO-PAY:${payMethod}:${(evaluated.grandTotalCents / 100).toFixed(2)}`}
                size={180}
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setStep('bag')}
                className="px-6 py-3.5 rounded-2xl border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={() => void handleCompleteKioskPay()}
                className="flex-1 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-lg cursor-pointer"
              >
                Confirm Payment Complete
              </button>
            </div>
          </div>
        )}

        {step === 'done' && completedSale && (
          <div className="max-w-lg mx-auto bg-white dark:bg-slate-900 rounded-3xl border border-emerald-300 p-8 text-center space-y-4 shadow-xl">
            <CheckCircle2 className="w-16 h-16 text-emerald-600 mx-auto" />
            <h2 className="text-3xl font-black">Thank You!</h2>
            <p className="text-slate-500">
              Receipt <strong>{completedSale.invoiceNo}</strong> · Paid{' '}
              <strong>{formatMoney(completedSale.grandTotalCents, sym)}</strong>
            </p>
            <div className="flex justify-center">
              <QrCodeImg value={`RECEIPT:${completedSale.invoiceNo}`} size={160} />
            </div>
            <p className="text-xs text-slate-400">Scan QR to save your digital receipt</p>
            <button
              type="button"
              onClick={() => {
                setRawItems([]);
                setBagWeightVerified(false);
                setCompletedSale(null);
                setHelpCalled(false);
                setStep('scan');
              }}
              className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base cursor-pointer"
            >
              Start New Self-Checkout
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
