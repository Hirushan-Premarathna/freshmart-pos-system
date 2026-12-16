import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Building2, ExternalLink, MessageCircle, Plus, Truck, X } from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { formatMoney, uid } from '../../lib/money';
import type { Supplier } from '../../types/pos';

export const SuppliersScreen: React.FC = () => {
  const { settings, setActiveSection, pushToast } = usePos();
  const sym = settings?.currencySymbol ?? 'Rs.';
  const suppliers = useLiveQuery(() => db.suppliers.toArray(), []) ?? [];
  const grns = useLiveQuery(() => db.grns.toArray(), []) ?? [];

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    whatsapp: '',
    email: '',
    address: '',
    bankDetails: '',
    creditDays: '30',
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const s: Supplier = {
      id: uid('sup'),
      name: form.name.trim(),
      contactPerson: form.contactPerson.trim(),
      phone: form.phone.trim(),
      whatsapp: form.whatsapp.trim() || form.phone.trim(),
      email: form.email.trim() || undefined,
      address: form.address.trim() || undefined,
      bankDetails: form.bankDetails.trim() || undefined,
      creditDays: parseInt(form.creditDays, 10) || 15,
      payableBalanceCents: 0,
      creditNoteBalanceCents: 0,
      active: true,
      createdAt: new Date().toISOString(),
    };
    await db.suppliers.add(s);
    setShowAdd(false);
    setForm({ name: '', contactPerson: '', phone: '', whatsapp: '', email: '', address: '', bankDetails: '', creditDays: '30' });
    pushToast({ type: 'success', message: `Added supplier "${s.name}".` });
  };

  const totalPayablesCents = suppliers.reduce((sum, s) => sum + s.payableBalanceCents, 0);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Truck className="w-6 h-6 text-emerald-600" />
            Supplier Directory & Trade Terms
          </h1>
          <p className="text-xs text-slate-500">
            Total Store Payables Owed: <strong className="text-rose-600">{formatMoney(totalPayablesCents, sym)}</strong>
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('payables')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold cursor-pointer"
          >
            <ExternalLink className="w-4 h-4 text-blue-600" /> Open Payables & Aging
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Supplier
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {suppliers.map((s) => {
          const unpaidGrnCount = grns.filter(
            (g) => g.supplierId === s.id && g.status === 'approved' && g.paymentStatus !== 'paid'
          ).length;
          return (
            <div
              key={s.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-slate-900 dark:text-white">{s.name}</h3>
                    <div className="text-xs text-slate-500">
                      Rep: {s.contactPerson} · Terms: <strong>Net-{s.creditDays} Days</strong>
                    </div>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Payable Owed</div>
                  <div className={`text-lg font-black ${s.payableBalanceCents > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {formatMoney(s.payableBalanceCents, sym)}
                  </div>
                  {s.creditNoteBalanceCents > 0 && (
                    <div className="text-[10px] font-bold text-emerald-600">
                      Credit Note: {formatMoney(s.creditNoteBalanceCents, sym)}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1 bg-slate-50 dark:bg-slate-950 rounded-xl p-3">
                <div>📞 {s.phone} {s.email ? `· ✉️ ${s.email}` : ''}</div>
                {s.bankDetails && <div>🏦 {s.bankDetails}</div>}
                {s.address && <div>📍 {s.address}</div>}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-semibold text-slate-500">
                  {unpaidGrnCount} Unpaid Approved GRN{unpaidGrnCount === 1 ? '' : 's'}
                </span>
                <div className="flex gap-2">
                  {s.whatsapp && (
                    <a
                      href={`https://wa.me/${s.whatsapp.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-bold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveSection('payables')}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    Pay / Ledger
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleSave}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-3 border border-slate-200 dark:border-slate-800"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-black text-base">Add Grocery Supplier</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              placeholder="Supplier Company Name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <input
              required
              placeholder="Sales Rep / Contact Person *"
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Phone *"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="number"
                placeholder="Credit Days (e.g. 30)"
                value={form.creditDays}
                onChange={(e) => setForm({ ...form, creditDays: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <input
              placeholder="Bank Details (Bank · A/C #)"
              value={form.bankDetails}
              onChange={(e) => setForm({ ...form, bankDetails: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer"
            >
              Save Supplier
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
