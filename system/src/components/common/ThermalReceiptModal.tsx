import React, { useState } from 'react';
import { CheckCircle2, Gift, Mail, MessageCircle, Printer, QrCode, Smartphone, X } from 'lucide-react';
import type { Branch, BusinessSettings, LanguageCode, Sale } from '../../types/pos';
import { formatMoney, formatQty } from '../../lib/money';
import { t } from '../../lib/i18n';
import { BarcodeSvg, QrCodeImg } from './CodeRenderers';

interface ThermalReceiptModalProps {
  sale: Sale;
  settings: BusinessSettings;
  branch?: Branch;
  language: LanguageCode;
  onClose: () => void;
  onSentNotification?: (msg: string) => void;
}

export const ThermalReceiptModal: React.FC<ThermalReceiptModalProps> = ({
  sale,
  settings,
  branch,
  language,
  onClose,
  onSentNotification,
}) => {
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const [giftMode, setGiftMode] = useState(false);
  const [showDigitalQr, setShowDigitalQr] = useState(true);

  const sym = settings.currencySymbol;
  const totalSavings = sale.itemDiscountTotalCents + sale.promoDiscountTotalCents + sale.billDiscountCents;

  const digitalReceiptPayload = JSON.stringify({
    store: settings.businessName,
    inv: sale.invoiceNo,
    date: sale.createdAt,
    total: formatMoney(sale.grandTotalCents, sym),
    items: sale.items.length,
  });

  const handleWhatsAppShare = () => {
    const lines = [
      `*${settings.businessName}*`,
      `Receipt: *${sale.invoiceNo}*`,
      `Date: ${new Date(sale.createdAt).toLocaleString()}`,
      `------------------------`,
      ...sale.items.map(
        (i) =>
          `• ${i.name} (${formatQty(i.qty, i.unit === 'kg', i.unit)}) — ${formatMoney(i.lineTotalCents, sym)}`
      ),
      `------------------------`,
      totalSavings > 0 ? `You Saved: ${formatMoney(totalSavings, sym)}` : '',
      `*TOTAL PAID: ${formatMoney(sale.grandTotalCents, sym)}*`,
      sale.loyaltyPointsEarned > 0 ? `Loyalty Points Earned: +${sale.loyaltyPointsEarned} pts` : '',
      settings.receiptFooter,
    ]
      .filter(Boolean)
      .join('\n');

    window.open(`https://wa.me/?text=${encodeURIComponent(lines)}`, '_blank', 'noopener,noreferrer');
    onSentNotification?.('Opened WhatsApp digital receipt share!');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full overflow-hidden my-auto">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-slate-900 dark:text-white">
              Receipt · {sale.invoiceNo}
            </h3>
            {sale.isOfflineCreated && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                Offline Safe
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPaperWidth('80mm')}
                className={`px-2.5 py-1.5 ${
                  paperWidth === '80mm'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                80mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth('58mm')}
                className={`px-2.5 py-1.5 ${
                  paperWidth === '58mm'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                58mm
              </button>
            </div>
            <button
              type="button"
              onClick={() => setGiftMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                giftMode
                  ? 'bg-purple-600 text-white border-purple-600'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Gift className="w-3.5 h-3.5" />
              Gift Receipt
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Big Change Due Banner if Cash Change > 0 */}
        {sale.changeCents > 0 && (
          <div className="no-print bg-emerald-600 text-white px-6 py-4 text-center">
            <div className="text-xs font-bold tracking-widest uppercase opacity-90">
              {t(language, 'changeDue')}
            </div>
            <div className="text-4xl font-black tabular-nums mt-0.5">
              {formatMoney(sale.changeCents, sym)}
            </div>
          </div>
        )}

        {/* Receipt Body + Digital Controls */}
        <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5 max-h-[72vh] overflow-y-auto">
          {/* Authentic Thermal Paper Preview */}
          <div className="md:col-span-7 flex justify-center">
            <div
              className={`print-area bg-white text-slate-900 border border-slate-200 shadow-sm rounded-lg p-4 font-mono text-[11px] leading-relaxed ${
                paperWidth === '80mm' ? 'w-[310px]' : 'w-[240px]'
              }`}
            >
              <div className="text-center border-b border-dashed border-slate-400 pb-2.5 mb-2.5">
                <div className="font-black text-base tracking-tight">{settings.businessName}</div>
                <div className="text-[10px] text-slate-600">{branch?.name ?? settings.tagline}</div>
                <div className="text-[10px] text-slate-600">{branch?.address ?? settings.address}</div>
                <div className="text-[10px] text-slate-600">
                  Tel: {branch?.phone ?? settings.phone} · {settings.taxRegistrationId}
                </div>
                {giftMode && (
                  <div className="mt-1.5 inline-block px-2 py-0.5 bg-slate-900 text-white font-bold text-[10px] rounded">
                    GIFT RECEIPT (NO PRICES)
                  </div>
                )}
              </div>

              <div className="text-[10px] space-y-0.5 border-b border-dashed border-slate-400 pb-2 mb-2">
                <div className="flex justify-between">
                  <span>Invoice:</span>
                  <span className="font-bold">{sale.invoiceNo}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span>{new Date(sale.createdAt).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Cashier:</span>
                  <span>{sale.cashierName}</span>
                </div>
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span>{sale.customerName ?? 'Walk-in'}</span>
                </div>
              </div>

              <div className="border-b border-dashed border-slate-400 pb-2 mb-2 space-y-1.5">
                <div className="flex justify-between font-bold text-[10px] uppercase">
                  <span>Item</span>
                  {!giftMode && <span>Amount</span>}
                </div>
                {sale.items.map((item) => (
                  <div key={item.id}>
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold truncate">{item.name}</span>
                      {!giftMode && (
                        <span className="tabular-nums font-semibold shrink-0">
                          {formatMoney(item.lineTotalCents, sym)}
                        </span>
                      )}
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-600">
                      <span>
                        {formatQty(item.qty, item.unit === 'kg', item.unit)}
                        {!giftMode && ` × ${formatMoney(item.unitPriceCents, sym)}`}
                      </span>
                      {!giftMode && item.discountCents > 0 && (
                        <span className="text-emerald-700 font-semibold">
                          -{formatMoney(item.discountCents, sym)}
                        </span>
                      )}
                    </div>
                    {item.promoLabel && (
                      <div className="text-[9.5px] text-emerald-700">{item.promoLabel}</div>
                    )}
                  </div>
                ))}
              </div>

              {!giftMode && (
                <>
                  <div className="space-y-0.5 text-[11px] border-b border-dashed border-slate-400 pb-2 mb-2 tabular-nums">
                    <div className="flex justify-between">
                      <span>{t(language, 'subtotal')}:</span>
                      <span>{formatMoney(sale.subtotalCents, sym)}</span>
                    </div>
                    {totalSavings > 0 && (
                      <div className="flex justify-between font-bold text-emerald-700">
                        <span>{t(language, 'youSaved')}:</span>
                        <span>-{formatMoney(totalSavings, sym)}</span>
                      </div>
                    )}
                    {sale.bottleDepositTotalCents > 0 && (
                      <div className="flex justify-between">
                        <span>{t(language, 'bottleDeposit')}:</span>
                        <span>{formatMoney(sale.bottleDepositTotalCents, sym)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-[10px] text-slate-600">
                      <span>{t(language, 'taxIncluded')}:</span>
                      <span>{formatMoney(sale.taxTotalCents, sym)}</span>
                    </div>
                    <div className="flex justify-between font-black text-sm pt-1 border-t border-slate-300 mt-1">
                      <span>TOTAL:</span>
                      <span>{formatMoney(sale.grandTotalCents, sym)}</span>
                    </div>
                  </div>

                  <div className="text-[10px] space-y-0.5 border-b border-dashed border-slate-400 pb-2 mb-2 tabular-nums">
                    {sale.payments.map((p) => (
                      <div key={p.id} className="flex justify-between">
                        <span className="uppercase">{p.method.replace('_', ' ')}:</span>
                        <span>{formatMoney(p.tenderedCents ?? p.amountCents, sym)}</span>
                      </div>
                    ))}
                    {sale.changeCents > 0 && (
                      <div className="flex justify-between font-bold">
                        <span>CHANGE:</span>
                        <span>{formatMoney(sale.changeCents, sym)}</span>
                      </div>
                    )}
                  </div>
                </>
              )}

              {sale.loyaltyPointsEarned > 0 && (
                <div className="text-center text-[10px] font-bold bg-slate-100 rounded py-1 mb-2">
                  ⭐ Earned +{sale.loyaltyPointsEarned} Loyalty Points!
                </div>
              )}

              {/* Return Scan Barcode */}
              <div className="flex flex-col items-center pt-1">
                <BarcodeSvg value={sale.invoiceNo} height={32} width={1.2} />
                <div className="text-[9.5px] text-slate-600 text-center mt-1">
                  {branch?.receiptFooter ?? settings.receiptFooter}
                </div>
                <div className="text-[9.5px] font-bold text-center mt-0.5">
                  {t(language, 'receiptThankYou')}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Print & Eco-Friendly Paperless Digital Receipt Actions */}
          <div className="no-print md:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  window.print();
                  onSentNotification?.('Thermal receipt sent to printer!');
                }}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm transition cursor-pointer"
              >
                <Printer className="w-5 h-5" />
                Print Thermal Receipt
              </button>

              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold transition cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                Send via WhatsApp
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onSentNotification?.(`SMS digital receipt queued for ${sale.customerName ?? 'shopper'}.`)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold cursor-pointer"
                >
                  <Smartphone className="w-4 h-4 text-blue-600" />
                  SMS
                </button>
                <button
                  type="button"
                  onClick={() => onSentNotification?.(`Email receipt sent for ${sale.invoiceNo}.`)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-indigo-600" />
                  Email
                </button>
              </div>
            </div>

            {/* Scannable Paperless QR */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50 dark:bg-slate-950 text-center">
              <button
                type="button"
                onClick={() => setShowDigitalQr((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 mb-2"
              >
                <QrCode className="w-4 h-4 text-emerald-600" />
                Scan for Paperless e-Receipt
              </button>
              {showDigitalQr && (
                <div className="flex flex-col items-center">
                  <QrCodeImg value={digitalReceiptPayload} size={132} />
                  <p className="text-[11px] text-slate-500 mt-2">
                    Shopper scans QR with phone camera to save digital bill.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white font-semibold hover:bg-slate-800 cursor-pointer"
            >
              Done · Next Customer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
