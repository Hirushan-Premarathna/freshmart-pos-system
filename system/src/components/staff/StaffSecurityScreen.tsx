import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BellRing,
  Check,
  Clock,
  Download,
  Shield,
  ShieldAlert,
  Smartphone,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import { ROLE_PERMISSION_PRESETS } from '../../db/seedData';
import { usePos } from '../../context/PosContext';
import { exportRowsToCsv } from '../../lib/exportUtils';
import { formatMoney, simplePinHash, todayIsoDate, uid } from '../../lib/money';
import type { User, UserRole } from '../../types/pos';

export const StaffSecurityScreen: React.FC = () => {
  const { settings, branches, users, activeBranch, activeUser, pushToast } = usePos();
  const sym = settings?.currencySymbol ?? 'Rs.';
  const branchId = activeBranch?.id ?? 'br_main';

  const attendance = useLiveQuery(() => db.attendance.reverse().sortBy('clockInAt'), []) ?? [];
  const auditLogs = useLiveQuery(() => db.auditLogs.reverse().sortBy('createdAt'), []) ?? [];
  const fraudAlerts = useLiveQuery(() => db.fraudAlerts.reverse().sortBy('createdAt'), []) ?? [];
  const remoteApprovals =
    useLiveQuery(() => db.remoteApprovals.reverse().sortBy('createdAt'), []) ?? [];
  const sales = useLiveQuery(() => db.sales.toArray(), []) ?? [];
  const shifts = useLiveQuery(() => db.cashShifts.toArray(), []) ?? [];

  const [tab, setTab] = useState<'staff' | 'kpi' | 'approvals' | 'audit'>('staff');
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [staffForm, setStaffForm] = useState({
    name: '',
    username: '',
    pin: '7777',
    role: 'cashier' as UserRole,
    branchId,
  });
  const [auditSearch, setAuditSearch] = useState('');

  // Employee KPIs (K-03)
  const kpiRows = useMemo(() => {
    return users.map((u) => {
      const userSales = sales.filter((s) => s.cashierId === u.id);
      const revCents = userSales.reduce((s, x) => s + x.grandTotalCents, 0);
      const avgBasket = userSales.length > 0 ? Math.round(revCents / userSales.length) : 0;
      const loyaltyBills = userSales.filter((s) => Boolean(s.customerId)).length;
      const userShifts = shifts.filter((sh) => sh.cashierId === u.id);
      const totalVoids = userShifts.reduce((s, sh) => s + sh.voidCount, 0);
      const netVarianceCents = userShifts.reduce((s, sh) => s + (sh.varianceCents ?? 0), 0);
      return {
        user: u,
        billCount: userSales.length,
        revCents,
        avgBasket,
        loyaltyCapturePct: userSales.length > 0 ? Math.round((loyaltyBills / userSales.length) * 100) : 0,
        totalVoids,
        netVarianceCents,
      };
    });
  }, [users, sales, shifts]);

  const handleClockToggle = async (u: User) => {
    const nowIso = new Date().toISOString();
    if (u.clockedInAt) {
      const openRec = attendance.find((a) => a.userId === u.id && !a.clockOutAt);
      if (openRec) {
        const mins = Math.max(
          1,
          Math.round((Date.now() - new Date(openRec.clockInAt).getTime()) / 60000)
        );
        await db.attendance.update(openRec.id, { clockOutAt: nowIso, durationMinutes: mins });
      }
      await db.users.update(u.id, { clockedInAt: undefined });
      pushToast({ type: 'info', message: `${u.name} clocked OUT.` });
    } else {
      await db.attendance.add({
        id: uid('att'),
        userId: u.id,
        userName: u.name,
        branchId,
        clockInAt: nowIso,
      });
      await db.users.update(u.id, { clockedInAt: nowIso });
      pushToast({ type: 'success', message: `${u.name} clocked IN!` });
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const u: User = {
      id: uid('usr'),
      name: staffForm.name.trim(),
      username: staffForm.username.trim().toLowerCase(),
      pinHash: simplePinHash(staffForm.pin.trim()),
      pinHint: staffForm.pin.trim(),
      role: staffForm.role,
      branchIds: staffForm.role === 'owner' ? ['*'] : [staffForm.branchId],
      active: true,
      permissions: ROLE_PERMISSION_PRESETS[staffForm.role],
    };
    await db.users.add(u);
    setShowAddStaff(false);
    setStaffForm({ name: '', username: '', pin: '7777', role: 'cashier', branchId });
    pushToast({ type: 'success', message: `Created staff account "${u.name}" (PIN: ${u.pinHint}).` });
  };

  const resolveRemote = async (id: string, status: 'approved' | 'denied') => {
    await db.remoteApprovals.update(id, {
      status,
      resolvedBy: activeUser?.name ?? 'Manager',
      resolvedAt: new Date().toISOString(),
    });
    pushToast({
      type: status === 'approved' ? 'success' : 'warning',
      message: `Remote request ${status}.`,
    });
  };

  const pendingApprovals = remoteApprovals.filter((r) => r.status === 'pending');
  const unackFraud = fraudAlerts.filter((f) => !f.acknowledged);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Shield className="w-6 h-6 text-emerald-600" />
            Employees, Attendance, Remote Approvals & Loss Prevention
          </h1>
          <p className="text-xs text-slate-500">
            Role & branch-scoped RBAC · PIN attendance · Cashier KPIs · Real-time fraud alerts & immutable audit trail.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddStaff(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
        >
          <UserPlus className="w-4 h-4" /> Add Employee
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'staff' as const, label: `Staff & Attendance (${users.length})` },
          { id: 'kpi' as const, label: 'Cashier Performance KPIs (K-03)' },
          { id: 'approvals' as const, label: `Remote Approvals (${pendingApprovals.length} Pending)` },
          { id: 'audit' as const, label: `Fraud Alerts (${unackFraud.length}) & Audit Log` },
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

      {/* TAB 1: Staff Directory & Clock In/Out */}
      {tab === 'staff' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3">
            {users.map((u) => (
              <div
                key={u.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-black">
                    {u.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="font-bold text-sm flex items-center gap-2">
                      {u.name}
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                        {u.role.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Branches:{' '}
                      {u.branchIds.includes('*')
                        ? 'All Branches'
                        : u.branchIds
                            .map((id) => branches.find((b) => b.id === id)?.code ?? id)
                            .join(', ')}{' '}
                      · Max Disc: {u.permissions.maxDiscountPercent}% · Neg Stock:{' '}
                      {u.permissions.canSellNegativeStock ? 'Yes' : 'PIN Req'} · Demo PIN:{' '}
                      <code className="font-mono font-bold">{u.pinHint ?? '****'}</code>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleClockToggle(u)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                    u.clockedInAt
                      ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {u.clockedInAt ? 'Clock Out' : 'Clock In'}
                </button>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
            <h3 className="font-black text-sm mb-3 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-600" /> Attendance Timesheet Log
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-[420px] overflow-y-auto">
              {attendance.map((a) => (
                <div key={a.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <div className="font-bold">{a.userName}</div>
                    <div className="text-slate-500">
                      In: {new Date(a.clockInAt).toLocaleTimeString()}
                      {a.clockOutAt ? ` · Out: ${new Date(a.clockOutAt).toLocaleTimeString()}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-bold ${
                      a.clockOutAt ? 'bg-slate-100 text-slate-600' : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {a.durationMinutes ? `${a.durationMinutes} min` : 'On Shift'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Cashier Performance KPIs */}
      {tab === 'kpi' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-slate-50 dark:bg-slate-950 uppercase text-slate-500 font-bold">
              <tr>
                <th className="p-3">Employee</th>
                <th className="p-3 text-right">Bills</th>
                <th className="p-3 text-right">Total Sales</th>
                <th className="p-3 text-right">Avg Basket</th>
                <th className="p-3 text-right">Loyalty Capture</th>
                <th className="p-3 text-right">Voids</th>
                <th className="p-3 text-right">Net Cash Variance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {kpiRows.map((r) => (
                <tr key={r.user.id}>
                  <td className="p-3 font-bold">{r.user.name}</td>
                  <td className="p-3 text-right">{r.billCount}</td>
                  <td className="p-3 text-right font-black">{formatMoney(r.revCents, sym)}</td>
                  <td className="p-3 text-right">{formatMoney(r.avgBasket, sym)}</td>
                  <td className="p-3 text-right font-bold text-blue-600">{r.loyaltyCapturePct}%</td>
                  <td className="p-3 text-right font-bold text-amber-600">{r.totalVoids}</td>
                  <td className={`p-3 text-right font-black ${r.netVarianceCents < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {formatMoney(r.netVarianceCents, sym)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: Remote Manager Approval Queue (K-05) */}
      {tab === 'approvals' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="font-black text-sm flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-blue-600" />
            Remote Manager Mobile / Floor Approval Queue
          </h3>
          {remoteApprovals.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">
              No remote approval requests yet. Switch to Cashier (Dilani, PIN 4444) and try voiding an item or selling negative stock to test!
            </div>
          ) : (
            remoteApprovals.map((req) => (
              <div key={req.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold flex items-center gap-2">
                    {req.summary}
                    <span
                      className={`px-2 py-0.5 rounded uppercase text-[10px] font-extrabold ${
                        req.status === 'pending'
                          ? 'bg-amber-100 text-amber-800'
                          : req.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Requested by {req.requestedByName} · {new Date(req.createdAt).toLocaleString()}
                    {req.resolvedBy ? ` · Resolved by ${req.resolvedBy}` : ''}
                  </div>
                </div>
                {req.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void resolveRemote(req.id, 'approved')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveRemote(req.id, 'denied')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" /> Deny
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: Fraud Alerts & Immutable Security Audit Log */}
      {tab === 'audit' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900 p-5 space-y-3">
            <h3 className="font-black text-sm text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
              <BellRing className="w-4 h-4" /> Real-Time Unusual Transaction & Fraud Alerts ({fraudAlerts.length})
            </h3>
            {fraudAlerts.length === 0 ? (
              <div className="text-xs text-emerald-600 font-semibold">
                ✓ Zero suspicious activity alerts triggered. Active rules monitor voids, high discounts, No-Sale drawer kicks, large cash refunds & cash shortages.
              </div>
            ) : (
              fraudAlerts.map((f) => (
                <div key={f.id} className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-black text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" /> {f.title}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 mt-0.5">{f.details}</div>
                  </div>
                  {!f.acknowledged && (
                    <button
                      type="button"
                      onClick={() => void db.fraudAlerts.update(f.id, { acknowledged: true })}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold cursor-pointer shrink-0"
                    >
                      Acknowledge
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black text-sm">Immutable Security Audit Trail ({auditLogs.length})</h3>
              <div className="flex gap-2">
                <input
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter action, user, entity..."
                  className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    exportRowsToCsv(
                      `security-audit-${todayIsoDate()}.csv`,
                      ['Timestamp', 'User', 'Action', 'Entity', 'Old Value', 'New Value', 'Severity'],
                      auditLogs.map((a) => [
                        a.createdAt,
                        a.userName,
                        a.action,
                        `${a.entityType}:${a.entityId}`,
                        a.oldValue ?? '',
                        a.newValue ?? '',
                        a.severity,
                      ])
                    )
                  }
                  className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              </div>
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 uppercase text-slate-500 font-bold">
                  <tr>
                    <th className="p-2.5">When</th>
                    <th className="p-2.5">Who</th>
                    <th className="p-2.5">Action</th>
                    <th className="p-2.5">Old → New Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {auditLogs
                    .filter((a) =>
                      `${a.userName} ${a.action} ${a.entityId} ${a.newValue ?? ''}`
                        .toLowerCase()
                        .includes(auditSearch.toLowerCase())
                    )
                    .slice(0, 80)
                    .map((a) => (
                      <tr key={a.id}>
                        <td className="p-2.5 text-slate-500">{new Date(a.createdAt).toLocaleString()}</td>
                        <td className="p-2.5 font-bold">{a.userName}</td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                              a.severity === 'critical'
                                ? 'bg-rose-100 text-rose-700'
                                : a.severity === 'warning'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {a.action}
                          </span>
                        </td>
                        <td className="p-2.5 text-slate-600 dark:text-slate-300">
                          {a.oldValue ? `${a.oldValue} → ` : ''}
                          <strong>{a.newValue ?? a.entityId}</strong>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Staff Modal */}
      {showAddStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <form
            onSubmit={handleAddStaff}
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 space-y-3 border border-slate-200 dark:border-slate-800 text-xs"
          >
            <div className="flex justify-between items-center">
              <h3 className="font-black text-base">Create Staff Account & PIN</h3>
              <button type="button" onClick={() => setShowAddStaff(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              placeholder="Employee Full Name *"
              value={staffForm.name}
              onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Username *"
                value={staffForm.username}
                onChange={(e) => setStaffForm({ ...staffForm, username: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                required
                maxLength={6}
                placeholder="4-6 Digit PIN *"
                value={staffForm.pin}
                onChange={(e) => setStaffForm({ ...staffForm, pin: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
              />
            </div>
            <select
              value={staffForm.role}
              onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value as UserRole })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
            >
              <option value="cashier">Cashier (Checkout only, max 3% disc)</option>
              <option value="senior_cashier">Senior Cashier (Void & Neg Stock)</option>
              <option value="manager">Store Manager (Approvals, GRN, Reports)</option>
              <option value="inventory_clerk">Inventory / GRN Clerk</option>
              <option value="accountant">Accountant (Finance & Payables)</option>
              <option value="owner">Store Owner (Full Access)</option>
            </select>
            <select
              value={staffForm.branchId}
              onChange={(e) => setStaffForm({ ...staffForm, branchId: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  Assigned Branch: {b.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 text-white font-extrabold text-sm cursor-pointer"
            >
              Create Employee Account
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
