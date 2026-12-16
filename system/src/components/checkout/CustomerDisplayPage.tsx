import React, { useEffect, useState } from 'react';
import { CheckCircle2, QrCode, ShoppingBag, Sparkles, Star } from 'lucide-react';
import { loadLatestCfdPayload, subscribeToCfd } from '../../lib/cfdChannel';
import { formatMoney, formatQty } from '../../lib/money';
import type { CfdBroadcastPayload } from '../../types/pos';
import { QrCodeImg } from '../common/CodeRenderers';

const IDLE_BANNERS = [
  { title: 'Fresh Nuwara Eliya Produce Daily!', sub: 'Zero-plastic eco bags available at checkout', bg: 'from-emerald-600 to-teal-700', emoji: '🥬' },
  { title: 'Munchee Cream Cracker — Buy 2 Get 1 FREE!', sub: 'Discount applies automatically at scan', bg: 'from-violet-600 to-indigo-700', emoji: '🍪' },
  { title: 'Pay Faster with LankaQR, Koko & Mintpay', sub: 'Earn 1 Loyalty Point for every Rs. 100 spent', bg: 'from-blue-600 to-cyan-700', emoji: '📱' },
];

export const CustomerDisplayPage: React.FC = () => {
  const [payload, setPayload] = useState<CfdBroadcastPayload | null>(() => loadLatestCfdPayload());
  const [bannerIdx, setBannerIdx] = useState(0);

  useEffect(() => {
    const unsub = subscribeToCfd((data) => setPayload(data));
    const timer = setInterval(() => setBannerIdx((i) => (i + 1) % IDLE_BANNERS.length), 5000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, []);

  const sym = payload?.currencySymbol ?? 'Rs.';
  const banner = IDLE_BANNERS[bannerIdx];

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col p-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 flex items-center justify-center font-black text-xl shadow-lg">
            FM
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight">
              Welcome to {payload?.branchName ?? 'FreshMart Grocery'}!
            </h1>
            <p className="text-xs text-emerald-400 font-semibold">
              Live Customer-Facing Display (Synced Real-Time)
            </p>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-400">Customer</div>
          <div className="font-bold text-lg">{payload?.customerName ?? 'Valued Shopper'}</div>
        </div>
      </div>

      {/* Main Content */}
      {!payload || payload.type === 'idle' ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-6 py-10">
          <div
            className={`w-full max-w-3xl rounded-3xl bg-gradient-to-br ${banner.bg} p-12 text-center shadow-2xl transition-all`}
          >
            <div className="text-7xl mb-4">{banner.emoji}</div>
            <h2 className="text-4xl font-black tracking-tight">{banner.title}</h2>
            <p className="text-lg opacity-90 mt-2">{banner.sub}</p>
          </div>
          <p className="text-slate-400 text-sm">
            Items will appear live here the moment the cashier begins scanning.
          </p>
        </div>
      ) : payload.type === 'sale_complete' ? (
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-6 py-8 items-center max-w-5xl mx-auto w-full">
          <div className="md:col-span-7 space-y-5 text-center md:text-left">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              Payment Complete · {payload.lastInvoiceNo}
            </div>
            <h2 className="text-5xl font-black leading-tight">Thank You for Shopping!</h2>
            {(payload.changeDueCents ?? 0) > 0 && (
              <div className="p-6 rounded-3xl bg-emerald-600 text-white shadow-xl">
                <div className="text-sm font-bold uppercase tracking-widest opacity-90">
                  Your Change Due
                </div>
                <div className="text-6xl font-black tabular-nums mt-1">
                  {formatMoney(payload.changeDueCents ?? 0, sym)}
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-4">
              {payload.savingsCents > 0 && (
                <div className="px-5 py-3 rounded-2xl bg-slate-900 border border-emerald-500/40">
                  <div className="text-xs text-slate-400">You Saved Today</div>
                  <div className="text-2xl font-black text-emerald-400 tabular-nums">
                    {formatMoney(payload.savingsCents, sym)}
                  </div>
                </div>
              )}
              {payload.loyaltyPointsEarned > 0 && (
                <div className="px-5 py-3 rounded-2xl bg-slate-900 border border-amber-500/40">
                  <div className="text-xs text-slate-400">Loyalty Points Earned</div>
                  <div className="text-2xl font-black text-amber-400">
                    +{payload.loyaltyPointsEarned} pts
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="md:col-span-5 bg-white text-slate-900 rounded-3xl p-8 text-center shadow-2xl flex flex-col items-center">
            <QrCode className="w-7 h-7 text-emerald-600 mb-2" />
            <div className="font-black text-xl mb-1">Scan for Digital e-Receipt</div>
            <p className="text-xs text-slate-500 mb-4">Go paperless — save bill to your phone</p>
            <QrCodeImg value={payload.receiptQrPayload ?? payload.lastInvoiceNo ?? 'RECEIPT'} size={210} />
          </div>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 py-5 min-h-0">
          {/* Left: Live Scanned Basket */}
          <div className="lg:col-span-7 bg-slate-900 rounded-3xl border border-slate-800 flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-lg">
                <ShoppingBag className="w-5 h-5 text-emerald-400" />
                Your Basket ({payload.items.length} lines)
              </div>
              <span className="text-xs text-slate-400">Live Itemized Display</span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80 px-6">
              {payload.items.map((it, idx) => (
                <div key={idx} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-bold text-lg">{it.name}</div>
                    <div className="text-sm text-slate-400 tabular-nums">
                      {formatQty(it.qty, it.unit === 'kg', it.unit)} × {formatMoney(it.unitPriceCents, sym)}
                    </div>
                    {it.promoLabel && (
                      <div className="inline-flex items-center gap-1 mt-1 text-xs font-bold text-emerald-400">
                        <Sparkles className="w-3.5 h-3.5" />
                        {it.promoLabel} (-{formatMoney(it.promoDiscountCents, sym)})
                      </div>
                    )}
                  </div>
                  <div className="text-xl font-black tabular-nums shrink-0">
                    {formatMoney(it.lineTotalCents, sym)}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-6 bg-slate-950/90 border-t border-slate-800 space-y-2 tabular-nums">
              {payload.savingsCents > 0 && (
                <div className="flex justify-between text-emerald-400 font-bold text-lg">
                  <span>🎉 You Saved Today</span>
                  <span>-{formatMoney(payload.savingsCents, sym)}</span>
                </div>
              )}
              {payload.loyaltyPointsEarned > 0 && (
                <div className="flex justify-between text-amber-400 font-semibold text-sm">
                  <span className="flex items-center gap-1">
                    <Star className="w-4 h-4" /> Loyalty Points You'll Earn
                  </span>
                  <span>+{payload.loyaltyPointsEarned} pts</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-3 border-t border-slate-800">
                <span className="text-xl font-bold text-slate-300">TOTAL TO PAY</span>
                <span className="text-5xl font-black text-emerald-400">
                  {formatMoney(payload.grandTotalCents, sym)}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Dynamic LankaQR / Promo Panel (§4.2 Blueprint) */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="flex-1 bg-white text-slate-900 rounded-3xl p-7 flex flex-col items-center justify-center text-center shadow-2xl">
              <div className="text-xs font-black tracking-widest uppercase text-emerald-700 bg-emerald-100 px-3 py-1 rounded-full mb-3">
                {payload.qrLabel ?? 'SCAN TO PAY (LankaQR)'}
              </div>
              <QrCodeImg
                value={
                  payload.qrPayload ??
                  `LANKAQR://PAY?amt=${(payload.grandTotalCents / 100).toFixed(2)}`
                }
                size={220}
              />
              <div className="text-3xl font-black tabular-nums mt-4">
                {formatMoney(payload.grandTotalCents, sym)}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Or Tap Visa / Mastercard · Koko · Mintpay · Cash
              </p>
            </div>

            <div className={`rounded-3xl bg-gradient-to-r ${banner.bg} p-5 flex items-center gap-4`}>
              <span className="text-4xl">{banner.emoji}</span>
              <div>
                <div className="font-extrabold text-base">{banner.title}</div>
                <div className="text-xs opacity-90">{banner.sub}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
