import React, { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Cloud, ShieldAlert, Smartphone, X, XCircle } from 'lucide-react';
import { db } from '../../db/database';
import { simplePinHash, uid } from '../../lib/money';
import {
  getRemoteApprovalStatusFromSupabase,
  isOwnerCloudReady,
  loadOwnerCloudConfig,
  pushRemoteApprovalToSupabase,
} from '../../lib/ownerCloudSync';
import type { RemoteApprovalRequest, User } from '../../types/pos';

interface ManagerPinModalProps {
  title: string;
  description: string;
  actionType: RemoteApprovalRequest['actionType'];
  branchId: string;
  currentUser: User;
  users: User[];
  onApproved: (approverName: string) => void;
  onCancel: () => void;
}

export const ManagerPinModal: React.FC<ManagerPinModalProps> = ({
  title,
  description,
  actionType,
  branchId,
  currentUser,
  users,
  onApproved,
  onCancel,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [remoteId, setRemoteId] = useState<string | null>(null);
  const [cloudPushed, setCloudPushed] = useState<boolean>(false);
  const [deniedBy, setDeniedBy] = useState<string | null>(null);
  const resolvedOnceRef = useRef(false);

  const cloudCfg = loadOwnerCloudConfig();
  const cloudLive = isOwnerCloudReady(cloudCfg);

  // Watch local Dexie record (supports instant approval from local /owner tab or Staff & Security)
  const localRemoteRec = useLiveQuery(
    () => (remoteId ? db.remoteApprovals.get(remoteId) : undefined),
    [remoteId]
  );

  useEffect(() => {
    if (!localRemoteRec || resolvedOnceRef.current) return;
    if (localRemoteRec.status === 'approved') {
      resolvedOnceRef.current = true;
      onApproved(localRemoteRec.resolvedBy || 'Owner / Manager (Remote)');
    } else if (localRemoteRec.status === 'denied') {
      setDeniedBy(localRemoteRec.resolvedBy || 'Owner / Manager');
    }
  }, [localRemoteRec, onApproved]);

  // Poll Supabase every 2.5s when waiting for real remote Owner approval from mobile phone
  useEffect(() => {
    if (!remoteId || !cloudLive) return;
    let active = true;
    const interval = window.setInterval(() => {
      if (!active || resolvedOnceRef.current) return;
      void (async () => {
        const res = await getRemoteApprovalStatusFromSupabase(cloudCfg, remoteId);
        if (!active || !res || res.status === 'pending') return;
        await db.remoteApprovals.update(remoteId, {
          status: res.status,
          resolvedBy: res.resolvedBy,
          resolvedAt: res.resolvedAt ?? new Date().toISOString(),
        });
        if (res.status === 'approved' && !resolvedOnceRef.current) {
          resolvedOnceRef.current = true;
          onApproved(res.resolvedBy || 'Owner (Mobile Remote)');
        } else if (res.status === 'denied') {
          setDeniedBy(res.resolvedBy || 'Owner (Mobile Remote)');
        }
      })();
    }, 2500);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [remoteId, cloudLive, cloudCfg, onApproved]);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const hashed = simplePinHash(pin.trim());
    const manager = users.find(
      (u) => u.active && (u.role === 'owner' || u.role === 'manager') && u.pinHash === hashed
    );
    if (!manager) {
      setError('Invalid Manager/Owner PIN. (Demo Manager PIN: 2222 or Owner PIN: 1111)');
      return;
    }
    onApproved(manager.name);
  };

  const handleRequestRemote = async () => {
    const id = uid('rap');
    const createdAt = new Date().toISOString();
    const req: RemoteApprovalRequest = {
      id,
      branchId,
      requestedById: currentUser.id,
      requestedByName: currentUser.name,
      actionType,
      summary: `${title}: ${description}`,
      status: 'pending',
      createdAt,
    };
    await db.remoteApprovals.add(req);
    setDeniedBy(null);
    setRemoteId(id);

    if (cloudLive) {
      try {
        await pushRemoteApprovalToSupabase(cloudCfg, req);
        setCloudPushed(true);
      } catch {
        setCloudPushed(false);
      }
    }
  };

  const handleSimulateRemoteApprove = async () => {
    if (!remoteId) return;
    resolvedOnceRef.current = true;
    await db.remoteApprovals.update(remoteId, {
      status: 'approved',
      resolvedBy: 'Kasun Perera (Mobile Remote)',
      resolvedAt: new Date().toISOString(),
    });
    onApproved('Kasun Perera (Mobile Remote)');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-amber-300 dark:border-amber-700 max-w-md w-full p-6">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">{title}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Manager Override Required</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-slate-700 dark:text-slate-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-3 mb-4">
          {description}
        </p>

        {!remoteId ? (
          <form onSubmit={handlePinSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-500 mb-1.5">
                Enter Manager / Owner 4-Digit PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  setError('');
                }}
                placeholder="••••  (Manager: 2222 · Owner: 1111)"
                className="w-full px-4 py-3 text-center text-xl tracking-widest font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:ring-2 focus:ring-emerald-500 outline-none"
              />
              {error && <p className="text-xs text-red-600 mt-1.5 font-medium">{error}</p>}
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                Verify PIN & Approve
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="shrink mx-3 text-[11px] font-semibold uppercase text-slate-400">or</span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            <button
              type="button"
              onClick={() => void handleRequestRemote()}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-semibold text-sm hover:bg-blue-100 cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
              {cloudLive
                ? 'Send Live Approval to Owner Mobile App'
                : 'Send Remote Approval Request (K-05)'}
            </button>
          </form>
        ) : deniedBy ? (
          <div className="space-y-4 text-center">
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800">
              <XCircle className="w-9 h-9 text-rose-600 mx-auto mb-2" />
              <div className="font-bold text-rose-900 dark:text-rose-200">
                Request Denied by {deniedBy}
              </div>
              <p className="text-xs text-rose-700 dark:text-rose-300 mt-1">
                This override was declined on the Owner Mobile Monitor.
              </p>
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="w-full py-3 rounded-xl bg-slate-900 dark:bg-slate-800 text-white font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : (
          <div className="space-y-4 text-center">
            <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800">
              <Smartphone className="w-8 h-8 text-blue-600 mx-auto mb-2 animate-bounce" />
              <div className="font-bold text-slate-900 dark:text-white flex items-center justify-center gap-1.5">
                {cloudPushed && <Cloud className="w-4 h-4 text-emerald-600" />}
                {cloudPushed
                  ? 'Live Request Sent to Owner Mobile!'
                  : 'Approval Request Logged!'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {cloudPushed
                  ? 'Waiting for Owner to tap Approve on the /owner mobile app — this screen unlocks automatically.'
                  : 'Owner can tap Approve in /owner (Security tab) or Staff & Security, or use demo simulate below:'}
              </p>
            </div>
            <div className="flex gap-2">
              {!cloudLive ? (
                <button
                  type="button"
                  onClick={() => void handleSimulateRemoteApprove()}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer text-xs"
                >
                  Simulate 1-Tap Manager Approve
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setRemoteId(null);
                    setCloudPushed(false);
                  }}
                  className="flex-1 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold cursor-pointer text-xs"
                >
                  Enter PIN Instead
                </button>
              )}
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
