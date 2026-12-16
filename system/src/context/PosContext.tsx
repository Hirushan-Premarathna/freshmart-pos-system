import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { seedDatabaseIfEmpty } from '../db/seedData';
import { posAudio } from '../lib/audio';
import {
  isOwnerCloudReady,
  loadOwnerCloudConfig,
  pullSnapshotFromSupabase,
  pushSnapshotToSupabase,
} from '../lib/ownerCloudSync';
import { flushOfflineSyncQueue } from '../services/posEngine';
import type {
  Branch,
  BusinessSettings,
  CartItem,
  Counter,
  LanguageCode,
  ThemeMode,
  User,
} from '../types/pos';

export type NavSection =
  | 'checkout'
  | 'dashboard'
  | 'catalog'
  | 'inventory'
  | 'purchasing'
  | 'payables'
  | 'returns'
  | 'customers'
  | 'suppliers'
  | 'quotes_orders'
  | 'promotions'
  | 'finance'
  | 'reports'
  | 'staff'
  | 'omnichannel'
  | 'settings';

export interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface PendingCheckoutLoad {
  items: CartItem[];
  customerId?: string;
  billDiscountCents?: number;
  billDiscountPercent?: number;
  couponCode?: string;
  source?: 'pos' | 'quote' | 'order';
  sourceRefId?: string;
  label?: string;
}

