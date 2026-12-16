import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  Bell,
  Boxes,
  ClipboardCheck,
  CloudOff,
  Coins,
  FileText,
  Globe,
  Landmark,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  Package,
  RotateCcw,
  Settings,
  Shield,
  ShoppingCart,
  Smartphone,
  Sun,
  Tag,
  Truck,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { db } from './db/database';
import { PosProvider, usePos, type NavSection } from './context/PosContext';
import { t, type TranslationKey } from './lib/i18n';
import type { LanguageCode } from './types/pos';
import { CheckoutScreen } from './components/checkout/CheckoutScreen';
import { CustomerDisplayPage } from './components/checkout/CustomerDisplayPage';
import { SelfCheckoutKiosk } from './components/checkout/SelfCheckoutKiosk';
import { CatalogScreen } from './components/catalog/CatalogScreen';
import { ReturnsScreen } from './components/returns/ReturnsScreen';
import { CustomersScreen } from './components/crm/CustomersScreen';
import { SuppliersScreen } from './components/crm/SuppliersScreen';
import { InventoryScreen } from './components/inventory/InventoryScreen';
import { PurchasingGrnScreen } from './components/purchasing/PurchasingGrnScreen';
import { PayablesScreen } from './components/payables/PayablesScreen';
import { QuotesOrdersScreen } from './components/sales/QuotesOrdersScreen';
import { FinanceScreen } from './components/finance/FinanceScreen';
import { ReportsDashboardScreen } from './components/reports/ReportsDashboardScreen';
import { StaffSecurityScreen } from './components/staff/StaffSecurityScreen';
import { OmnichannelScreen } from './components/omnichannel/OmnichannelScreen';
import { SettingsHardwareScreen } from './components/settings/SettingsHardwareScreen';
import { OwnerMonitorPage } from './components/owner/OwnerMonitorPage';
import {
  LockScreenOverlay,
  SetupWizardModal,
  SwitchCashierModal,
} from './components/layout/SetupWizardAndModals';

interface NavItemDef {
  id: NavSection;
  labelKey: TranslationKey;
  icon: React.ReactNode;
  visible: (perm: NonNullable<ReturnType<typeof usePos>['activeUser']>['permissions'], mod: NonNullable<ReturnType<typeof usePos>['settings']>['modules']) => boolean;
}

const NAV_ITEMS: NavItemDef[] = [
  { id: 'checkout', labelKey: 'navCheckout', icon: <ShoppingCart className="w-4 h-4" />, visible: (p) => p.canCheckout },
  { id: 'dashboard', labelKey: 'navDashboard', icon: <LayoutDashboard className="w-4 h-4" />, visible: (p) => p.canViewReports },
  { id: 'catalog', labelKey: 'navCatalog', icon: <Package className="w-4 h-4" />, visible: (p) => p.canManageCatalog },
  { id: 'inventory', labelKey: 'navInventory', icon: <Boxes className="w-4 h-4" />, visible: (p) => p.canManageCatalog || p.canManagePurchasing },
  { id: 'purchasing', labelKey: 'navPurchasing', icon: <ClipboardCheck className="w-4 h-4" />, visible: (p) => p.canManagePurchasing || p.canApproveGrn },
  { id: 'payables', labelKey: 'navPayables', icon: <Landmark className="w-4 h-4" />, visible: (p) => p.canManagePayables },
  { id: 'returns', labelKey: 'navReturns', icon: <RotateCcw className="w-4 h-4" />, visible: (p) => p.canProcessReturn },
  { id: 'customers', labelKey: 'navCustomers', icon: <Users className="w-4 h-4" />, visible: (p) => p.canCheckout || p.canViewFinance },
  { id: 'suppliers', labelKey: 'navSuppliers', icon: <Truck className="w-4 h-4" />, visible: (p) => p.canManagePurchasing || p.canManagePayables },
  { id: 'quotes_orders', labelKey: 'navQuotesOrders', icon: <FileText className="w-4 h-4" />, visible: (p, m) => (p.canCheckout || p.canManagePurchasing) && (m.quotations || m.orders) },
  { id: 'promotions', labelKey: 'navPromotions', icon: <Tag className="w-4 h-4" />, visible: (p, m) => p.canManageCatalog && m.promotions },
  { id: 'finance', labelKey: 'navFinance', icon: <Coins className="w-4 h-4" />, visible: (p) => p.canViewFinance || p.canCheckout },
  { id: 'reports', labelKey: 'navReports', icon: <BarChart3 className="w-4 h-4" />, visible: (p) => p.canViewReports },
  { id: 'staff', labelKey: 'navStaff', icon: <Shield className="w-4 h-4" />, visible: (p) => p.canManageUsers },
  { id: 'omnichannel', labelKey: 'navOmnichannel', icon: <Globe className="w-4 h-4" />, visible: (p) => p.canManageCatalog || p.canViewReports },
  { id: 'settings', labelKey: 'navSettings', icon: <Settings className="w-4 h-4" />, visible: (p) => p.canManageSettings || p.canApproveGrn },
];

