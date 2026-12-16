import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CreditCard,
  MessageCircle,
  Plus,
  Search,
  Star,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { formatMoney, toCents, uid } from '../../lib/money';
import { logAudit } from '../../services/posEngine';
import type { Customer, PaymentMethod } from '../../types/pos';
import { QrCodeImg } from '../common/CodeRenderers';

export const CustomersScreen: React.FC = () => {
  const { settings, activeBranch, activeCounter, activeUser, pushToast } = usePos();
  const sym = settings?.currencySymbol ?? 'Rs.';
  const branchId = activeBranch?.id ?? 'br_main';
  const counterId = activeCounter?.id ?? 'cnt_main_1';

  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? [];
  const sales = useLiveQuery(() => db.sales.reverse().sortBy('createdAt'), []) ?? [];
  const creditPayments =
    useLiveQuery(() => db.customerCreditPayments.reverse().sortBy('createdAt'), []) ?? [];

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(customers[0]?.id ?? null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCust, setNewCust] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    taxId: '',
    group: 'regular' as Customer['group'],
    creditLimit: '15000',
  });
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('cash');
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [confirmUnpaidDelete, setConfirmUnpaidDelete] = useState(false);

  const canRemoveCustomer = activeUser?.role === 'owner' || activeUser?.role === 'manager';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => `${c.name} ${c.phone} ${c.group}`.toLowerCase().includes(q));
  }, [customers, search]);

  const activeCustomer = customers.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  const customerSales = useMemo(
    () => (activeCustomer ? sales.filter((s) => s.customerId === activeCustomer.id) : []),
    [sales, activeCustomer]
  );

  const favoriteProducts = useMemo(() => {
    const map = new Map<string, { name: string; qty: number }>();
    for (const s of customerSales) {
      for (const it of s.items) {
        const prev = map.get(it.productId) ?? { name: it.name, qty: 0 };
        prev.qty = Math.round((prev.qty + it.qty) * 100) / 100;
        map.set(it.productId, prev);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.qty - a.qty).slice(0, 5);
  }, [customerSales]);

  const totalReceivablesCents = customers.reduce((s, c) => s + c.creditBalanceCents, 0);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const record: Customer = {
      id: uid('cust'),
      name: newCust.name.trim(),
      phone: newCust.phone.trim(),
      email: newCust.email.trim() || undefined,
      address: newCust.address.trim() || undefined,
      taxId: newCust.taxId.trim() || undefined,
      group: newCust.group,
      preferredReceipt: 'whatsapp',
      loyaltyPoints: 0,
      tier: 'Bronze',
      creditLimitCents: toCents(newCust.creditLimit),
      creditBalanceCents: 0,
      lifetimeSpendCents: 0,
      visitCount: 0,
      createdAt: new Date().toISOString(),
    };
    await db.customers.add(record);
    setSelectedId(record.id);
    setShowAddModal(false);
    setNewCust({ name: '', phone: '', email: '', address: '', taxId: '', group: 'regular', creditLimit: '15000' });
    pushToast({ type: 'success', message: `Customer "${record.name}" registered!` });
  };

  const handleRecordCreditSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer || !activeUser) return;
    const amt = toCents(settleAmount);
    if (amt <= 0 || amt > activeCustomer.creditBalanceCents) {
      pushToast({ type: 'error', message: 'Enter a valid amount up to the customer balance.' });
      return;
    }

    const openShift = await db.cashShifts
      .where('branchId')
      .equals(branchId)
      .filter((s) => s.status === 'open' && s.counterId === counterId)
      .first();

    await db.transaction('rw', [db.customers, db.customerCreditPayments, db.cashShifts], async () => {
      await db.customers.update(activeCustomer.id, {
        creditBalanceCents: Math.max(0, activeCustomer.creditBalanceCents - amt),
      });
      await db.customerCreditPayments.add({
        id: uid('ccp'),
        customerId: activeCustomer.id,
        customerName: activeCustomer.name,
        branchId,
        shiftId: openShift?.id,
        amountCents: amt,
        method: settleMethod,
        receivedBy: activeUser.name,
        createdAt: new Date().toISOString(),
      });
      if (openShift && settleMethod === 'cash') {
        await db.cashShifts.update(openShift.id, {
          cashCreditCollectionsCents: openShift.cashCreditCollectionsCents + amt,
          expectedCashCents: openShift.expectedCashCents + amt,
        });
      }
    });

    setSettleAmount('');
    pushToast({
      type: 'success',
      message: `Collected ${formatMoney(amt, sym)} from ${activeCustomer.name}!`,
    });
  };

  const handleConfirmDeleteCustomer = async () => {
    if (!deleteTarget || !activeUser || !canRemoveCustomer) return;
    if (deleteTarget.creditBalanceCents > 0 && !confirmUnpaidDelete) {
      pushToast({
        type: 'warning',
        message: 'Please confirm removing a customer with an unpaid store credit balance.',
      });
      return;
    }

    const removed = deleteTarget;
    await db.customers.delete(removed.id);
    await logAudit({
      branchId,
      counterId,
      userId: activeUser.id,
      userName: activeUser.name,
      action: 'CUSTOMER_REMOVED',
      entityType: 'customer',
      entityId: removed.id,
      oldValue: `${removed.name} (${removed.phone}) · Credit: ${formatMoney(removed.creditBalanceCents, sym)}`,
      newValue: 'Removed from customer directory',
      severity: removed.creditBalanceCents > 0 ? 'warning' : 'info',
    });

    const nextCustomer = customers.find((c) => c.id !== removed.id);
    setSelectedId(nextCustomer?.id ?? null);
    setDeleteTarget(null);
    setConfirmUnpaidDelete(false);
    pushToast({
      type: 'info',
      message: `Removed customer "${removed.name}". Past receipts remain preserved in sales reports.`,
    });
  };

  const sendWhatsAppStatement = (c: Customer) => {
    const msg = [
      `*${settings?.businessName} — Account Statement*`,
      `Customer: ${c.name}`,
      `Outstanding Credit Balance: *${formatMoney(c.creditBalanceCents, sym)}*`,
      `Credit Limit: ${formatMoney(c.creditLimitCents, sym)}`,
      `Loyalty Points: ⭐ ${c.loyaltyPoints} pts (${c.tier})`,
      `Thank you for your valued business!`,
    ].join('\n');
    const cleanPhone = c.phone.replace(/\D/g, '');
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-blue-600" />
            Customers, Loyalty Rewards & Store Credit Receivables
          </h1>
          <p className="text-xs text-slate-500">
            Total Store Credit Receivables: <strong className="text-amber-600">{formatMoney(totalReceivablesCents, sym)}</strong> across {customers.length} shoppers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Register Customer
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left List */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer by name or phone..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
            />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {filtered.map((c) => (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(c.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(c.id);
                  }
                }}
                className={`group w-full p-3 text-left rounded-xl transition cursor-pointer flex items-center justify-between gap-2 ${
                  activeCustomer?.id === c.id
                    ? 'bg-blue-50 dark:bg-blue-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm flex items-center gap-1.5 flex-wrap">
                    <span className="truncate">{c.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold shrink-0">
                      {c.tier}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {c.phone} · ⭐ {c.loyaltyPoints} pts · {c.visitCount} visits
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right tabular-nums">
                    {c.creditBalanceCents > 0 ? (
                      <div className="text-xs font-black text-amber-600">
                        Owes {formatMoney(c.creditBalanceCents, sym, 0)}
                      </div>
                    ) : (
                      <div className="text-xs font-bold text-emerald-600">Clear</div>
                    )}
                    <div className="text-[10px] text-slate-400">
                      LTV {formatMoney(c.lifetimeSpendCents, sym, 0)}
                    </div>
                  </div>
                  {canRemoveCustomer && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmUnpaidDelete(false);
                        setDeleteTarget(c);
                      }}
                      title={`Remove ${c.name}`}
                      aria-label={`Remove ${c.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {filtered.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-400">
                No customers found.
              </div>
            )}
          </div>
        </div>

        {/* Right Customer 360 Profile */}
        <div className="lg:col-span-7 space-y-4">
          {activeCustomer ? (
            <>
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-black">{activeCustomer.name}</h2>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                      {activeCustomer.tier} Member
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    📞 {activeCustomer.phone} {activeCustomer.email ? `· ✉️ ${activeCustomer.email}` : ''}
                  </div>
                  {activeCustomer.address && (
                    <div className="text-xs text-slate-500">📍 {activeCustomer.address}</div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => sendWhatsAppStatement(activeCustomer)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Balance Statement
                    </button>
                    {canRemoveCustomer && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmUnpaidDelete(false);
                          setDeleteTarget(activeCustomer);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove Customer
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-center">
                  <QrCodeImg value={`LOYALTY:${activeCustomer.phone}`} size={86} />
                  <div className="text-[10px] font-bold text-slate-400 mt-1">Loyalty QR Card</div>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Lifetime Spend</div>
                  <div className="text-lg font-black">{formatMoney(activeCustomer.lifetimeSpendCents, sym, 0)}</div>
                </div>
                <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Avg Basket</div>
                  <div className="text-lg font-black">
                    {formatMoney(
                      activeCustomer.visitCount > 0
                        ? Math.round(activeCustomer.lifetimeSpendCents / activeCustomer.visitCount)
                        : 0,
                      sym,
                      0
                    )}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Star className="w-3 h-3 text-amber-500" /> Loyalty Points
                  </div>
                  <div className="text-lg font-black text-amber-600">{activeCustomer.loyaltyPoints} pts</div>
                </div>
                <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Store Credit Owed</div>
                  <div className="text-lg font-black text-rose-600">
                    {formatMoney(activeCustomer.creditBalanceCents, sym, 0)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Limit: {formatMoney(activeCustomer.creditLimitCents, sym, 0)}
                  </div>
                </div>
              </div>

              {/* Store Credit Settlement Box (E-04) */}
              {activeCustomer.creditBalanceCents > 0 && (
                <form
                  onSubmit={handleRecordCreditSettlement}
                  className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 flex flex-wrap items-end gap-3"
                >
                  <div className="flex-1 min-w-[160px]">
                    <label className="block text-xs font-bold text-amber-900 dark:text-amber-200 mb-1">
                      Collect Receivable Payment ({sym})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      max={(activeCustomer.creditBalanceCents / 100).toFixed(2)}
                      required
                      value={settleAmount}
                      onChange={(e) => setSettleAmount(e.target.value)}
                      placeholder={`Up to ${(activeCustomer.creditBalanceCents / 100).toFixed(2)}`}
                      className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white dark:bg-slate-900 text-sm font-bold"
                    />
                  </div>
                  <select
                    value={settleMethod}
                    onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
                    className="px-3 py-2 rounded-xl border border-amber-300 bg-white dark:bg-slate-900 text-xs font-bold"
                  >
                    <option value="cash">Cash (Adds to Shift Drawer)</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="card">Card</option>
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
                  >
                    <CreditCard className="w-4 h-4" /> Settle Credit
                  </button>
                </form>
              )}

              {/* Top Bought Items & Purchase History (E-02) */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                {favoriteProducts.length > 0 && (
                  <div>
                    <div className="text-xs font-bold uppercase text-slate-500 mb-2">
                      Frequently Purchased Items
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {favoriteProducts.map((fp) => (
                        <span
                          key={fp.name}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
                        >
                          {fp.name} ({fp.qty})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-xs font-bold uppercase text-slate-500 mb-2">
                    Purchase History ({customerSales.length} Receipts)
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-56 overflow-y-auto">
                    {customerSales.map((s) => (
                      <div key={s.id} className="py-2 flex items-center justify-between">
                        <div>
                          <div className="font-mono font-bold">{s.invoiceNo}</div>
                          <div className="text-slate-500">
                            {new Date(s.createdAt).toLocaleString()} · {s.items.length} items
                          </div>
                        </div>
                        <div className="text-right tabular-nums">
                          <div className="font-black">{formatMoney(s.grandTotalCents, sym)}</div>
                          <div className="text-[10px] text-amber-600">+{s.loyaltyPointsEarned} pts</div>
                        </div>
                      </div>
                    ))}
                    {customerSales.length === 0 && (
                      <div className="py-4 text-slate-400">No sales history yet.</div>
                    )}
                  </div>
                </div>

                {creditPayments.filter((p) => p.customerId === activeCustomer.id).length > 0 && (
                  <div>
                    <div className="text-xs font-bold uppercase text-slate-500 mb-2">
                      Credit Settlements Received
                    </div>
                    <div className="space-y-1 text-xs">
                      {creditPayments
                        .filter((p) => p.customerId === activeCustomer.id)
                        .map((p) => (
                          <div key={p.id} className="flex justify-between py-1">
                            <span>
                              {new Date(p.createdAt).toLocaleString()} ({p.method})
                            </span>
                            <span className="font-bold text-emerald-600 tabular-nums">
                              +{formatMoney(p.amountCents, sym)}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-12 text-center text-slate-400">
              Select a customer to view insights.
            </div>
          )}
        </div>
      </div>

      {/* Remove Customer Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => {
            setDeleteTarget(null);
            setConfirmUnpaidDelete(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-base text-slate-900 dark:text-white">
                    Remove Customer?
                  </h3>
                  <p className="text-xs text-slate-500">
                    {deleteTarget.name} · {deleteTarget.phone}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setConfirmUnpaidDelete(false);
                }}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Loyalty Points</span>
                <strong className="text-amber-600">{deleteTarget.loyaltyPoints} pts ({deleteTarget.tier})</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Lifetime Spend / Visits</span>
                <strong>
                  {formatMoney(deleteTarget.lifetimeSpendCents, sym, 0)} ({deleteTarget.visitCount} visits)
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Store Credit Owed</span>
                <strong className={deleteTarget.creditBalanceCents > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                  {formatMoney(deleteTarget.creditBalanceCents, sym)}
                </strong>
              </div>
            </div>

            {deleteTarget.creditBalanceCents > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 space-y-2 text-xs">
                <div className="flex items-start gap-2 font-bold text-rose-800 dark:text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    Warning: This customer still owes{' '}
                    <strong>{formatMoney(deleteTarget.creditBalanceCents, sym)}</strong> in Store Credit!
                  </span>
                </div>
                <label className="flex items-center gap-2 text-rose-900 dark:text-rose-200 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmUnpaidDelete}
                    onChange={(e) => setConfirmUnpaidDelete(e.target.checked)}
                    className="w-4 h-4 accent-rose-600 cursor-pointer"
                  />
                  <span>I confirm removing this customer despite the unpaid credit balance.</span>
                </label>
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              Removing this profile removes them from the customer list &amp; checkout lookup. Existing billed receipts remain safely preserved in Sales &amp; P&amp;L reports.
            </p>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setConfirmUnpaidDelete(false);
                }}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteTarget.creditBalanceCents > 0 && !confirmUnpaidDelete}
                onClick={() => void handleConfirmDeleteCustomer()}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-extrabold text-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove Customer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleAddCustomer}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-3 border border-slate-200 dark:border-slate-800"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-black text-base flex items-center gap-1.5">
                <UserCheck className="w-5 h-5 text-emerald-600" /> Register New Customer
              </h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              placeholder="Full Name / Company *"
              value={newCust.name}
              onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <input
              required
              placeholder="Mobile Number (Primary Key) *"
              value={newCust.phone}
              onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <input
              placeholder="Email (Optional)"
              value={newCust.email}
              onChange={(e) => setNewCust({ ...newCust, email: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <input
              placeholder="Address"
              value={newCust.address}
              onChange={(e) => setNewCust({ ...newCust, address: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newCust.group}
                onChange={(e) => setNewCust({ ...newCust, group: e.target.value as Customer['group'] })}
                className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold"
              >
                <option value="regular">Regular Shopper</option>
                <option value="vip">VIP Member</option>
                <option value="wholesale">Wholesale / B2B</option>
                <option value="staff">Staff</option>
              </select>
              <input
                type="number"
                placeholder="Credit Limit"
                value={newCust.creditLimit}
                onChange={(e) => setNewCust({ ...newCust, creditLimit: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer"
            >
              Save Customer
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
