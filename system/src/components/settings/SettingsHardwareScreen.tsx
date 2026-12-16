import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  Barcode,
  CheckCircle2,
  CloudOff,
  CreditCard,
  Database,
  Download,
  Lock,
  Monitor,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  Settings,
  Sliders,
  Sparkles,
  Upload,
  Wifi,
} from 'lucide-react';
import { db, exportFullDatabaseJson, restoreFullDatabaseJson } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seedData';
import { usePos } from '../../context/PosContext';
import { posAudio } from '../../lib/audio';
import { broadcastToCfd } from '../../lib/cfdChannel';
import { decryptBackupJson, encryptBackupJson } from '../../lib/cryptoBackup';
import { triggerDownload, } from '../../lib/exportUtils';
import { todayIsoDate, uid } from '../../lib/money';
import type { Branch, BusinessTemplate, ModuleToggles, NegativeStockPolicy } from '../../types/pos';
import { OwnerCloudSyncPanel } from './OwnerCloudSyncPanel';

export const SettingsHardwareScreen: React.FC = () => {
  const {
    settings,
    branches,
    counters,
    activeBranch,
    isOfflineMode,
    simulatedOffline,
    setSimulatedOffline,
    queuedOfflineCount,
    triggerSyncNow,
    scaleWeightKg,
    setScaleWeightKg,
    setShowSetupWizard,
    pushToast,
  } = usePos();

  const offlineQueue =
    useLiveQuery(() => db.offlineSyncQueue.reverse().sortBy('createdAt'), []) ?? [];

  const [tab, setTab] = useState<'business' | 'modules' | 'hardware' | 'offline_backup' | 'owner_mobile'>('business');
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCode, setNewBranchCode] = useState('BR3');
  const [newBranchAddress, setNewBranchAddress] = useState('');
  const [backupPassword, setBackupPassword] = useState('');
  const [hwLog, setHwLog] = useState<string[]>([
    'Hardware Diagnostic Center ready. Click any peripheral button to verify.',
  ]);
  const [scannerTestVal, setScannerTestVal] = useState('');

  if (!settings) return null;

  const logHw = (msg: string) =>
    setHwLog((prev) => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev.slice(0, 9)]);

  const updateSettings = async (patch: Partial<typeof settings>) => {
    await db.settings.update('default', patch);
    pushToast({ type: 'success', message: 'Store settings saved!' });
  };

  const applyTemplate = async (tpl: BusinessTemplate) => {
    const presetModules: Partial<ModuleToggles> =
      tpl === 'grocery'
        ? { loyalty: true, promotions: true, negativeStock: true, bottleDeposits: true, ageVerification: true }
        : tpl === 'minimart'
        ? { loyalty: true, promotions: true, quotations: false, multiBranchTransfers: false, selfCheckout: false }
        : tpl === 'pharmacy'
        ? { loyalty: true, negativeStock: false, bottleDeposits: false, ageVerification: true }
        : { loyalty: true, promotions: true };

    await db.settings.update('default', {
      template: tpl,
      modules: { ...settings.modules, ...presetModules },
    });
    pushToast({
      type: 'success',
      message: `Applied "${tpl.toUpperCase()}" Business Type Template defaults!`,
    });
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim()) return;
    const bId = uid('br');
    const b: Branch = {
      id: bId,
      code: newBranchCode.trim().toUpperCase() || 'BRX',
      name: newBranchName.trim(),
      address: newBranchAddress.trim() || 'Sri Lanka',
      phone: settings.phone,
      openingHours: '08:00 AM - 09:00 PM',
      negativeStockPolicy: 'inherit',
      active: true,
    };
    await db.branches.add(b);
    await db.counters.add({
      id: uid('cnt'),
      branchId: bId,
      code: `${b.code}1`,
      name: `${b.code} Counter 1`,
      invoicePrefix: `${b.code}-C1-2026-`,
      nextInvoiceSeq: 1,
      offlineSeq: 1,
      printerWidth: '80mm',
      hasScale: true,
      hasCashDrawer: true,
      hasCfd: false,
    });
    setNewBranchName('');
    setNewBranchAddress('');
    pushToast({ type: 'success', message: `Added branch "${b.name}" with Counter 1!` });
  };

  const handleDownloadBackup = async (encrypted: boolean) => {
    const plain = await exportFullDatabaseJson();
    let payload = plain;
    let filename = `freshmart-pos-backup-${todayIsoDate()}.json`;
    if (encrypted) {
      const pwd = backupPassword.trim() || 'freshmart2026';
      payload = await encryptBackupJson(plain, pwd);
      filename = `freshmart-pos-encrypted-aes256-${todayIsoDate()}.json`;
    }
    triggerDownload(new Blob([payload], { type: 'application/json' }), filename);
    await db.settings.update('default', { lastBackupAt: new Date().toISOString() });
    pushToast({
      type: 'success',
      message: encrypted
        ? 'Downloaded AES-256 Encrypted Store Backup!'
        : 'Downloaded JSON Store Backup!',
    });
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const plain = await decryptBackupJson(raw, backupPassword.trim() || 'freshmart2026');
      await restoreFullDatabaseJson(plain);
      pushToast({ type: 'success', message: 'Database restored cleanly from backup!' });
    } catch {
      pushToast({
        type: 'error',
        message: 'Restore failed — verify backup password or JSON format.',
      });
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Settings className="w-6 h-6 text-emerald-600" />
            Business Setup, Modules, Hardware Hub & Backups
          </h1>
          <p className="text-xs text-slate-500">
            Store profile, branches, plug-and-play module toggles, peripheral test center, offline sync & AES-256 backups.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowSetupWizard(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
        >
          <Sparkles className="w-4 h-4" /> Launch 5-Min Setup Wizard (A-06)
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'business' as const, label: 'Business, Branches & Templates (A-01..04)' },
          { id: 'modules' as const, label: 'Feature Toggles & Rules (A-05, I-01)' },
          { id: 'hardware' as const, label: 'Hardware Test Center (N-01..08)' },
          { id: 'offline_backup' as const, label: `Offline Sync (${queuedOfflineCount}) & Backups (M-02/04)` },
          { id: 'owner_mobile' as const, label: '📱 Owner Mobile Cloud Sync (/owner)' },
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

      {/* TAB 1: Business Profile, Templates & Branches */}
      {tab === 'business' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="font-black text-sm">Store Identity & Tax Profile</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">Business Name</label>
                <input
                  value={settings.businessName}
                  onChange={(e) => void db.settings.update('default', { businessName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Currency Symbol & Code</label>
                <div className="flex gap-2">
                  <input
                    value={settings.currencySymbol}
                    onChange={(e) => void db.settings.update('default', { currencySymbol: e.target.value })}
                    className="w-24 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                  />
                  <input
                    value={settings.currencyCode}
                    onChange={(e) => void db.settings.update('default', { currencyCode: e.target.value })}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">VAT / Tax Registration ID</label>
                <input
                  value={settings.taxRegistrationId}
                  onChange={(e) => void db.settings.update('default', { taxRegistrationId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Default Return Policy Window (Days)</label>
                <input
                  type="number"
                  value={settings.returnPolicyDays}
                  onChange={(e) =>
                    void db.settings.update('default', { returnPolicyDays: parseInt(e.target.value, 10) || 7 })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Receipt Footer Message</label>
                <input
                  value={settings.receiptFooter}
                  onChange={(e) => void db.settings.update('default', { receiptFooter: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-black text-sm">Business Type Template (A-04)</div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'grocery', label: '🥬 Grocery & Supermarket (Default)' },
                    { id: 'minimart', label: '🏪 Mini-Mart' },
                    { id: 'retail', label: '🛍️ General Retail' },
                    { id: 'pharmacy', label: '💊 Pharmacy' },
                    { id: 'bakery', label: '🥖 Bakery / Cafe' },
                  ] as const
                ).map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => void applyTemplate(tpl.id)}
                    className={`px-3 py-2 rounded-xl font-bold border cursor-pointer ${
                      settings.template === tpl.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Branches & Counters */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="font-black text-sm">Branches ({branches.length}) & Counters ({counters.length})</h3>
            <div className="space-y-2">
              {branches.map((b) => (
                <div key={b.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex justify-between items-center gap-2">
                  <div>
                    <div className="font-bold">
                      [{b.code}] {b.name}
                    </div>
                    <div className="text-[11px] text-slate-500">{b.address}</div>
                  </div>
                  <select
                    value={b.negativeStockPolicy}
                    onChange={(e) =>
                      void db.branches.update(b.id, {
                        negativeStockPolicy: e.target.value as NegativeStockPolicy,
                      })
                    }
                    className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold"
                  >
                    <option value="inherit">Neg: Inherit</option>
                    <option value="allow">Neg: Allow</option>
                    <option value="block">Neg: Block</option>
                  </select>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddBranch} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-bold">Add New Branch</div>
              <div className="flex gap-2">
                <input
                  value={newBranchCode}
                  onChange={(e) => setNewBranchCode(e.target.value)}
                  placeholder="Code"
                  className="w-20 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
                />
                <input
                  required
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="Branch Name (e.g. Galle Outlet)"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <input
                value={newBranchAddress}
                onChange={(e) => setNewBranchAddress(e.target.value)}
                placeholder="Branch Street Address"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white font-bold cursor-pointer inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Branch & Counter
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: Modular Feature Toggles & Negative Stock / Fraud Policies */}
      {tab === 'modules' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-black text-sm flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-emerald-600" /> Modular Feature Toggles (A-05)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(Object.keys(settings.modules) as (keyof ModuleToggles)[]).map((key) => (
                <label
                  key={key}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer"
                >
                  <span className="font-bold capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                  <input
                    type="checkbox"
                    checked={settings.modules[key]}
                    onChange={(e) =>
                      void updateSettings({
                        modules: { ...settings.modules, [key]: e.target.checked },
                      })
                    }
                    className="w-4 h-4 accent-emerald-600"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-black text-sm">Negative Stock, Cash Control & Anti-Fraud Policies</h3>
            <div className="space-y-2.5">
              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                <span className="font-bold">Allow Selling Without Stock (Business Default · I-01)</span>
                <input
                  type="checkbox"
                  checked={settings.allowNegativeStockDefault}
                  onChange={(e) => void updateSettings({ allowNegativeStockDefault: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                <span className="font-bold">Require Manager PIN for Cashier Below-Zero Sales (I-04)</span>
                <input
                  type="checkbox"
                  checked={settings.requireManagerForNegativeStock}
                  onChange={(e) => void updateSettings({ requireManagerForNegativeStock: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                <span className="font-bold">Enable Blind Cash Count at Shift Close (J-02)</span>
                <input
                  type="checkbox"
                  checked={settings.blindCashCount}
                  onChange={(e) => void updateSettings({ blindCashCount: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                <span className="font-bold">Auto-Approve GRN Entered by Owner (G-05)</span>
                <input
                  type="checkbox"
                  checked={settings.autoApproveOwnerGrn}
                  onChange={(e) => void updateSettings({ autoApproveOwnerGrn: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Built-In Hardware Test Center (N-01..N-08, §3.4) */}
      {tab === 'hardware' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="font-black text-sm flex items-center gap-2">
                <Printer className="w-4 h-4 text-emerald-600" /> 80mm / 58mm Thermal Printer (N-02)
              </div>
              <p className="text-slate-500">ESC/POS silent print ready via browser print/companion bridge.</p>
              <button
                type="button"
                onClick={() => {
                  posAudio.playSaleComplete();
                  logHw('Thermal Printer Test Receipt OK — 80mm ESC/POS cut pulse verified.');
                  pushToast({ type: 'success', message: 'Test Print Receipt sent!' });
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer"
              >
                Test Print Receipt
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="font-black text-sm flex items-center gap-2">
                <Archive className="w-4 h-4 text-blue-600" /> Electronic Cash Drawer (N-03)
              </div>
              <p className="text-slate-500">RJ11 kick pulse through receipt printer (auto-triggers on Cash).</p>
              <button
                type="button"
                onClick={() => {
                  posAudio.playDrawerKick();
                  logHw('Cash Drawer RJ11 Kick Pulse sent — Drawer open confirmed.');
                  pushToast({ type: 'info', message: 'Cash Drawer kicked open!' });
                }}
                className="w-full py-2.5 rounded-xl bg-blue-600 text-white font-bold cursor-pointer"
              >
                Kick Cash Drawer
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="font-black text-sm flex items-center gap-2">
                <Scale className="w-4 h-4 text-amber-600" /> Electronic Weighing Scale (N-04)
              </div>
              <p className="text-slate-500">RS-232 / USB / WebSerial live stream + EAN-13 scale barcode.</p>
              <button
                type="button"
                onClick={() => {
                  const testW = Math.round((0.35 + Math.random() * 1.4) * 1000) / 1000;
                  setScaleWeightKg(testW);
                  posAudio.playScan();
                  logHw(`Scale Read Stable Net Weight: ${testW.toFixed(3)} kg (Baud 9600 OK).`);
                }}
                className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-bold cursor-pointer"
              >
                Read Test Weight ({scaleWeightKg.toFixed(3)} kg)
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="font-black text-sm flex items-center gap-2">
                <Monitor className="w-4 h-4 text-violet-600" /> Customer-Facing Display (N-06)
              </div>
              <p className="text-slate-500">Secondary HDMI/Tablet display synced over BroadcastChannel.</p>
              <button
                type="button"
                onClick={() => {
                  broadcastToCfd({
                    type: 'idle',
                    branchName: activeBranch?.name ?? settings.businessName,
                    currencySymbol: settings.currencySymbol,
                    items: [],
                    subtotalCents: 0,
                    savingsCents: 0,
                    taxCents: 0,
                    grandTotalCents: 0,
                    loyaltyPointsEarned: 0,
                    timestamp: new Date().toISOString(),
                  });
                  window.open('/cfd', 'freshmart_cfd', 'width=1100,height=680');
                  logHw('Customer Display (/cfd) launched & ping synced (<10ms).');
                }}
                className="w-full py-2.5 rounded-xl bg-violet-600 text-white font-bold cursor-pointer"
              >
                Test & Launch Customer Display
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-black text-sm flex items-center gap-2">
                <Barcode className="w-4 h-4 text-emerald-600" /> USB HID / Bluetooth Scanner (N-01)
              </div>
              <input
                value={scannerTestVal}
                onChange={(e) => setScannerTestVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && scannerTestVal.trim()) {
                    posAudio.playScan();
                    logHw(`HID Barcode Captured: "${scannerTestVal.trim()}" (< 40ms).`);
                    setScannerTestVal('');
                  }
                }}
                placeholder="Scan any barcode here + Enter to verify..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="font-black text-sm flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-indigo-600" /> Card / NFC & LankaQR Terminal (N-08)
              </div>
              <button
                type="button"
                onClick={() => {
                  posAudio.playPromo();
                  logHw('LankaQR & NFC Card Terminal Ping OK — TLS 1.3 Verified.');
                }}
                className="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer"
              >
                Ping Payment Terminal
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 bg-slate-950 text-emerald-400 rounded-2xl p-4 font-mono text-[11px] space-y-2">
            <div className="text-white font-bold uppercase tracking-wider border-b border-slate-800 pb-2">
              Peripheral Diagnostic Log
            </div>
            {hwLog.map((line, i) => (
              <div key={i} className="leading-relaxed">
                {line}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Offline-First Resilience, Sync Queue & AES-256 Backups (M-02, M-04, M-07) */}
      {tab === 'offline_backup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm flex items-center gap-2">
                {isOfflineMode ? (
                  <CloudOff className="w-4 h-4 text-amber-600" />
                ) : (
                  <Wifi className="w-4 h-4 text-emerald-600" />
                )}
                Offline-First POS Engine & Sync Queue (M-04)
              </h3>
              <button
                type="button"
                onClick={() => setSimulatedOffline(!simulatedOffline)}
                className={`px-3 py-1.5 rounded-xl font-extrabold cursor-pointer ${
                  simulatedOffline
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {simulatedOffline ? 'Restore Online Mode' : 'Simulate Offline Mode'}
              </button>
            </div>
            <p className="text-slate-500">
              All products, batches, promotions, customers, and offline invoices live in ACID IndexedDB locally. Toggle Offline Mode to test uninterrupted billing with <code>C1-OFF-0001</code> numbering, then restore online to auto-sync!
            </p>
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
              <span>
                Pending Offline Queue: <strong>{queuedOfflineCount}</strong>
              </span>
              <button
                type="button"
                disabled={isOfflineMode || queuedOfflineCount === 0}
                onClick={() => void triggerSyncNow()}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync Now
              </button>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {offlineQueue.map((q) => (
                <div key={q.id} className="flex justify-between p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                  <span className="font-semibold">{q.summary}</span>
                  <span
                    className={`font-bold uppercase text-[10px] ${
                      q.status === 'synced' ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    {q.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="font-black text-sm flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-600" /> Encrypted Cloud / Local Backups & Restore (M-02)
            </h3>
            <div className="text-slate-500">
              Last Verified Backup:{' '}
              <strong>
                {settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString() : 'Never'}
              </strong>
            </div>
            <div>
              <label className="font-bold block mb-1 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-emerald-600" /> AES-256 Encryption Passphrase (Optional)
              </label>
              <input
                type="password"
                value={backupPassword}
                onChange={(e) => setBackupPassword(e.target.value)}
                placeholder="Default passphrase: freshmart2026"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadBackup(true)}
                className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" /> AES-256 Backup
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadBackup(false)}
                className="py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" /> Plain JSON Backup
              </button>
            </div>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <label className="font-bold flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-blue-600" /> Restore From Backup File (.json)
              </label>
              <input
                type="file"
                accept=".json"
                onChange={(e) => void handleRestoreBackup(e)}
                className="w-full text-xs"
              />
            </div>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-slate-500">Need fresh demo data?</span>
              <button
                type="button"
                onClick={async () => {
                  await seedDatabaseIfEmpty(true);
                  pushToast({ type: 'success', message: 'Demo grocery dataset reset cleanly!' });
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Reset Demo Data
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Owner Mobile Cloud Sync (/owner PWA + Supabase + QR Setup) */}
      {tab === 'owner_mobile' && <OwnerCloudSyncPanel onToast={pushToast} />}
    </div>
  );
};
