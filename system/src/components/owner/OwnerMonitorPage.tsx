import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  Coins,
  CreditCard,
  Delete,
  LayoutDashboard,
  Lock,
  Moon,
  Package,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seedData';
import { daysUntil, formatMoney, multiplyPriceByQty, simplePinHash, todayIsoDate } from '../../lib/money';
import {
  acknowledgeFraudAlertInSupabase,
  collectLocalPosSnapshot,
  isOwnerCloudReady,
  loadOwnerCloudConfig,
  pullSnapshotFromSupabase,
  resolveRemoteApprovalInSupabase,
  saveOwnerCloudConfig,
  tryImportOwnerMagicSetupFromHash,
  type OwnerCloudConfig,
  type OwnerMonitorSnapshot,
  type SafeUserSnapshot,
} from '../../lib/ownerCloudSync';
import { isBatchExpired, isBatchNearExpiry, summarizeProductStock } from '../../services/posEngine';
import type { Sale } from '../../types/pos';
import { OwnerReceiptDrawer } from './OwnerReceiptDrawer';

type OwnerTab = 'overview' | 'receipts' | 'reports' | 'cash_stock' | 'security';
type DateRangePreset = 'today' | 'week' | 'month' | 'all' | 'custom';

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Cash',
  card: 'Card / NFC',
  bank_transfer: 'Bank Transfer',
  lanka_qr: 'LankaQR',
  koko: 'Koko BNPL',
  mintpay: 'Mintpay',
  store_credit: 'Store Credit',
  loyalty_points: 'Loyalty Pts',
  voucher: 'E-Voucher',
};

const SESSION_UNLOCK_KEY = 'fm_owner_mobile_unlocked_user';