interface PosContextValue {
  ready: boolean;
  settings: BusinessSettings | undefined;
  branches: Branch[];
  counters: Counter[];
  users: User[];
  activeBranch: Branch | undefined;
  activeCounter: Counter | undefined;
  activeUser: User | undefined;
  setActiveBranchId: (id: string) => void;
  setActiveCounterId: (id: string) => void;
  setActiveUserById: (id: string) => void;
  activeSection: NavSection;
  setActiveSection: (s: NavSection) => void;
  language: LanguageCode;
  setLanguage: (l: LanguageCode) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  isOfflineMode: boolean;
  setSimulatedOffline: (v: boolean) => void;
  simulatedOffline: boolean;
  queuedOfflineCount: number;
  triggerSyncNow: () => Promise<void>;
  isLocked: boolean;
  setIsLocked: (v: boolean) => void;
  soundMuted: boolean;
  toggleSoundMuted: () => void;
  scaleWeightKg: number;
  setScaleWeightKg: (kg: number) => void;
  toasts: ToastMessage[];
  pushToast: (t: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  pendingCheckoutLoad: PendingCheckoutLoad | null;
  loadIntoCheckout: (payload: PendingCheckoutLoad) => void;
  consumePendingCheckoutLoad: () => PendingCheckoutLoad | null;
  showSetupWizard: boolean;
  setShowSetupWizard: (v: boolean) => void;
  showSwitchCashierModal: boolean;
  setShowSwitchCashierModal: (v: boolean) => void;
}

const PosContext = createContext<PosContextValue | null>(null);

export const PosProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [activeBranchId, setActiveBranchIdState] = useState<string>(
    () => localStorage.getItem('fm_branch') || 'br_main'
  );
  const [activeCounterId, setActiveCounterIdState] = useState<string>(
    () => localStorage.getItem('fm_counter') || 'cnt_main_1'
  );
  const [activeUserId, setActiveUserIdState] = useState<string>(
    () => localStorage.getItem('fm_user') || 'usr_owner'
  );
  const [activeSection, setActiveSection] = useState<NavSection>('checkout');
  const [language, setLanguageState] = useState<LanguageCode>(
    () => (localStorage.getItem('fm_lang') as LanguageCode) || 'en'
  );
  const [theme, setThemeState] = useState<ThemeMode>(
    () => (localStorage.getItem('fm_theme') as ThemeMode) || 'light'
  );
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedOffline, setSimulatedOfflineState] = useState<boolean>(false);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const [scaleWeightKg, setScaleWeightKg] = useState<number>(0.75);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingCheckoutLoad, setPendingCheckoutLoad] = useState<PendingCheckoutLoad | null>(null);
  const [showSetupWizard, setShowSetupWizard] = useState<boolean>(false);
  const [showSwitchCashierModal, setShowSwitchCashierModal] = useState<boolean>(false);

  // Initialize IndexedDB + Seed Data
  useEffect(() => {
    let mounted = true;
    seedDatabaseIfEmpty(false)
      .then(() => {
        if (mounted) setReady(true);
      })
      .catch((err) => {
        console.error('Database initialization error:', err);
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Theme class sync
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('fm_theme', theme);
  }, [theme]);

  // Browser online/offline listener
  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const settings = useLiveQuery(() => db.settings.get('default'), [ready]);
  const branches = useLiveQuery(() => db.branches.toArray(), [ready]) ?? [];
  const counters = useLiveQuery(() => db.counters.toArray(), [ready]) ?? [];
  const users = useLiveQuery(() => db.users.toArray(), [ready]) ?? [];
  const queuedOfflineCount =
    useLiveQuery(() => db.offlineSyncQueue.where('status').equals('queued').count(), [ready]) ?? 0;

  // Lightweight live fingerprint to trigger debounced Owner Cloud Auto-Sync on any POS change
  const ownerSyncFingerprint = useLiveQuery(async () => {
    if (!ready) return '';
    const [s, r, sh, cm, ex, al, fa, ra, bt, pr, cu] = await Promise.all([
      db.sales.count(),
      db.returns.count(),
      db.cashShifts.count(),
      db.cashMovements.count(),
      db.expensesIncome.count(),
      db.auditLogs.count(),
      db.fraudAlerts.count(),
      db.remoteApprovals.count(),
      db.batches.count(),
      db.products.count(),
      db.customers.count(),
    ]);
    const latestSale = await db.sales.orderBy('createdAt').last();
    const latestShift = await db.cashShifts.orderBy('openedAt').last();
    return `${s}|${r}|${sh}|${cm}|${ex}|${al}|${fa}|${ra}|${bt}|${pr}|${cu}|${latestSale?.id ?? ''}|${latestShift?.status ?? ''}|${latestShift?.closedAt ?? ''}`;
  }, [ready]);

  const activeBranch = branches.find((b) => b.id === activeBranchId) ?? branches[0];
  const branchCounters = counters.filter((c) => c.branchId === activeBranch?.id);
  const activeCounter =
    branchCounters.find((c) => c.id === activeCounterId) ?? branchCounters[0] ?? counters[0];
  const activeUser = users.find((u) => u.id === activeUserId) ?? users[0];

  const isOfflineMode = simulatedOffline || !browserOnline;

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, toast.actionLabel ? 6000 : 3800);
  }, []);

  const triggerSyncNow = useCallback(async () => {
    if (isOfflineMode) return;
    const synced = await flushOfflineSyncQueue();
    if (synced > 0) {
      pushToast({
        type: 'success',
        message: `Synced ${synced} offline transaction${synced > 1 ? 's' : ''} cleanly to central ledger.`,
      });
    }
    const cloudCfg = loadOwnerCloudConfig();
    if (isOwnerCloudReady(cloudCfg)) {
      try {
        await pushSnapshotToSupabase(cloudCfg);
      } catch (err) {
        console.warn('Owner cloud sync push failed:', err);
      }
    }
  }, [isOfflineMode, pushToast]);

  // Auto-sync when connectivity restores (Workflow 4, M-04)
  useEffect(() => {
    if (!isOfflineMode && queuedOfflineCount > 0) {
      void triggerSyncNow();
    }
  }, [isOfflineMode, queuedOfflineCount, triggerSyncNow]);

  // Automatic Owner Mobile Cloud Push Sync whenever POS data changes (debounced 2.2s)
  useEffect(() => {
    if (!ready || isOfflineMode || !ownerSyncFingerprint) return;
    const cloudCfg = loadOwnerCloudConfig();
    if (!isOwnerCloudReady(cloudCfg)) return;
    const timer = window.setTimeout(() => {
      const latestCfg = loadOwnerCloudConfig();
      if (!isOwnerCloudReady(latestCfg)) return;
      void pushSnapshotToSupabase(latestCfg).catch((err) => {
        console.warn('Auto owner cloud sync failed:', err);
      });
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [ready, isOfflineMode, ownerSyncFingerprint]);

  // Periodic background cloud heartbeat + sync Owner mobile decisions (approvals / fraud acks) back into local Dexie
  useEffect(() => {
    if (!ready || isOfflineMode) return;
    const interval = window.setInterval(() => {
      const cloudCfg = loadOwnerCloudConfig();
      if (!isOwnerCloudReady(cloudCfg)) return;
      void (async () => {
        try {
          const pulled = await pullSnapshotFromSupabase(cloudCfg);
          if (pulled.ok && pulled.remoteApprovals) {
            for (const remote of pulled.remoteApprovals) {
              if (remote.status !== 'pending') {
                const local = await db.remoteApprovals.get(remote.id);
                if (local && local.status === 'pending') {
                  await db.remoteApprovals.update(remote.id, {
                    status: remote.status,
                    resolvedBy: remote.resolvedBy,
                    resolvedAt: remote.resolvedAt,
                  });
                }
              }
            }
          }
          if (pulled.ok && pulled.acknowledgedFraudIds?.length) {
            for (const fId of pulled.acknowledgedFraudIds) {
              const localF = await db.fraudAlerts.get(fId);
              if (localF && !localF.acknowledged) {
                await db.fraudAlerts.update(fId, { acknowledged: true });
              }
            }
          }
          await pushSnapshotToSupabase(cloudCfg);
        } catch {
          // silent background retry on next tick
        }
      })();
    }, 25_000);
    return () => window.clearInterval(interval);
  }, [ready, isOfflineMode]);

  const setActiveBranchId = useCallback(
    (id: string) => {
      setActiveBranchIdState(id);
      localStorage.setItem('fm_branch', id);
      const firstCounter = counters.find((c) => c.branchId === id);
      if (firstCounter) {
        setActiveCounterIdState(firstCounter.id);
        localStorage.setItem('fm_counter', firstCounter.id);
      }
    },
    [counters]
  );

  const setActiveCounterId = useCallback((id: string) => {
    setActiveCounterIdState(id);
    localStorage.setItem('fm_counter', id);
  }, []);

  const setActiveUserById = useCallback(
    (id: string) => {
      setActiveUserIdState(id);
      localStorage.setItem('fm_user', id);
      const found = users.find((u) => u.id === id);
      if (found) {
        // Strict Role-Based Decluttering (§3.1): cashiers land straight on Checkout
        if (found.role === 'cashier' || found.role === 'senior_cashier') {
          setActiveSection('checkout');
        } else if (found.role === 'inventory_clerk') {
          setActiveSection('purchasing');
        } else if (found.role === 'accountant') {
          setActiveSection('finance');
        }
        // Scope branch if user doesn't have access to current branch
        if (!found.branchIds.includes('*') && !found.branchIds.includes(activeBranchId)) {
          const allowedBranch = found.branchIds[0];
          if (allowedBranch) setActiveBranchId(allowedBranch);
        }
      }
    },
    [users, activeBranchId, setActiveBranchId]
  );

  const setLanguage = useCallback((l: LanguageCode) => {
    setLanguageState(l);
    localStorage.setItem('fm_lang', l);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const toggleSoundMuted = useCallback(() => {
    setSoundMuted((prev) => {
      posAudio.muted = !prev;
      return !prev;
    });
  }, []);

  const setSimulatedOffline = useCallback(
    (v: boolean) => {
      setSimulatedOfflineState(v);
      pushToast({
        type: v ? 'warning' : 'success',
        message: v
          ? 'Offline Mode Active — Billing continues safely with local offline invoice queue.'
          : 'Back Online — Synchronizing queued transactions...',
      });
    },
    [pushToast]
  );

  const loadIntoCheckout = useCallback((payload: PendingCheckoutLoad) => {
    setPendingCheckoutLoad(payload);
    setActiveSection('checkout');
  }, []);

  const consumePendingCheckoutLoad = useCallback(() => {
    const cur = pendingCheckoutLoad;
    setPendingCheckoutLoad(null);
    return cur;
  }, [pendingCheckoutLoad]);

  return (
    <PosContext.Provider
      value={{
        ready,
        settings,
        branches,
        counters,
        users,
        activeBranch,
        activeCounter,
        activeUser,
        setActiveBranchId,
        setActiveCounterId,
        setActiveUserById,
        activeSection,
        setActiveSection,
        language,
        setLanguage,
        theme,
        toggleTheme,
        isOfflineMode,
        setSimulatedOffline,
        simulatedOffline,
        queuedOfflineCount,
        triggerSyncNow,
        isLocked,
        setIsLocked,
        soundMuted,
        toggleSoundMuted,
        scaleWeightKg,
        setScaleWeightKg,
        toasts,
        pushToast,
        dismissToast,
        pendingCheckoutLoad,
        loadIntoCheckout,
        consumePendingCheckoutLoad,
        showSetupWizard,
        setShowSetupWizard,
        showSwitchCashierModal,
        setShowSwitchCashierModal,
      }}
    >
      {children}
    </PosContext.Provider>
  );
};

export function usePos(): PosContextValue {
  const ctx = useContext(PosContext);
  if (!ctx) throw new Error('usePos must be used within PosProvider');
  return ctx;
}