const PosShell: React.FC = () => {
  const {
    ready,
    settings,
    branches,
    activeBranch,
    activeUser,
    setActiveBranchId,
    activeSection,
    setActiveSection,
    language,
    setLanguage,
    theme,
    toggleTheme,
    isOfflineMode,
    simulatedOffline,
    setSimulatedOffline,
    queuedOfflineCount,
    isLocked,
    setIsLocked,
    soundMuted,
    toggleSoundMuted,
    toasts,
    dismissToast,
    showSetupWizard,
    showSwitchCashierModal,
    setShowSwitchCashierModal,
  } = usePos();

  const [sidebarOpen, setSidebarOpen] = useState(false);

  const unackFraudCount =
    useLiveQuery(() => db.fraudAlerts.filter((f) => !f.acknowledged).count(), [ready]) ?? 0;
  const pendingApprovalCount =
    useLiveQuery(() => db.remoteApprovals.where('status').equals('pending').count(), [ready]) ?? 0;

  const allowedBranches = useMemo(() => {
    if (!activeUser) return branches;
    if (activeUser.branchIds.includes('*')) return branches;
    return branches.filter((b) => activeUser.branchIds.includes(b.id));
  }, [branches, activeUser]);

  const visibleNav = useMemo(() => {
    if (!activeUser || !settings) return [];
    return NAV_ITEMS.filter((item) => item.visible(activeUser.permissions, settings.modules));
  }, [activeUser, settings]);

  // Pure Cashier Role-Based Decluttering (§3.1): collapse sidebar by default on Checkout
  const isCashierFocused =
    activeSection === 'checkout' &&
    (activeUser?.role === 'cashier' || activeUser?.role === 'senior_cashier');

  if (!ready || !settings || !activeUser) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-white gap-3">
        <div className="w-14 h-14 rounded-2xl bg-emerald-600 flex items-center justify-center font-black text-2xl animate-pulse">
          FM
        </div>
        <div className="text-sm font-bold text-slate-300">
          Initializing FreshMart Offline-First POS Engine...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Global POS Header Bar (§4.1) */}
      <header className="no-print h-[60px] sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 flex items-center justify-between gap-2 shadow-2xs">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            title="Toggle Navigation Menu"
          >
            {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('checkout')}
            className="flex items-center gap-2 cursor-pointer shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-sm shadow-xs">
              {settings.logoText || 'FM'}
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <div className="font-black text-sm text-slate-900 dark:text-white truncate max-w-[165px]">
                {settings.businessName}
              </div>
              <div className="text-[10px] text-slate-500 font-semibold">v2.0 Modern Grocery POS</div>
            </div>
          </button>

          {/* Branch Switcher (Branch-Scoped RBAC K-04) */}
          <select
            aria-label="Active Branch"
            value={activeBranch?.id ?? ''}
            onChange={(e) => setActiveBranchId(e.target.value)}
            className="ml-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold max-w-[175px] truncate cursor-pointer"
          >
            {allowedBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          {/* Online / Offline Resilience Status Pill (M-04) */}
          <button
            type="button"
            onClick={() => setSimulatedOffline(!simulatedOffline)}
            title="Click to toggle Offline-First simulation mode"
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-extrabold cursor-pointer transition ${
              isOfflineMode
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300'
                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
            }`}
          >
            {isOfflineMode ? <CloudOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {isOfflineMode
              ? `${t(language, 'offlineMode')}${queuedOfflineCount ? ` (${queuedOfflineCount})` : ''}`
              : t(language, 'onlineSynced')}
          </button>
        </div>

        {/* Right Controls: Owner Mobile, Alerts, Cashier Switch, Language, Sound, Theme, Lock */}
        <div className="flex items-center gap-1.5">
          {(activeUser.role === 'owner' || activeUser.role === 'manager') && (
            <a
              href="/owner"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-extrabold"
              title="Open Owner Mobile Monitor Web App (/owner)"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Owner App</span>
            </a>
          )}

          {(unackFraudCount > 0 || pendingApprovalCount > 0) && activeUser.permissions.canManageUsers && (
            <button
              type="button"
              onClick={() => setActiveSection('staff')}
              className="relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-extrabold cursor-pointer"
              title="Security Alerts & Pending Remote Approvals"
            >
              <Bell className="w-4 h-4" />
              <span>{unackFraudCount + pendingApprovalCount}</span>
            </button>
          )}

          {/* 3-Second Cashier Switch Pill */}
          <button
            type="button"
            onClick={() => setShowSwitchCashierModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden sm:inline max-w-[110px] truncate">{activeUser.name}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-600 text-white font-extrabold">
              {t(language, 'switchCashier')}
            </span>
          </button>

          {/* Multi-Language Switcher EN | සිං | தமி (A-07) */}
          <div className="hidden sm:inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-bold">
            {(
              [
                { code: 'en', label: 'EN' },
                { code: 'si', label: 'සිං' },
                { code: 'ta', label: 'தமி' },
              ] as { code: LanguageCode; label: string }[]
            ).map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLanguage(l.code)}
                className={`px-2 py-1.5 cursor-pointer ${
                  language === l.code
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleSoundMuted}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title={soundMuted ? 'Unmute Scanner Beeps' : 'Mute Scanner Beeps'}
          >
            {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Toggle Light / Eye-Care Dark Mode"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
          </button>

          <button
            type="button"
            onClick={() => setIsLocked(true)}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Lock Register Screen (PIN Required)"
          >
            <Lock className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Body: Collapsible Role-Based Sidebar + Active Screen */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Sidebar Overlay on Mobile or when toggled */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-slate-950/40 z-30 lg:hidden"
          />
        )}

        <aside
          className={`no-print ${
            sidebarOpen
              ? 'fixed lg:static inset-y-0 left-0 z-40 w-60 translate-x-0'
              : isCashierFocused
              ? 'hidden'
              : 'hidden lg:flex w-56'
          } flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 overflow-y-auto shrink-0 pt-2 pb-4`}
        >
          <div className="px-3 pb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
            {activeUser.role.replace('_', ' ')} Workspace
          </div>
          <nav className="flex-1 px-2 space-y-0.5">
            {visibleNav.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{t(language, item.labelKey)}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Module Content */}
        <main className="flex-1 min-w-0 overflow-y-auto">
          {activeSection === 'checkout' && <CheckoutScreen />}
          {activeSection === 'dashboard' && <ReportsDashboardScreen mode="dashboard" />}
          {activeSection === 'catalog' && <CatalogScreen />}
          {activeSection === 'inventory' && <InventoryScreen />}
          {activeSection === 'purchasing' && <PurchasingGrnScreen />}
          {activeSection === 'payables' && <PayablesScreen />}
          {activeSection === 'returns' && <ReturnsScreen />}
          {activeSection === 'customers' && <CustomersScreen />}
          {activeSection === 'suppliers' && <SuppliersScreen />}
          {activeSection === 'quotes_orders' && <QuotesOrdersScreen initialTab="quotes" />}
          {activeSection === 'promotions' && <QuotesOrdersScreen initialTab="promos" />}
          {activeSection === 'finance' && <FinanceScreen />}
          {activeSection === 'reports' && <ReportsDashboardScreen mode="reports" />}
          {activeSection === 'staff' && <StaffSecurityScreen />}
          {activeSection === 'omnichannel' && <OmnichannelScreen />}
          {activeSection === 'settings' && <SettingsHardwareScreen />}
        </main>
      </div>

      {/* Non-Blocking Toast Stack with Optional Undo Action (§3.4) */}
      <div className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-3">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-2xl shadow-xl border text-xs font-bold ${
              toast.type === 'success'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : toast.type === 'warning'
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : toast.type === 'error'
                ? 'bg-rose-600 text-white border-rose-500'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            <span className="leading-snug">{toast.message}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    dismissToast(toast.id);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 font-black cursor-pointer"
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="p-0.5 opacity-80 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Modals */}
      {showSwitchCashierModal && <SwitchCashierModal />}
      {showSetupWizard && <SetupWizardModal />}
      {isLocked && <LockScreenOverlay />}
    </div>
  );
};

class PosErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white p-6">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3 text-center">
            <h2 className="text-lg font-black text-amber-400">Screen Recovery Ready</h2>
            <p className="text-xs text-slate-300">
              {this.state.error.message || 'An unexpected view error occurred. Your sales and inventory data remain safely stored locally.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer"
            >
              Reload POS Safely
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const path = typeof window !== 'undefined' ? window.location.pathname : '/';

  // Dedicated standalone full-screen views for Second Monitor CFD & Self-Checkout Kiosk!
  if (path === '/cfd' || path.startsWith('/cfd/')) {
    return (
      <PosErrorBoundary>
        <CustomerDisplayPage />
      </PosErrorBoundary>
    );
  }
  if (path === '/kiosk' || path.startsWith('/kiosk/')) {
    return (
      <PosErrorBoundary>
        <SelfCheckoutKiosk onExit={() => (window.location.href = '/')} />
      </PosErrorBoundary>
    );
  }
  if (path === '/owner' || path.startsWith('/owner/')) {
    return (
      <PosErrorBoundary>
        <OwnerMonitorPage />
      </PosErrorBoundary>
    );
  }

  return (
    <PosErrorBoundary>
      <PosProvider>
        <PosShell />
      </PosProvider>
    </PosErrorBoundary>
  );
}

export default App;