export const OwnerMonitorPage: React.FC = () => {
  const [cloudCfg, setCloudCfg] = useState<OwnerCloudConfig>(() => {
    const imported = tryImportOwnerMagicSetupFromHash();
    return imported ?? loadOwnerCloudConfig();
  });
  const [snapshot, setSnapshot] = useState<OwnerMonitorSnapshot | null>(null);
  const [dataSource, setDataSource] = useState<'cloud' | 'local'>(() =>
    isOwnerCloudReady(loadOwnerCloudConfig()) ? 'cloud' : 'local'
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Auth / PIN lock state
  const [unlockedUser, setUnlockedUser] = useState<SafeUserSnapshot | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.sessionStorage.getItem(SESSION_UNLOCK_KEY);
      return raw ? (JSON.parse(raw) as SafeUserSnapshot) : null;
    } catch {
      return null;
    }
  });
  const [pinEntry, setPinEntry] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');

  // UI & Filters
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' && window.localStorage.getItem('fm_owner_theme') === 'dark'
      ? 'dark'
      : 'light'
  );
  const [activeTab, setActiveTab] = useState<OwnerTab>('overview');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [selectedReceipt, setSelectedReceipt] = useState<Sale | null>(null);

  // Receipts filters
  const [receiptSearch, setReceiptSearch] = useState<string>('');
  const [receiptDatePreset, setReceiptDatePreset] = useState<'today' | 'week' | 'month' | 'all'>('all');
  const [receiptPaymentFilter, setReceiptPaymentFilter] = useState<string>('all');

  // Reports filters
  const [reportRange, setReportRange] = useState<DateRangePreset>('today');
  const [customFrom, setCustomFrom] = useState<string>('');
  const [customTo, setCustomTo] = useState<string>('');

  // Cash & Stock sub-tab
  const [cashStockSubTab, setCashStockSubTab] = useState<'cash' | 'stock'>('cash');

  // Security filter
  const [auditFilter, setAuditFilter] = useState<'all' | 'price' | 'void' | 'drawer' | 'catalog'>('all');
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  // Cloud Config Modal
  const [showCloudModal, setShowCloudModal] = useState<boolean>(false);
  const [draftCfg, setDraftCfg] = useState<OwnerCloudConfig>(cloudCfg);
  const [magicLinkPaste, setMagicLinkPaste] = useState<string>('');
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    setToastMsg({ type, text });
    window.setTimeout(() => {
      setToastMsg((cur) => (cur?.text === text ? null : cur));
    }, 3200);
  }, []);

  // Theme class sync
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    window.localStorage.setItem('fm_owner_theme', theme);
  }, [theme]);

  // Document title & dedicated Owner PWA manifest for Add-to-Home-Screen on Android & iOS
  useEffect(() => {
    document.title = snapshot?.settings?.businessName
      ? `${snapshot.settings.businessName} — Owner Monitor`
      : 'FreshMart Owner Mobile Monitor';
    const manifestLink = document.querySelector('link[rel="manifest"]');
    if (manifestLink) {
      manifestLink.setAttribute('href', '/owner-manifest.webmanifest');
    }
  }, [snapshot?.settings?.businessName]);

  // Core data loader: Cloud (Supabase) when configured, else Local Dexie fallback
  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        if (isOwnerCloudReady(cloudCfg)) {
          setDataSource('cloud');
          const res = await pullSnapshotFromSupabase(cloudCfg);
          if (res.ok && res.snapshot) {
            setSnapshot(res.snapshot);
            setLastSyncedAt(res.updatedAt ?? res.snapshot.pushedAt);
            setSyncError(null);
          } else {
            setSyncError(
              res.error || 'Waiting for first sync push from your Shop POS PC (Settings → Owner Mobile Cloud Sync).'
            );
          }
        } else {
          setDataSource('local');
          await seedDatabaseIfEmpty(false);
          const localSnap = await collectLocalPosSnapshot('This Browser (Local)');
          setSnapshot(localSnap);
          setLastSyncedAt(localSnap.pushedAt);
          setSyncError(null);
        }
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Unable to reach Supabase cloud.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [cloudCfg]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  // Auto-refresh live feed (12s in Cloud mode, 5s in Local mode)
  useEffect(() => {
    const ms = dataSource === 'cloud' ? 12_000 : 5_000;
    const id = window.setInterval(() => {
      void loadData(true);
    }, ms);
    return () => window.clearInterval(id);
  }, [dataSource, loadData]);

  // Verify PIN against Owner / Manager users
  const verifyPin = useCallback(
    (candidate: string) => {
      const clean = candidate.trim();
      if (clean.length < 4) return;
      const hashed = simplePinHash(clean);
      const usersList = snapshot?.users ?? [];
      const matched = usersList.find(
        (u) => u.active && (u.role === 'owner' || u.role === 'manager') && u.pinHash === hashed
      );

      // Fallback when cloud snapshot hasn't arrived yet (default Owner PIN 1111)
      if (!matched && usersList.length === 0 && clean === '1111') {
        const fallbackOwner: SafeUserSnapshot = {
          id: 'usr_owner',
          name: 'Owner',
          username: 'owner',
          role: 'owner',
          pinHash: hashed,
          branchIds: ['*'],
          active: true,
        };
        setUnlockedUser(fallbackOwner);
        window.sessionStorage.setItem(SESSION_UNLOCK_KEY, JSON.stringify(fallbackOwner));
        setPinEntry('');
        setPinError('');
        return;
      }

      if (!matched) {
        setPinError('Invalid Owner / Manager PIN. (Owner: 1111 · Manager: 2222)');
        setPinEntry('');
        return;
      }

      setUnlockedUser(matched);
      window.sessionStorage.setItem(SESSION_UNLOCK_KEY, JSON.stringify(matched));
      setPinEntry('');
      setPinError('');
    },
    [snapshot?.users]
  );

  const handleKeypadDigit = (digit: string) => {
    setPinError('');
    const next = (pinEntry + digit).slice(0, 6);
    setPinEntry(next);
    if (next.length === 4) {
      window.setTimeout(() => verifyPin(next), 120);
    }
  };

  const handleLock = () => {
    setUnlockedUser(null);
    setPinEntry('');
    window.sessionStorage.removeItem(SESSION_UNLOCK_KEY);
  };

  // Keyboard support on PIN lock screen
  useEffect(() => {
    if (unlockedUser || showCloudModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleKeypadDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setPinEntry((p) => p.slice(0, -1));
      } else if (e.key === 'Enter' && pinEntry.length >= 4) {
        e.preventDefault();
        verifyPin(pinEntry);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Lookup maps
  const sym = snapshot?.settings?.currencySymbol ?? 'Rs.';
  const businessName = snapshot?.settings?.businessName ?? 'FreshMart POS';

  const branchesById = useMemo(
    () => new Map((snapshot?.branches ?? []).map((b) => [b.id, b])),
    [snapshot?.branches]
  );
  const productsById = useMemo(
    () => new Map((snapshot?.products ?? []).map((p) => [p.id, p])),
    [snapshot?.products]
  );
  const categoriesById = useMemo(
    () => new Map((snapshot?.categories ?? []).map((c) => [c.id, c])),
    [snapshot?.categories]
  );
  const countersById = useMemo(
    () => new Map((snapshot?.counters ?? []).map((c) => [c.id, c])),
    [snapshot?.counters]
  );

  // Branch-scoped datasets
  const branchSales = useMemo(() => {
    const all = snapshot?.sales ?? [];
    return branchFilter === 'all' ? all : all.filter((s) => s.branchId === branchFilter);
  }, [snapshot?.sales, branchFilter]);

  const branchReturns = useMemo(() => {
    const all = snapshot?.returns ?? [];
    return branchFilter === 'all' ? all : all.filter((r) => r.branchId === branchFilter);
  }, [snapshot?.returns, branchFilter]);

  const branchExpenses = useMemo(() => {
    const all = snapshot?.expensesIncome ?? [];
    return branchFilter === 'all' ? all : all.filter((e) => e.branchId === branchFilter);
  }, [snapshot?.expensesIncome, branchFilter]);

  const branchShifts = useMemo(() => {
    const all = snapshot?.cashShifts ?? [];
    return branchFilter === 'all' ? all : all.filter((s) => s.branchId === branchFilter);
  }, [snapshot?.cashShifts, branchFilter]);

  const branchCashMovements = useMemo(() => {
    const all = snapshot?.cashMovements ?? [];
    return branchFilter === 'all' ? all : all.filter((m) => m.branchId === branchFilter);
  }, [snapshot?.cashMovements, branchFilter]);

  const branchAuditLogs = useMemo(() => {
    const all = snapshot?.auditLogs ?? [];
    return branchFilter === 'all' ? all : all.filter((a) => a.branchId === branchFilter);
  }, [snapshot?.auditLogs, branchFilter]);

  const branchFraudAlerts = useMemo(() => {
    const all = snapshot?.fraudAlerts ?? [];
    return branchFilter === 'all' ? all : all.filter((f) => f.branchId === branchFilter);
  }, [snapshot?.fraudAlerts, branchFilter]);

  const branchApprovals = useMemo(() => {
    const all = snapshot?.remoteApprovals ?? [];
    return branchFilter === 'all' ? all : all.filter((r) => r.branchId === branchFilter);
  }, [snapshot?.remoteApprovals, branchFilter]);

  // Helper: check if sale has custom edited price
  const saleHasEditedPrice = useCallback(
    (s: Sale) =>
      s.items.some((it) => {
        const p = productsById.get(it.productId);
        return p !== undefined && it.unitPriceCents !== p.sellingPriceCents && it.unitPriceCents !== it.mrpCents;
      }),
    [productsById]
  );

  // Today's Overview Metrics
  const todayStats = useMemo(() => {
    const today = todayIsoDate();
    const todaySales = branchSales.filter((s) => s.createdAt.slice(0, 10) === today);
    const revenueCents = todaySales.reduce((a, s) => a + s.grandTotalCents, 0);
    const costCents = todaySales.reduce((a, s) => a + s.totalCostCents, 0);
    const grossProfitCents = revenueCents - costCents;
    const todayExpensesCents = branchExpenses
      .filter((e) => e.kind === 'expense' && e.date.slice(0, 10) === today)
      .reduce((a, e) => a + e.amountCents, 0);
    const todayOtherIncomeCents = branchExpenses
      .filter((e) => e.kind === 'other_income' && e.date.slice(0, 10) === today)
      .reduce((a, e) => a + e.amountCents, 0);
    const netProfitCents = grossProfitCents + todayOtherIncomeCents - todayExpensesCents;
    const marginPct = revenueCents > 0 ? (grossProfitCents / revenueCents) * 100 : 0;

    let cashCents = 0;
    let nonCashCents = 0;
    for (const s of todaySales) {
      for (const p of s.payments) {
        if (p.method === 'cash') cashCents += p.amountCents;
        else nonCashCents += p.amountCents;
      }
      if (s.changeCents > 0) cashCents = Math.max(0, cashCents - s.changeCents);
    }

    const avgBasketCents = todaySales.length > 0 ? Math.round(revenueCents / todaySales.length) : 0;
    return {
      count: todaySales.length,
      revenueCents,
      costCents,
      grossProfitCents,
      netProfitCents,
      todayExpensesCents,
      marginPct,
      cashCents,
      nonCashCents,
      avgBasketCents,
    };
  }, [branchSales, branchExpenses]);

  // Inventory & Expiry Health
  const stockHealth = useMemo(() => {
    const products = (snapshot?.products ?? []).filter((p) => !p.archived && !p.isService);
    const batches = snapshot?.batches ?? [];
    const targetBranchIds =
      branchFilter === 'all' ? (snapshot?.branches ?? []).map((b) => b.id) : [branchFilter];

    let totalCostValueCents = 0;
    let totalRetailValueCents = 0;
    const negativeItems: Array<{ product: typeof products[number]; branchName: string; stock: number }> = [];
    const lowStockItems: Array<{ product: typeof products[number]; branchName: string; stock: number }> = [];

    for (const bId of targetBranchIds) {
      const bName = branchesById.get(bId)?.name ?? bId;
      for (const p of products) {
        const sum = summarizeProductStock(batches, p.id, bId);
        if (sum.totalStock < 0) {
          negativeItems.push({ product: p, branchName: bName, stock: sum.totalStock });
        } else if (sum.totalStock <= p.reorderLevel) {
          lowStockItems.push({ product: p, branchName: bName, stock: sum.totalStock });
        }
        for (const batch of sum.sellableBatches) {
          if (batch.qtyOnHand > 0) {
            totalCostValueCents += Math.round(batch.costCents * batch.qtyOnHand);
            totalRetailValueCents += Math.round(batch.sellingPriceCents * batch.qtyOnHand);
          }
        }
      }
    }

    const scopedBatches =
      branchFilter === 'all' ? batches : batches.filter((b) => b.branchId === branchFilter);
    const expiredBatches = scopedBatches.filter((b) => b.qtyOnHand > 0 && isBatchExpired(b));
    const nearExpiryBatches = scopedBatches
      .filter((b) => b.qtyOnHand > 0 && isBatchNearExpiry(b, 14))
      .sort((a, b) => (a.expiryDate ?? '').localeCompare(b.expiryDate ?? ''));

    return {
      skuCount: products.length,
      totalCostValueCents,
      totalRetailValueCents,
      negativeItems,
      lowStockItems,
      expiredBatches,
      nearExpiryBatches,
    };
  }, [snapshot?.products, snapshot?.batches, snapshot?.branches, branchFilter, branchesById]);

  // Open shifts with live expected cash calculation
  const openShiftsLive = useMemo(() => {
    const open = branchShifts.filter((sh) => sh.status === 'open');
    return open.map((sh) => {
      const shiftSales = branchSales.filter(
        (s) => s.shiftId === sh.id || (s.branchId === sh.branchId && s.counterId === sh.counterId && s.createdAt >= sh.openedAt)
      );
      let cashSalesCents = 0;
      for (const s of shiftSales) {
        const cashIn = s.payments
          .filter((p) => p.method === 'cash')
          .reduce((a, p) => a + p.amountCents, 0);
        cashSalesCents += Math.max(0, cashIn - s.changeCents);
      }
      const moves = branchCashMovements.filter((m) => m.shiftId === sh.id);
      const cashInMoves = moves
        .filter((m) => m.type === 'cash_in')
        .reduce((a, m) => a + m.amountCents, 0);
      const cashOutMoves = moves
        .filter((m) => m.type === 'safe_drop')
        .reduce((a, m) => a + m.amountCents, 0);
      const expectedCashCents = sh.openingFloatCents + cashSalesCents + cashInMoves - cashOutMoves;
      return {
        shift: sh,
        billCount: shiftSales.length,
        cashSalesCents,
        cashOutMoves,
        expectedCashCents,
      };
    });
  }, [branchShifts, branchSales, branchCashMovements]);

  const closedShifts = useMemo(
    () => branchShifts.filter((sh) => sh.status === 'closed'),
    [branchShifts]
  );

  // Pending Security Counts
  const pendingApprovals = useMemo(
    () => branchApprovals.filter((r) => r.status === 'pending'),
    [branchApprovals]
  );
  const unackFraudAlerts = useMemo(
    () => branchFraudAlerts.filter((f) => !f.acknowledged),
    [branchFraudAlerts]
  );
  const securityBadgeCount = pendingApprovals.length + unackFraudAlerts.length;

  // Filtered Receipts (Tab 2)
  const filteredReceipts = useMemo(() => {
    const now = Date.now();
    const today = todayIsoDate();
    const q = receiptSearch.trim().toLowerCase();

    return branchSales.filter((s) => {
      const isoDay = s.createdAt.slice(0, 10);
      if (receiptDatePreset === 'today' && isoDay !== today) return false;
      if (receiptDatePreset === 'week' && now - new Date(s.createdAt).getTime() > 7 * 86400 * 1000)
        return false;
      if (receiptDatePreset === 'month' && now - new Date(s.createdAt).getTime() > 30 * 86400 * 1000)
        return false;

      if (receiptPaymentFilter === 'edited_or_disc') {
        const hasDisc =
          s.itemDiscountTotalCents + s.promoDiscountTotalCents + s.billDiscountCents > 0;
        if (!hasDisc && !saleHasEditedPrice(s)) return false;
      } else if (receiptPaymentFilter !== 'all') {
        if (!s.payments.some((p) => p.method === receiptPaymentFilter)) return false;
      }

      if (q) {
        const hay = [
          s.invoiceNo,
          s.cashierName,
          s.customerName ?? '',
          ...s.items.map((it) => `${it.name} ${it.sku}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [branchSales, receiptDatePreset, receiptPaymentFilter, receiptSearch, saleHasEditedPrice]);

  const filteredReceiptTotals = useMemo(() => {
    const rev = filteredReceipts.reduce((a, s) => a + s.grandTotalCents, 0);
    const cost = filteredReceipts.reduce((a, s) => a + s.totalCostCents, 0);
    return { revenueCents: rev, profitCents: rev - cost };
  }, [filteredReceipts]);

  // Reports Range Analytics (Tab 3)
  const reportAnalytics = useMemo(() => {
    const now = Date.now();
    const today = todayIsoDate();

    const inRange = (isoDateTime: string) => {
      const isoDay = isoDateTime.slice(0, 10);
      if (reportRange === 'custom') {
        if (customFrom && isoDay < customFrom) return false;
        if (customTo && isoDay > customTo) return false;
        return true;
      }
      if (reportRange === 'today') return isoDay === today;
      if (reportRange === 'week') return now - new Date(isoDateTime).getTime() <= 7 * 86400 * 1000;
      if (reportRange === 'month') return now - new Date(isoDateTime).getTime() <= 30 * 86400 * 1000;
      return true;
    };

    const sales = branchSales.filter((s) => inRange(s.createdAt));
    const returns = branchReturns.filter((r) => inRange(r.createdAt));
    const expenses = branchExpenses.filter((e) => inRange(e.date));

    const grossSalesCents = sales.reduce((a, s) => a + s.grandTotalCents, 0);
    const returnsCents = returns.reduce((a, r) => a + r.totalRefundCents, 0);
    const totalCostCents = sales.reduce((a, s) => a + s.totalCostCents, 0);
    const totalTaxCents = sales.reduce((a, s) => a + s.taxTotalCents, 0);
    const totalDiscountsCents = sales.reduce(
      (a, s) => a + s.itemDiscountTotalCents + s.promoDiscountTotalCents + s.billDiscountCents,
      0
    );
    const operatingExpensesCents = expenses
      .filter((e) => e.kind === 'expense')
      .reduce((a, e) => a + e.amountCents, 0);
    const otherIncomeCents = expenses
      .filter((e) => e.kind === 'other_income')
      .reduce((a, e) => a + e.amountCents, 0);

    const netRevenueCents = grossSalesCents - returnsCents;
    const grossProfitCents = netRevenueCents - totalCostCents;
    const netProfitCents = grossProfitCents + otherIncomeCents - operatingExpensesCents;
    const grossMarginPct = netRevenueCents > 0 ? (grossProfitCents / netRevenueCents) * 100 : 0;

    // Payment method breakdown
    const payMap = new Map<string, { method: string; amountCents: number; count: number }>();
    for (const s of sales) {
      for (const p of s.payments) {
        const prev = payMap.get(p.method) ?? { method: p.method, amountCents: 0, count: 0 };
        prev.amountCents += p.amountCents;
        prev.count += 1;
        payMap.set(p.method, prev);
      }
    }
    const paymentBreakdown = Array.from(payMap.values()).sort(
      (a, b) => b.amountCents - a.amountCents
    );

    // Cashier leaderboard
    const cashierMap = new Map<
      string,
      { name: string; bills: number; salesCents: number; discountsCents: number; profitCents: number }
    >();
    for (const s of sales) {
      const prev = cashierMap.get(s.cashierName) ?? {
        name: s.cashierName,
        bills: 0,
        salesCents: 0,
        discountsCents: 0,
        profitCents: 0,
      };
      prev.bills += 1;
      prev.salesCents += s.grandTotalCents;
      prev.discountsCents +=
        s.itemDiscountTotalCents + s.promoDiscountTotalCents + s.billDiscountCents;
      prev.profitCents += s.grandTotalCents - s.totalCostCents;
      cashierMap.set(s.cashierName, prev);
    }
    const cashierStats = Array.from(cashierMap.values()).sort((a, b) => b.salesCents - a.salesCents);

    // Top products & categories
    const prodMap = new Map<
      string,
      { id: string; name: string; unit: string; qty: number; revCents: number; profitCents: number }
    >();
    const catMap = new Map<string, { name: string; revCents: number; profitCents: number }>();
    for (const s of sales) {
      for (const it of s.items) {
        const prev = prodMap.get(it.productId) ?? {
          id: it.productId,
          name: it.name,
          unit: it.unit,
          qty: 0,
          revCents: 0,
          profitCents: 0,
        };
        const itemCostCents = multiplyPriceByQty(it.settledUnitCostCents, it.qty);
        prev.qty = Math.round((prev.qty + it.qty) * 1000) / 1000;
        prev.revCents += it.lineTotalCents;
        prev.profitCents += it.lineTotalCents - itemCostCents;
        prodMap.set(it.productId, prev);

        const prod = productsById.get(it.productId);
        const catName = prod ? categoriesById.get(prod.categoryId)?.name ?? 'Other' : 'Other';
        const cPrev = catMap.get(catName) ?? { name: catName, revCents: 0, profitCents: 0 };
        cPrev.revCents += it.lineTotalCents;
        cPrev.profitCents += it.lineTotalCents - itemCostCents;
        catMap.set(catName, cPrev);
      }
    }
    const topProducts = Array.from(prodMap.values())
      .sort((a, b) => b.revCents - a.revCents)
      .slice(0, 10);
    const topCategories = Array.from(catMap.values()).sort((a, b) => b.revCents - a.revCents);

    // Branch comparison
    const branchMap = new Map<
      string,
      { branchId: string; name: string; bills: number; revCents: number; profitCents: number }
    >();
    for (const s of sales) {
      const prev = branchMap.get(s.branchId) ?? {
        branchId: s.branchId,
        name: branchesById.get(s.branchId)?.name ?? s.branchId,
        bills: 0,
        revCents: 0,
        profitCents: 0,
      };
      prev.bills += 1;
      prev.revCents += s.grandTotalCents;
      prev.profitCents += s.grandTotalCents - s.totalCostCents;
      branchMap.set(s.branchId, prev);
    }
    const branchStats = Array.from(branchMap.values()).sort((a, b) => b.revCents - a.revCents);

    // Trend chart (hourly if 'today', daily otherwise)
    const trendMap = new Map<string, { label: string; sales: number; profit: number }>();
    for (const s of sales) {
      const d = new Date(s.createdAt);
      const key =
        reportRange === 'today'
          ? `${String(d.getHours()).padStart(2, '0')}:00`
          : s.createdAt.slice(5, 10);
      const prev = trendMap.get(key) ?? { label: key, sales: 0, profit: 0 };
      prev.sales += Math.round(s.grandTotalCents / 100);
      prev.profit += Math.round((s.grandTotalCents - s.totalCostCents) / 100);
      trendMap.set(key, prev);
    }
    const trendData = Array.from(trendMap.values()).sort((a, b) => a.label.localeCompare(b.label));

    // Receivables & Payables
    const receivablesCents = (snapshot?.customers ?? []).reduce(
      (a, c) => a + Math.max(0, c.creditBalanceCents),
      0
    );
    const payablesCents = (snapshot?.grns ?? [])
      .filter((g) => g.status === 'approved' && (branchFilter === 'all' || g.branchId === branchFilter))
      .reduce((a, g) => a + Math.max(0, g.grandTotalCents - g.paidCents), 0);

    return {
      billCount: sales.length,
      grossSalesCents,
      returnsCents,
      netRevenueCents,
      totalCostCents,
      grossProfitCents,
      grossMarginPct,
      operatingExpensesCents,
      otherIncomeCents,
      netProfitCents,
      totalTaxCents,
      totalDiscountsCents,
      paymentBreakdown,
      cashierStats,
      topProducts,
      topCategories,
      branchStats,
      trendData,
      receivablesCents,
      payablesCents,
    };
  }, [
    branchSales,
    branchReturns,
    branchExpenses,
    reportRange,
    customFrom,
    customTo,
    productsById,
    categoriesById,
    branchesById,
    snapshot?.customers,
    snapshot?.grns,
    branchFilter,
  ]);

  // Filtered Security Audit Logs
  const filteredAuditLogs = useMemo(() => {
    return branchAuditLogs.filter((a) => {
      const act = a.action.toUpperCase();
      if (auditFilter === 'price') return act.includes('PRICE') || act.includes('DISCOUNT');
      if (auditFilter === 'void') return act.includes('VOID') || act.includes('RETURN') || act.includes('CANCEL');
      if (auditFilter === 'drawer') return act.includes('DRAWER') || act.includes('CASH') || act.includes('SHIFT');
      if (auditFilter === 'catalog') return act.includes('CATALOG') || act.includes('GRN') || act.includes('STOCK');
      return true;
    });
  }, [branchAuditLogs, auditFilter]);

  // Live Owner Actions: Approve / Deny Remote Request
  const handleResolveApproval = async (id: string, status: 'approved' | 'denied') => {
    const resolver = `${unlockedUser?.name ?? 'Owner'} (Mobile)`;
    setResolvingId(id);
    try {
      if (dataSource === 'cloud' && isOwnerCloudReady(cloudCfg)) {
        await resolveRemoteApprovalInSupabase(cloudCfg, id, status, resolver);
      } else {
        await db.remoteApprovals.update(id, {
          status,
          resolvedBy: resolver,
          resolvedAt: new Date().toISOString(),
        });
      }
      // Optimistically update local snapshot view
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              remoteApprovals: prev.remoteApprovals.map((r) =>
                r.id === id
                  ? { ...r, status, resolvedBy: resolver, resolvedAt: new Date().toISOString() }
                  : r
              ),
            }
          : prev
      );
      showToast(
        status === 'approved' ? 'success' : 'info',
        status === 'approved'
          ? 'Approved! Cashier screen will unlock automatically.'
          : 'Request denied.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update approval.');
    } finally {
      setResolvingId(null);
    }
  };

  // Acknowledge Fraud Alert
  const handleAcknowledgeFraud = async (alertId: string) => {
    try {
      if (dataSource === 'cloud' && isOwnerCloudReady(cloudCfg)) {
        await acknowledgeFraudAlertInSupabase(cloudCfg, alertId);
      } else {
        await db.fraudAlerts.update(alertId, { acknowledged: true });
      }
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              fraudAlerts: prev.fraudAlerts.map((f) =>
                f.id === alertId ? { ...f, acknowledged: true } : f
              ),
            }
          : prev
      );
      showToast('success', 'Security alert acknowledged.');
    } catch {
      showToast('error', 'Could not acknowledge alert.');
    }
  };

  // Import pasted Magic Link inside Cloud Settings Modal
  const handleApplyMagicLinkPaste = () => {
    const match = magicLinkPaste.match(/setup=([A-Za-z0-9\-_]+)/);
    if (!match) {
      showToast('error', 'Invalid Magic Setup Link — copy it from POS Settings → Owner Mobile Cloud Sync.');
      return;
    }
    try {
      const padded = match[1].replace(/-/g, '+').replace(/_/g, '/');
      const parsed = JSON.parse(decodeURIComponent(escape(atob(padded)))) as {
        u?: string;
        k?: string;
        s?: string;
        x?: string;
      };
      if (!parsed.u || !parsed.k || !parsed.s || !parsed.x) throw new Error('Incomplete');
      const nextCfg: OwnerCloudConfig = {
        enabled: true,
        supabaseUrl: parsed.u,
        supabaseAnonKey: parsed.k,
        storeCode: parsed.s,
        syncSecret: parsed.x,
        deviceLabel: 'Owner Mobile',
      };
      const saved = saveOwnerCloudConfig(nextCfg);
      setCloudCfg(saved);
      setDraftCfg(saved);
      setMagicLinkPaste('');
      setShowCloudModal(false);
      showToast('success', 'Paired with Shop POS Cloud Sync!');
    } catch {
      showToast('error', 'Could not decode Magic Setup Link.');
    }
  };

  const handleSaveCloudSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveOwnerCloudConfig(draftCfg);
    setCloudCfg(saved);
    setShowCloudModal(false);
    showToast('success', saved.enabled ? 'Cloud Sync settings saved — refreshing live data...' : 'Switched to Local Preview mode.');
  };

  // ============================================================================
  // RENDER 1: OWNER / MANAGER PIN LOCK SCREEN
  // ============================================================================
  if (!unlockedUser) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-between p-5 select-none">
        <div className="w-full max-w-sm flex items-center justify-between pt-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center font-black text-sm shadow-lg shadow-emerald-600/30">
              FM
            </div>
            <div>
              <div className="font-black text-sm leading-tight">{businessName}</div>
              <div className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                {dataSource === 'cloud' ? (
                  <>
                    <Cloud className="w-3 h-3" /> Live Cloud Connected
                  </>
                ) : (
                  <>
                    <Smartphone className="w-3 h-3" /> Owner Mobile Monitor
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraftCfg(cloudCfg);
              setShowCloudModal(true);
            }}
            className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            title="Cloud Sync Connection Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full max-w-sm space-y-6 my-auto py-6">
          <div className="text-center space-y-1.5">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-black tracking-tight">Owner Mobile Access</h1>
            <p className="text-xs text-slate-400">
              Enter your Owner or Manager PIN to view live receipts, P&amp;L reports, shifts &amp; alerts.
            </p>
          </div>

          {/* PIN Dots */}
          <div className="flex items-center justify-center gap-3.5 py-2">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full transition-all ${
                  pinEntry.length > idx
                    ? 'bg-emerald-400 scale-110 shadow-md shadow-emerald-500/40'
                    : 'bg-slate-800 border border-slate-700'
                }`}
              />
            ))}
          </div>

          {pinError && (
            <div className="text-center text-xs font-bold text-rose-400 bg-rose-950/60 border border-rose-800 rounded-xl px-3 py-2">
              {pinError}
            </div>
          )}

          {syncError && (
            <div className="text-center text-[11px] font-semibold text-amber-300 bg-amber-950/50 border border-amber-800 rounded-xl px-3 py-2">
              {syncError}
            </div>
          )}

          {/* Touch Numeric Keypad */}
          <div className="grid grid-cols-3 gap-3 max-w-[280px] mx-auto">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleKeypadDigit(d)}
                className="h-16 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 border border-slate-800 text-2xl font-black transition cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setPinEntry('');
                setPinError('');
              }}
              className="h-16 rounded-2xl bg-slate-900/60 hover:bg-slate-800 text-xs font-bold text-slate-400 cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => handleKeypadDigit('0')}
              className="h-16 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 border border-slate-800 text-2xl font-black transition cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => setPinEntry((p) => p.slice(0, -1))}
              className="h-16 rounded-2xl bg-slate-900/60 hover:bg-slate-800 flex items-center justify-center text-slate-300 cursor-pointer"
              aria-label="Backspace"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          <div className="text-center text-[11px] text-slate-500">
            Default Demo PINs · Owner: <code className="text-emerald-400 font-bold">1111</code> · Manager:{' '}
            <code className="text-slate-300 font-bold">2222</code>
          </div>
        </div>

        <div className="w-full max-w-sm flex items-center justify-between text-[11px] text-slate-500 pb-2">
          <a href="/" className="inline-flex items-center gap-1 hover:text-slate-300">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to POS
          </a>
          <button
            type="button"
            onClick={() => {
              setDraftCfg(cloudCfg);
              setShowCloudModal(true);
            }}
            className="text-emerald-400 font-bold hover:underline cursor-pointer"
          >
            {dataSource === 'cloud' ? 'Cloud Sync Settings' : 'Connect Cloud Sync'}
          </button>
        </div>

        {/* Cloud Connection Modal on Lock Screen */}
        {showCloudModal && renderCloudSettingsModal()}
      </div>
    );
  }

  // Helper to render the Cloud Sync Settings Modal (shared between lock screen & unlocked app)
  function renderCloudSettingsModal() {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-[2px] sm:p-4"
        onClick={() => setShowCloudModal(false)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-black text-base flex items-center gap-2">
              <Cloud className="w-5 h-5 text-emerald-600" /> Mobile Cloud Connection
            </h3>
            <button
              type="button"
              onClick={() => setShowCloudModal(false)}
              className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Quick 1-Tap Magic Link Paste */}
          <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 space-y-2">
            <div className="font-extrabold text-emerald-900 dark:text-emerald-200">
              Fastest: Paste Magic Setup Link from Shop POS
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={magicLinkPaste}
                onChange={(e) => setMagicLinkPaste(e.target.value)}
                placeholder="https://.../owner#setup=..."
                className="flex-1 px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-950 font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={handleApplyMagicLinkPaste}
                className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-extrabold cursor-pointer shrink-0"
              >
                Pair
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveCloudSettings} className="space-y-3">
            <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-bold cursor-pointer">
              <span>Use Live Supabase Cloud Sync</span>
              <input
                type="checkbox"
                checked={draftCfg.enabled}
                onChange={(e) => setDraftCfg((p) => ({ ...p, enabled: e.target.checked }))}
                className="w-4 h-4 accent-emerald-600 cursor-pointer"
              />
            </label>

            <div>
              <label className="font-bold block mb-1">Supabase Project URL</label>
              <input
                type="url"
                value={draftCfg.supabaseUrl}
                onChange={(e) => setDraftCfg((p) => ({ ...p, supabaseUrl: e.target.value }))}
                placeholder="https://xxxx.supabase.co"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>

            <div>
              <label className="font-bold block mb-1">Supabase Anon Key</label>
              <input
                type="password"
                value={draftCfg.supabaseAnonKey}
                onChange={(e) => setDraftCfg((p) => ({ ...p, supabaseAnonKey: e.target.value }))}
                placeholder="eyJhbGciOi..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold block mb-1">Store Code</label>
                <input
                  type="text"
                  value={draftCfg.storeCode}
                  onChange={(e) => setDraftCfg((p) => ({ ...p, storeCode: e.target.value }))}
                  placeholder="freshmart-main"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Sync Secret</label>
                <input
                  type="password"
                  value={draftCfg.syncSecret}
                  onChange={(e) => setDraftCfg((p) => ({ ...p, syncSecret: e.target.value }))}
                  placeholder="FM-..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer"
              >
                Save &amp; Connect
              </button>
              <button
                type="button"
                onClick={() => setShowCloudModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ============================================================================
  // RENDER 2: UNLOCKED OWNER MOBILE MONITOR PWA
  // ============================================================================
  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24">
      {/* Sticky Mobile Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-2xl mx-auto px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-sm shadow-xs shrink-0">
                FM
              </div>
              <div className="min-w-0">
                <div className="font-black text-sm leading-tight truncate">{businessName}</div>
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold">
                  {dataSource === 'cloud' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Live Cloud
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                      <CloudOff className="w-3 h-3" /> Local Preview
                    </span>
                  )}
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-500 truncate">
                    {lastSyncedAt
                      ? `Updated ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                      : 'Syncing...'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void loadData(false)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                title="Refresh Live Data"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-emerald-600' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                title="Toggle Dark / Light Mode"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftCfg(cloudCfg);
                  setShowCloudModal(true);
                }}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                title="Cloud Sync Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleLock}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                title={`Lock (${unlockedUser.name})`}
              >
                <Lock className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Branch Filter Strip + Owner Identity */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setBranchFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                  branchFilter === 'all'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                All Branches
              </button>
              {(snapshot?.branches ?? []).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBranchFilter(b.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                    branchFilter === b.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {b.name}
                </button>
              ))}
            </div>
            <span className="text-[10.5px] font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0 hidden sm:inline">
              {unlockedUser.name}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-2xl mx-auto px-3.5 py-4 space-y-4">
        {/* Local Mode Setup Banner */}
        {dataSource === 'local' && (
          <div className="flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs">
            <div className="text-blue-900 dark:text-blue-200">
              <span className="font-extrabold">Local Preview Mode:</span> Showing this browser&apos;s POS data. Connect free <strong>Supabase Cloud Sync</strong> to view live from your phone anywhere.
            </div>
            <button
              type="button"
              onClick={() => {
                setDraftCfg(cloudCfg);
                setShowCloudModal(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-blue-600 text-white font-bold text-[11px] shrink-0 cursor-pointer"
            >
              Connect
            </button>
          </div>
        )}

        {/* Sync Error Alert */}
        {syncError && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 font-semibold">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => void loadData(false)}
              className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {loading && !snapshot ? (
          <div className="py-20 text-center space-y-3">
            <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin mx-auto" />
            <div className="text-sm font-bold text-slate-500">Loading Live Store Data...</div>
          </div>
        ) : !snapshot ? (
          <div className="py-16 text-center space-y-3 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6">
            <CloudOff className="w-10 h-10 text-slate-400 mx-auto" />
            <div className="font-black text-base">No Store Snapshot Yet</div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              On your Shop POS PC, go to <strong>Settings → Owner Mobile Cloud Sync</strong> and click <strong>Save &amp; Push Live Data Now</strong>.
            </p>
            <button
              type="button"
              onClick={() => void loadData(false)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-extrabold text-xs cursor-pointer"
            >
              Check Again
            </button>
          </div>
        ) : (
          <>
            {/* ============================================================== */}
            {/* TAB 1: OVERVIEW                                                */}
            {/* ============================================================== */}
            {activeTab === 'overview' && (
              <div className="space-y-4">
                {/* Today's Hero Revenue & Profit Card */}
                <div className="rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-900 text-white p-5 shadow-lg shadow-emerald-900/20 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                        Today&apos;s Live Sales ({todayIsoDate()})
                      </div>
                      <div className="text-3xl font-black tracking-tight mt-1 tabular-nums">
                        {formatMoney(todayStats.revenueCents, sym)}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-xl bg-white/15 backdrop-blur-xs text-xs font-extrabold tabular-nums">
                      {todayStats.count} {todayStats.count === 1 ? 'Bill' : 'Bills'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/15">
                    <div>
                      <div className="text-[10px] font-semibold text-emerald-200 uppercase">Net Profit</div>
                      <div className="font-black text-sm sm:text-base mt-0.5 tabular-nums">
                        {formatMoney(todayStats.netProfitCents, sym, 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold text-emerald-200 uppercase">Gross Margin</div>
                      <div className="font-black text-sm sm:text-base mt-0.5 tabular-nums">
                        {todayStats.marginPct.toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold text-emerald-200 uppercase">Avg Bill</div>
                      <div className="font-black text-sm sm:text-base mt-0.5 tabular-nums">
                        {formatMoney(todayStats.avgBasketCents, sym, 0)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2x2 Quick Cash & Shift Metrics */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                      <Coins className="w-3.5 h-3.5 text-emerald-600" /> Cash Today
                    </div>
                    <div className="font-black text-lg text-slate-900 dark:text-white mt-1 tabular-nums">
                      {formatMoney(todayStats.cashCents, sym, 0)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                      <CreditCard className="w-3.5 h-3.5 text-blue-600" /> Card / QR / Digital
                    </div>
                    <div className="font-black text-lg text-slate-900 dark:text-white mt-1 tabular-nums">
                      {formatMoney(todayStats.nonCashCents, sym, 0)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCashStockSubTab('cash');
                      setActiveTab('cash_stock');
                    }}
                    className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-emerald-400 transition cursor-pointer"
                  >
                    <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                      <Wallet className="w-3.5 h-3.5 text-indigo-600" /> Open Shifts ({openShiftsLive.length})
                    </div>
                    <div className="font-black text-lg text-slate-900 dark:text-white mt-1 tabular-nums">
                      {formatMoney(
                        openShiftsLive.reduce((a, x) => a + x.expectedCashCents, 0),
                        sym,
                        0
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">Expected in drawers</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportRange('all');
                      setActiveTab('reports');
                    }}
                    className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-emerald-400 transition cursor-pointer"
                  >
                    <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                      <BarChart3 className="w-3.5 h-3.5 text-amber-600" /> All-Time Bills
                    </div>
                    <div className="font-black text-lg text-slate-900 dark:text-white mt-1 tabular-nums">
                      {branchSales.length}
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      {formatMoney(
                        branchSales.reduce((a, s) => a + s.grandTotalCents, 0),
                        sym,
                        0
                      )}
                    </div>
                  </button>
                </div>

                {/* Urgent Attention Strip */}
                {(pendingApprovals.length > 0 ||
                  unackFraudAlerts.length > 0 ||
                  stockHealth.negativeItems.length > 0 ||
                  stockHealth.expiredBatches.length > 0 ||
                  stockHealth.nearExpiryBatches.length > 0) && (
                  <div className="space-y-2">
                    <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500 px-1">
                      Needs Your Attention
                    </div>
                    <div className="space-y-2">
                      {pendingApprovals.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('security')}
                          className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-rose-600 text-white shadow-md shadow-rose-600/20 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 text-left">
                            <ShieldAlert className="w-5 h-5 shrink-0 animate-pulse" />
                            <div>
                              <div className="font-black text-sm">
                                {pendingApprovals.length} Pending Remote Approval{pendingApprovals.length > 1 ? 's' : ''}
                              </div>
                              <div className="text-[11px] text-rose-100">
                                Cashier is waiting — tap to Approve or Deny now
                              </div>
                            </div>
                          </div>
                          <ChevronRight className="w-5 h-5 shrink-0" />
                        </button>
                      )}

                      {unackFraudAlerts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('security')}
                          className="w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 text-left text-xs">
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>
                              <strong>{unackFraudAlerts.length} Security / Fraud Alert{unackFraudAlerts.length > 1 ? 's' : ''}</strong> unread
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 shrink-0" />
                        </button>
                      )}

                      {(stockHealth.negativeItems.length > 0 || stockHealth.expiredBatches.length > 0) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCashStockSubTab('stock');
                            setActiveTab('cash_stock');
                          }}
                          className="w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 text-left text-xs">
                            <Boxes className="w-4 h-4 text-rose-600 shrink-0" />
                            <span>
                              <strong>{stockHealth.negativeItems.length}</strong> Negative Stock ·{' '}
                              <strong>{stockHealth.expiredBatches.length}</strong> Expired ·{' '}
                              <strong>{stockHealth.nearExpiryBatches.length}</strong> Expiring Soon
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Latest Billed Receipts Quick Feed */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
                      Latest Billed Receipts
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('receipts')}
                      className="text-xs font-bold text-emerald-600 dark:text-emerald-400 cursor-pointer"
                    >
                      View All ({branchSales.length}) →
                    </button>
                  </div>
                  {branchSales.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      No billed receipts yet for this branch.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {branchSales.slice(0, 6).map((sale) => renderReceiptCard(sale))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 2: ALL BILLED RECEIPTS                                     */}
            {/* ============================================================== */}
            {activeTab === 'receipts' && (
              <div className="space-y-3">
                {/* Search Input */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={receiptSearch}
                    onChange={(e) => setReceiptSearch(e.target.value)}
                    placeholder="Search invoice #, cashier, customer, or item..."
                    className="w-full pl-10 pr-9 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  {receiptSearch && (
                    <button
                      type="button"
                      onClick={() => setReceiptSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Date & Payment Filter Chips */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {(
                      [
                        ['today', 'Today'],
                        ['week', '7 Days'],
                        ['month', '30 Days'],
                        ['all', 'All Time'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setReceiptDatePreset(id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                          receiptDatePreset === id
                            ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {[
                      { id: 'all', label: 'All Payments' },
                      { id: 'cash', label: 'Cash' },
                      { id: 'card', label: 'Card' },
                      { id: 'lanka_qr', label: 'LankaQR' },
                      { id: 'store_credit', label: 'Credit' },
                      { id: 'edited_or_disc', label: 'Edited / Discounted' },
                    ].map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setReceiptPaymentFilter(chip.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                          receiptPaymentFilter === chip.id
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-400'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Filtered Summary Bar */}
                <div className="flex items-center justify-between px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-900 text-white text-xs border border-slate-800">
                  <span className="font-bold">{filteredReceipts.length} Receipts</span>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span>
                      Total:{' '}
                      <strong className="text-emerald-400">
                        {formatMoney(filteredReceiptTotals.revenueCents, sym, 0)}
                      </strong>
                    </span>
                    <span>
                      Profit:{' '}
                      <strong className="text-sky-400">
                        {formatMoney(filteredReceiptTotals.profitCents, sym, 0)}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Receipts List */}
                {filteredReceipts.length === 0 ? (
                  <div className="p-10 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    No receipts match these filters.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredReceipts.map((sale) => renderReceiptCard(sale))}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 3: COMPLETE REPORTS & P&L                                  */}
            {/* ============================================================== */}
            {activeTab === 'reports' && (
              <div className="space-y-4">
                {/* Date Presets */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {(
                      [
                        ['today', 'Today'],
                        ['week', '7 Days'],
                        ['month', '30 Days'],
                        ['all', 'All Time'],
                        ['custom', 'Custom Dates'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setReportRange(id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                          reportRange === id
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {reportRange === 'custom' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={customFrom}
                        onChange={(e) => setCustomFrom(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold"
                      />
                      <input
                        type="date"
                        value={customTo}
                        onChange={(e) => setCustomTo(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold"
                      />
                    </div>
                  )}
                </div>

                {/* Live Profit & Loss (P&L) Card */}
                <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-black text-sm flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-emerald-600" /> Profit &amp; Loss Statement
                    </h2>
                    <span className="text-[11px] font-bold text-slate-500">
                      {reportAnalytics.billCount} Bills
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Gross Sales Revenue</span>
                      <span className="font-extrabold tabular-nums">
                        {formatMoney(reportAnalytics.grossSalesCents, sym)}
                      </span>
                    </div>
                    {reportAnalytics.returnsCents > 0 && (
                      <div className="flex justify-between text-rose-600">
                        <span>Less: Customer Returns / Refunds</span>
                        <span className="font-bold tabular-nums">
                          -{formatMoney(reportAnalytics.returnsCents, sym)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Less: Cost of Goods Sold (COGS)</span>
                      <span className="font-bold tabular-nums">
                        -{formatMoney(reportAnalytics.totalCostCents, sym)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800 font-bold">
                      <span>Gross Profit ({reportAnalytics.grossMarginPct.toFixed(1)}%)</span>
                      <span className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatMoney(reportAnalytics.grossProfitCents, sym)}
                      </span>
                    </div>
                    {reportAnalytics.otherIncomeCents > 0 && (
                      <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                        <span>Add: Other Income</span>
                        <span className="font-bold tabular-nums">
                          +{formatMoney(reportAnalytics.otherIncomeCents, sym)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-rose-600">
                      <span>Less: Operating Expenses</span>
                      <span className="font-bold tabular-nums">
                        -{formatMoney(reportAnalytics.operatingExpensesCents, sym)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2.5 border-t-2 border-slate-200 dark:border-slate-700 text-sm font-black">
                      <span>Net Profit</span>
                      <span
                        className={`tabular-nums ${
                          reportAnalytics.netProfitCents < 0 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {formatMoney(reportAnalytics.netProfitCents, sym)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950">
                      <div className="text-slate-500">Tax / VAT Collected</div>
                      <div className="font-black text-sm mt-0.5 tabular-nums">
                        {formatMoney(reportAnalytics.totalTaxCents, sym)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950">
                      <div className="text-slate-500">Discounts Granted</div>
                      <div className="font-black text-sm mt-0.5 tabular-nums text-amber-600">
                        {formatMoney(reportAnalytics.totalDiscountsCents, sym)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sales & Profit Trend Chart */}
                {reportAnalytics.trendData.length > 0 && (
                  <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="font-black text-sm">
                      {reportRange === 'today' ? 'Hourly Sales & Profit' : 'Sales & Profit Trend'} ({sym})
                    </div>
                    <div className="h-48 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={reportAnalytics.trendData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                          <defs>
                            <linearGradient id="ownerSalesGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#059669" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                          <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Area
                            type="monotone"
                            dataKey="sales"
                            name="Sales"
                            stroke="#059669"
                            strokeWidth={2.5}
                            fill="url(#ownerSalesGrad)"
                          />
                          <Area
                            type="monotone"
                            dataKey="profit"
                            name="Profit"
                            stroke="#2563eb"
                            strokeWidth={2}
                            fill="transparent"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Payment Methods Breakdown */}
                <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="font-black text-sm flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-blue-600" /> Payment Methods
                  </div>
                  {reportAnalytics.paymentBreakdown.length === 0 ? (
                    <div className="text-xs text-slate-500">No payments in this period.</div>
                  ) : (
                    <div className="space-y-2.5">
                      {reportAnalytics.paymentBreakdown.map((pm) => {
                        const pct =
                          reportAnalytics.grossSalesCents > 0
                            ? Math.min(100, (pm.amountCents / reportAnalytics.grossSalesCents) * 100)
                            : 0;
                        return (
                          <div key={pm.method} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="font-bold">
                                {PAYMENT_LABELS[pm.method] ?? pm.method}{' '}
                                <span className="text-slate-400 font-normal">({pm.count})</span>
                              </span>
                              <span className="font-black tabular-nums">
                                {formatMoney(pm.amountCents, sym)} · {pct.toFixed(0)}%
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-600"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Cashier Performance */}
                <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="font-black text-sm flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-indigo-600" /> Staff / Cashier Performance
                  </div>
                  {reportAnalytics.cashierStats.length === 0 ? (
                    <div className="text-xs text-slate-500">No cashier bills in this period.</div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {reportAnalytics.cashierStats.map((c) => (
                        <div key={c.name} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{c.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {c.bills} bills · Disc: {formatMoney(c.discountsCents, sym, 0)}
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="font-black text-slate-900 dark:text-white">
                              {formatMoney(c.salesCents, sym)}
                            </div>
                            <div className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">
                              Profit {formatMoney(c.profitCents, sym, 0)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Top Selling Products */}
                <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="font-black text-sm flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-emerald-600" /> Top Selling Products
                  </div>
                  {reportAnalytics.topProducts.length === 0 ? (
                    <div className="text-xs text-slate-500">No product sales in this period.</div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {reportAnalytics.topProducts.map((p, idx) => (
                        <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 font-black text-[10px] flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold truncate">{p.name}</div>
                              <div className="text-[10.5px] text-slate-500">
                                Sold: {p.qty} {p.unit}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <div className="font-black">{formatMoney(p.revCents, sym, 0)}</div>
                            <div className="text-[10px] font-bold text-emerald-600">
                              +{formatMoney(p.profitCents, sym, 0)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Branch Comparison (when viewing All Branches) */}
                {branchFilter === 'all' && reportAnalytics.branchStats.length > 1 && (
                  <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="font-black text-sm flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-sky-600" /> Branch Comparison
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {reportAnalytics.branchStats.map((b) => (
                        <div key={b.branchId} className="py-2 flex justify-between text-xs">
                          <div>
                            <div className="font-bold">{b.name}</div>
                            <div className="text-[10.5px] text-slate-500">{b.bills} bills</div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="font-black">{formatMoney(b.revCents, sym)}</div>
                            <div className="text-[10.5px] font-bold text-emerald-600">
                              Profit {formatMoney(b.profitCents, sym, 0)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Receivables & Payables */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-bold text-slate-500">Customer Credit Due</div>
                    <div className="font-black text-base text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
                      {formatMoney(reportAnalytics.receivablesCents, sym, 0)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-bold text-slate-500">Supplier Payables Due</div>
                    <div className="font-black text-base text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                      {formatMoney(reportAnalytics.payablesCents, sym, 0)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 4: CASH SHIFTS, EXPENSES & INVENTORY ALERTS                */}
            {/* ============================================================== */}
            {activeTab === 'cash_stock' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCashStockSubTab('cash')}
                    className={`py-2.5 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                      cashStockSubTab === 'cash'
                        ? 'bg-white dark:bg-emerald-600 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Cash Shifts &amp; Expenses
                  </button>
                  <button
                    type="button"
                    onClick={() => setCashStockSubTab('stock')}
                    className={`py-2.5 rounded-xl text-xs font-extrabold cursor-pointer transition ${
                      cashStockSubTab === 'stock'
                        ? 'bg-white dark:bg-emerald-600 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Stock &amp; Expiry ({stockHealth.negativeItems.length + stockHealth.expiredBatches.length})
                  </button>
                </div>

                {cashStockSubTab === 'cash' ? (
                  <div className="space-y-4">
                    {/* Open Shifts */}
                    <div className="space-y-2">
                      <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500 px-1">
                        Active Open Cash Shifts ({openShiftsLive.length})
                      </div>
                      {openShiftsLive.length === 0 ? (
                        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-center">
                          No open cash shifts right now.
                        </div>
                      ) : (
                        openShiftsLive.map(({ shift, billCount, cashSalesCents, cashOutMoves, expectedCashCents }) => (
                          <div
                            key={shift.id}
                            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border-2 border-emerald-200 dark:border-emerald-900 space-y-2.5 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-black text-sm flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                  {shift.cashierName}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {branchesById.get(shift.branchId)?.name ?? shift.branchId} ·{' '}
                                  {countersById.get(shift.counterId)?.name ?? shift.counterId} · Opened{' '}
                                  {new Date(shift.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-[10px] font-bold uppercase text-slate-400">Expected Drawer</div>
                                <div className="font-black text-base text-emerald-700 dark:text-emerald-400 tabular-nums">
                                  {formatMoney(expectedCashCents, sym)}
                                </div>
                              </div>
                            </div>
                            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                              <div>
                                <span className="text-slate-400 block">Float</span>
                                <strong className="tabular-nums">{formatMoney(shift.openingFloatCents, sym, 0)}</strong>
                              </div>
                              <div>
                                <span className="text-slate-400 block">Cash ({billCount} bills)</span>
                                <strong className="tabular-nums">{formatMoney(cashSalesCents, sym, 0)}</strong>
                              </div>
                              <div>
                                <span className="text-slate-400 block">Drops / Out</span>
                                <strong className="tabular-nums">{formatMoney(cashOutMoves, sym, 0)}</strong>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Closed Shifts & Blind Variance */}
                    <div className="space-y-2">
                      <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500 px-1">
                        Closed Shifts &amp; Cash Variance ({closedShifts.length})
                      </div>
                      {closedShifts.length === 0 ? (
                        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-center">
                          No closed shifts recorded yet.
                        </div>
                      ) : (
                        closedShifts.slice(0, 15).map((sh) => {
                          const variance = sh.varianceCents ?? 0;
                          return (
                            <div
                              key={sh.id}
                              className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-bold">{sh.cashierName}</div>
                                <div className="text-[10.5px] text-slate-500">
                                  Closed {sh.closedAt ? new Date(sh.closedAt).toLocaleString() : '—'}
                                </div>
                                <div className="text-[10.5px] text-slate-500 mt-0.5 tabular-nums">
                                  Expected {formatMoney(sh.expectedCashCents ?? 0, sym, 0)} · Counted{' '}
                                  {formatMoney(sh.countedCashCents ?? 0, sym, 0)}
                                </div>
                              </div>
                              <span
                                className={`px-2.5 py-1 rounded-xl font-black text-xs tabular-nums shrink-0 ${
                                  variance === 0
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : variance < 0
                                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                }`}
                              >
                                {variance === 0
                                  ? 'Exact'
                                  : `${variance > 0 ? '+' : ''}${formatMoney(variance, sym, 0)}`}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Recent Cash Movements & Expenses */}
                    <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="font-black text-sm">Cash Movements &amp; Drawer Kicks</div>
                      {branchCashMovements.length === 0 ? (
                        <div className="text-xs text-slate-500">No cash movements logged.</div>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {branchCashMovements.slice(0, 12).map((m) => (
                            <div key={m.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <div className="font-bold capitalize flex items-center gap-1.5">
                                  {m.type.replace(/_/g, ' ')}
                                  {m.type === 'no_sale_open' && (
                                    <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[9.5px] font-extrabold">
                                      AUDIT
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10.5px] text-slate-500 truncate">
                                  {m.reason} · {m.userName} · {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              </div>
                              <div className="font-black tabular-nums shrink-0">
                                {m.amountCents > 0 ? formatMoney(m.amountCents, sym, 0) : '—'}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="font-black text-sm">Recent Expenses &amp; Income</div>
                      {branchExpenses.length === 0 ? (
                        <div className="text-xs text-slate-500">No expenses logged.</div>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {branchExpenses.slice(0, 12).map((ex) => (
                            <div key={ex.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <div className="font-bold truncate">{ex.category}</div>
                                <div className="text-[10.5px] text-slate-500 truncate">
                                  {ex.description} · {ex.date}
                                </div>
                              </div>
                              <span
                                className={`font-black tabular-nums shrink-0 ${
                                  ex.kind === 'expense' ? 'text-rose-600' : 'text-emerald-600'
                                }`}
                              >
                                {ex.kind === 'expense' ? '-' : '+'}
                                {formatMoney(ex.amountCents, sym, 0)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Inventory Valuation */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-bold text-slate-500">Stock Cost Value</div>
                        <div className="font-black text-base text-slate-900 dark:text-white mt-1 tabular-nums">
                          {formatMoney(stockHealth.totalCostValueCents, sym, 0)}
                        </div>
                        <div className="text-[10px] text-slate-400">{stockHealth.skuCount} active SKUs</div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-bold text-slate-500">Retail Value</div>
                        <div className="font-black text-base text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                          {formatMoney(stockHealth.totalRetailValueCents, sym, 0)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Est. Profit {formatMoney(stockHealth.totalRetailValueCents - stockHealth.totalCostValueCents, sym, 0)}
                        </div>
                      </div>
                    </div>

                    {/* Negative Stock Items */}
                    <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="font-black text-sm text-rose-600 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" /> Negative / Deficit Stock ({stockHealth.negativeItems.length})
                      </div>
                      {stockHealth.negativeItems.length === 0 ? (
                        <div className="text-xs text-emerald-600 font-semibold">
                          All items have zero or positive stock!
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {stockHealth.negativeItems.map((item, idx) => (
                            <div key={`${item.product.id}-${idx}`} className="py-2 flex justify-between items-center text-xs">
                              <div>
                                <div className="font-bold">{item.product.name}</div>
                                <div className="text-[10.5px] text-slate-500">
                                  {item.branchName} · SKU {item.product.sku}
                                </div>
                              </div>
                              <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-700 font-black tabular-nums">
                                {item.stock} {item.product.unit}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Expired & Near-Expiry Batches */}
                    <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="font-black text-sm flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-amber-600" /> Expiry Watch (
                        {stockHealth.expiredBatches.length} Expired · {stockHealth.nearExpiryBatches.length} ≤14d)
                      </div>
                      {stockHealth.expiredBatches.length === 0 && stockHealth.nearExpiryBatches.length === 0 ? (
                        <div className="text-xs text-emerald-600 font-semibold">
                          No expired or near-expiry batches!
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {stockHealth.expiredBatches.map((b) => {
                            const prod = productsById.get(b.productId);
                            return (
                              <div
                                key={b.id}
                                className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex justify-between items-center text-xs"
                              >
                                <div>
                                  <div className="font-bold text-rose-900 dark:text-rose-200">
                                    {prod?.name ?? b.productId}
                                  </div>
                                  <div className="text-[10.5px] text-rose-700 dark:text-rose-300">
                                    Batch {b.batchNumber} · Expired {b.expiryDate}
                                  </div>
                                </div>
                                <span className="font-black text-rose-700 tabular-nums">
                                  {b.qtyOnHand} {prod?.unit ?? ''}
                                </span>
                              </div>
                            );
                          })}
                          {stockHealth.nearExpiryBatches.map((b) => {
                            const prod = productsById.get(b.productId);
                            const left = daysUntil(b.expiryDate);
                            return (
                              <div
                                key={b.id}
                                className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex justify-between items-center text-xs"
                              >
                                <div>
                                  <div className="font-bold text-amber-900 dark:text-amber-200">
                                    {prod?.name ?? b.productId}
                                  </div>
                                  <div className="text-[10.5px] text-amber-700 dark:text-amber-300">
                                    Batch {b.batchNumber} · {left !== null ? `${left}d left` : b.expiryDate}
                                  </div>
                                </div>
                                <span className="font-black text-amber-800 dark:text-amber-300 tabular-nums">
                                  {b.qtyOnHand} {prod?.unit ?? ''}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Low Stock Reorder List */}
                    <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="font-black text-sm flex items-center gap-1.5">
                        <Boxes className="w-4 h-4 text-amber-600" /> Low Stock Reorder Alerts (
                        {stockHealth.lowStockItems.length})
                      </div>
                      {stockHealth.lowStockItems.length === 0 ? (
                        <div className="text-xs text-emerald-600 font-semibold">
                          All items are above reorder level.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {stockHealth.lowStockItems.slice(0, 20).map((item, idx) => (
                            <div key={`${item.product.id}-${idx}`} className="py-2 flex justify-between items-center text-xs">
                              <div>
                                <div className="font-bold">{item.product.name}</div>
                                <div className="text-[10.5px] text-slate-500">
                                  {item.branchName} · Reorder at ≤{item.product.reorderLevel}
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 font-black tabular-nums">
                                {item.stock} {item.product.unit}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 5: SECURITY, LIVE REMOTE APPROVALS & AUDIT LOG             */}
            {/* ============================================================== */}
            {activeTab === 'security' && (
              <div className="space-y-4">
                {/* Live Remote Approval Requests */}
                <div className="space-y-2.5">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500 px-1 flex items-center justify-between">
                    <span>Remote Approval Queue ({pendingApprovals.length} Pending)</span>
                    {dataSource === 'cloud' && (
                      <span className="text-emerald-600 font-bold normal-case">Live 2-Way Sync</span>
                    )}
                  </div>

                  {branchApprovals.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                      No remote approval requests yet. When a cashier requests a void, discount, or negative-stock override, it appears right here!
                    </div>
                  ) : (
                    branchApprovals.slice(0, 20).map((req) => (
                      <div
                        key={req.id}
                        className={`p-4 rounded-2xl border space-y-3 text-xs ${
                          req.status === 'pending'
                            ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-black text-sm text-slate-900 dark:text-white">
                              {req.requestedByName}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                              {req.summary}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-1">
                              {new Date(req.createdAt).toLocaleString()} · {branchesById.get(req.branchId)?.name ?? req.branchId}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase shrink-0 ${
                              req.status === 'pending'
                                ? 'bg-amber-200 text-amber-900'
                                : req.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>

                        {req.status === 'pending' ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={resolvingId === req.id}
                              onClick={() => void handleResolveApproval(req.id, 'approved')}
                              className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-4 h-4" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={resolvingId === req.id}
                              onClick={() => void handleResolveApproval(req.id, 'denied')}
                              className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <XCircle className="w-4 h-4" /> Deny
                            </button>
                          </div>
                        ) : (
                          <div className="text-[10.5px] text-slate-500">
                            Resolved by <strong>{req.resolvedBy ?? 'Manager'}</strong>{' '}
                            {req.resolvedAt ? `at ${new Date(req.resolvedAt).toLocaleTimeString()}` : ''}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Fraud & Loss Prevention Alerts */}
                <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="font-black text-sm flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-600" /> Fraud &amp; Loss Prevention Alerts (
                    {unackFraudAlerts.length} Unread)
                  </div>
                  {branchFraudAlerts.length === 0 ? (
                    <div className="text-xs text-emerald-600 font-semibold">
                      No suspicious activity alerts detected.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {branchFraudAlerts.slice(0, 15).map((f) => (
                        <div
                          key={f.id}
                          className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                            f.acknowledged
                              ? 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 opacity-70'
                              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
                          }`}
                        >
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{f.title}</div>
                            {f.details && (
                              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                {f.details}
                              </div>
                            )}
                            <div className="text-[10.5px] text-slate-500 mt-0.5">
                              {f.cashierName} · {new Date(f.createdAt).toLocaleString()}
                            </div>
                          </div>
                          {!f.acknowledged ? (
                            <button
                              type="button"
                              onClick={() => void handleAcknowledgeFraud(f.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white font-bold text-[10.5px] shrink-0 cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Security Audit Log */}
                <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="font-black text-sm flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-indigo-600" /> Security Audit Trail ({filteredAuditLogs.length})
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {(
                      [
                        ['all', 'All'],
                        ['price', 'Price Overrides'],
                        ['void', 'Voids / Returns'],
                        ['drawer', 'Drawer / Cash'],
                        ['catalog', 'Catalog / GRN'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setAuditFilter(id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                          auditFilter === id
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {filteredAuditLogs.length === 0 ? (
                    <div className="text-xs text-slate-500">No audit entries in this filter.</div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredAuditLogs.slice(0, 40).map((log) => (
                        <div key={log.id} className="py-2.5 space-y-0.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-mono font-extrabold text-[11px] ${
                                log.severity === 'critical'
                                  ? 'text-rose-600'
                                  : log.severity === 'warning'
                                  ? 'text-amber-600'
                                  : 'text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {log.action}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(log.createdAt).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400">
                            By <strong>{log.userName}</strong>
                            {log.oldValue || log.newValue ? (
                              <>
                                {' '}
                                · {log.oldValue ? `${log.oldValue} → ` : ''}
                                <strong className="text-slate-900 dark:text-white">{log.newValue}</strong>
                              </>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-2xl mx-auto grid grid-cols-5 px-1 py-1.5">
          {(
            [
              { id: 'overview', label: 'Overview', icon: LayoutDashboard, badge: 0 },
              { id: 'receipts', label: 'Receipts', icon: Receipt, badge: 0 },
              { id: 'reports', label: 'Reports', icon: BarChart3, badge: 0 },
              {
                id: 'cash_stock',
                label: 'Cash/Stock',
                icon: Wallet,
                badge: stockHealth.negativeItems.length + stockHealth.expiredBatches.length,
              },
              { id: 'security', label: 'Security', icon: Shield, badge: securityBadgeCount },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl transition cursor-pointer ${
                  active
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <div className="relative">
                  <Icon className={`w-5 h-5 ${active ? 'stroke-[2.5]' : ''}`} />
                  {item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9.5px] font-black flex items-center justify-center">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] mt-0.5 ${active ? 'font-extrabold' : 'font-semibold'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Receipt Details Bottom Sheet / Drawer */}
      {selectedReceipt && (
        <OwnerReceiptDrawer
          sale={selectedReceipt}
          businessName={businessName}
          currencySymbol={sym}
          branch={branchesById.get(selectedReceipt.branchId)}
          productsById={productsById}
          onClose={() => setSelectedReceipt(null)}
        />
      )}

      {/* Cloud Sync Settings Modal */}
      {showCloudModal && renderCloudSettingsModal()}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl shadow-xl text-xs font-extrabold max-w-[90vw] ${
            toastMsg.type === 'error'
              ? 'bg-rose-600 text-white'
              : toastMsg.type === 'success'
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900 text-white'
          }`}
        >
          {toastMsg.text}
        </div>
      )}
    </div>
  );

  // Reusable Receipt Card Renderer
  function renderReceiptCard(sale: Sale) {
    const profit = sale.grandTotalCents - sale.totalCostCents;
    const edited = saleHasEditedPrice(sale);
    const totalDisc =
      sale.itemDiscountTotalCents + sale.promoDiscountTotalCents + sale.billDiscountCents;

    return (
      <button
        key={sale.id}
        type="button"
        onClick={() => setSelectedReceipt(sale)}
        className="w-full text-left p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 active:scale-[0.99] transition space-y-1.5 cursor-pointer"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono font-black text-xs text-slate-900 dark:text-white">
                {sale.invoiceNo}
              </span>
              {edited && (
                <span className="px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9.5px] font-extrabold">
                  Edited Price
                </span>
              )}
              {sale.items.some((it) => it.negativeQtyDeficit > 0) && (
                <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[9.5px] font-extrabold">
                  Neg Stock
                </span>
              )}
              {totalDisc > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-extrabold">
                  -{formatMoney(totalDisc, sym, 0)}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {new Date(sale.createdAt).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              · {sale.cashierName} · {sale.items.length} item{sale.items.length > 1 ? 's' : ''}
            </div>
          </div>

          <div className="text-right shrink-0 tabular-nums">
            <div className="font-black text-sm text-slate-900 dark:text-white">
              {formatMoney(sale.grandTotalCents, sym)}
            </div>
            <div
              className={`text-[10.5px] font-bold ${
                profit < 0 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              Profit {profit >= 0 ? '+' : ''}
              {formatMoney(profit, sym, 0)}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[10.5px] text-slate-500">
          <span className="truncate">
            {sale.items
              .slice(0, 2)
              .map((it) => it.name)
              .join(', ')}
            {sale.items.length > 2 ? ` +${sale.items.length - 2} more` : ''}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {sale.payments.map((p, idx) => (
              <span
                key={idx}
                className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[9.5px]"
              >
                {PAYMENT_LABELS[p.method] ?? p.method}
              </span>
            ))}
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </div>
      </button>
    );
  }
};
