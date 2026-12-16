import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  OWNER_MONITOR_SUPABASE_SQL,
  buildOwnerMagicSetupUrl,
  generateRandomSyncSecret,
  isOwnerCloudReady,
  loadOwnerCloudConfig,
  pushSnapshotToSupabase,
  saveOwnerCloudConfig,
  type OwnerCloudConfig,
} from '../../lib/ownerCloudSync';

interface OwnerCloudSyncPanelProps {
  onToast: (t: { type: 'success' | 'info' | 'warning' | 'error'; message: string }) => void;
}

export const OwnerCloudSyncPanel: React.FC<OwnerCloudSyncPanelProps> = ({ onToast }) => {
  const [cfg, setCfg] = useState<OwnerCloudConfig>(() => {
    const loaded = loadOwnerCloudConfig();
    if (!loaded.syncSecret) {
      return { ...loaded, syncSecret: generateRandomSyncSecret() };
    }
    return loaded;
  });
  const [showSecret, setShowSecret] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState<string>('');
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [publicOrigin, setPublicOrigin] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : 'https://localhost:5173'
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const cloudReady = isOwnerCloudReady(cfg);
  const magicUrl = cloudReady
    ? buildOwnerMagicSetupUrl(cfg, publicOrigin)
    : `${publicOrigin.replace(/\/+$/, '')}/owner`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(magicUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [magicUrl]);

  const handleSaveAndPush = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveOwnerCloudConfig(cfg);
    setCfg(saved);
    if (!saved.enabled) {
      setSyncStatusMsg('Cloud Sync paused. Local /owner preview still works on this browser.');
      onToast({ type: 'info', message: 'Owner Cloud Sync settings saved (paused).' });
      return;
    }
    if (!isOwnerCloudReady(saved)) {
      onToast({
        type: 'warning',
        message: 'Enter a valid Supabase Project URL, Anon Key, Store Code (3+ chars), and Sync Secret (6+ chars).',
      });
      return;
    }
    setSyncing(true);
    setSyncStatusMsg('Testing Supabase connection & pushing live receipts/reports...');
    try {
      const res = await pushSnapshotToSupabase(saved);
      setCfg((prev) => ({ ...prev, lastSyncedAt: res.updatedAt }));
      setSyncStatusMsg(`Synced cleanly at ${new Date(res.updatedAt).toLocaleTimeString()}!`);
      onToast({
        type: 'success',
        message: 'Live POS data pushed to Supabase! Scan the QR code on your phone to monitor anywhere.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
      setSyncStatusMsg(`Error: ${msg}`);
      onToast({
        type: 'error',
        message: `Supabase Sync Failed: ${msg}`,
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(OWNER_MONITOR_SUPABASE_SQL);
      setCopiedSql(true);
      onToast({ type: 'success', message: 'Supabase SQL copied! Paste into Supabase SQL Editor and click Run.' });
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      onToast({ type: 'warning', message: 'Expand the SQL box below and copy manually.' });
      setShowSql(true);
    }
  };

  const handleCopyMagicLink = async () => {
    try {
      await navigator.clipboard.writeText(magicUrl);
      setCopiedLink(true);
      onToast({
        type: 'success',
        message: cloudReady
          ? 'Owner Magic Setup Link copied! Send it to your phone (e.g. WhatsApp) to connect in 1 tap.'
          : 'Owner Monitor URL copied!',
      });
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onToast({ type: 'warning', message: 'Could not copy automatically — select the URL manually.' });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
      {/* Left: Step-by-Step Supabase Cloud Setup */}
      <form
        onSubmit={(e) => void handleSaveAndPush(e)}
        className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-sm flex items-center gap-2 text-slate-900 dark:text-white">
              {cloudReady ? (
                <Cloud className="w-4 h-4 text-emerald-600" />
              ) : (
                <CloudOff className="w-4 h-4 text-slate-400" />
              )}
              Owner Mobile Live Cloud Sync (Supabase)
            </h3>
            <p className="text-slate-500 mt-0.5">
              Automatically pushes every billed receipt, P&L report, cash shift, stock alert & remote approval so you can monitor your shop from your mobile anywhere.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.enabled}
              onChange={(e) => setCfg((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="w-4 h-4 accent-emerald-600 cursor-pointer"
            />
            Auto-Sync Enabled
          </label>
        </div>

        {/* Step 1: One-Time Supabase SQL */}
        <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Step 1 (One-Time): Create Secure Tables in Free Supabase Project
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopySql()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSql ? 'Copied SQL!' : 'Copy SQL Script'}
              </button>
              <button
                type="button"
                onClick={() => setShowSql((s) => !s)}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 font-bold text-emerald-800 dark:text-emerald-200 cursor-pointer"
              >
                {showSql ? 'Hide SQL' : 'View SQL'}
              </button>
            </div>
          </div>
          <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90">
            Create a free project at <strong>supabase.com</strong> → open <strong>SQL Editor</strong> → paste &amp; click <strong>Run</strong>. Row-Level Security blocks direct public reads; only your Store Code + Sync Secret can access data.
          </p>
          {showSql && (
            <textarea
              readOnly
              rows={9}
              value={OWNER_MONITOR_SUPABASE_SQL}
              className="w-full p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[10.5px] border border-slate-800"
            />
          )}
        </div>

        {/* Step 2: Credentials */}
        <div className="space-y-3">
          <div className="font-extrabold text-slate-800 dark:text-slate-200">
            Step 2: Paste Supabase Project URL &amp; Anon Key
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="font-bold block mb-1">Supabase Project URL</label>
              <input
                type="url"
                value={cfg.supabaseUrl}
                onChange={(e) => setCfg((prev) => ({ ...prev, supabaseUrl: e.target.value }))}
                placeholder="https://your-project-id.supabase.co"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-bold block mb-1">
                Supabase Publishable / Anon Key <span className="font-normal text-slate-400">(Project Settings → API)</span>
              </label>
              <input
                type="password"
                value={cfg.supabaseAnonKey}
                onChange={(e) => setCfg((prev) => ({ ...prev, supabaseAnonKey: e.target.value }))}
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>

            <div>
              <label className="font-bold block mb-1">Store Code (unique ID)</label>
              <input
                type="text"
                value={cfg.storeCode}
                onChange={(e) => setCfg((prev) => ({ ...prev, storeCode: e.target.value }))}
                placeholder="freshmart-main"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>

            <div>
              <label className="font-bold block mb-1">POS Terminal Name</label>
              <input
                type="text"
                value={cfg.deviceLabel}
                onChange={(e) => setCfg((prev) => ({ ...prev, deviceLabel: e.target.value }))}
                placeholder="Shop Counter PC"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 text-amber-600" /> Private Sync Secret (keep secret!)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setCfg((prev) => ({ ...prev, syncSecret: generateRandomSyncSecret() }))
                  }
                  className="text-[11px] font-bold text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" /> Generate New Secret
                </button>
              </div>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={cfg.syncSecret}
                  onChange={(e) => setCfg((prev) => ({ ...prev, syncSecret: e.target.value }))}
                  placeholder="Min 6 characters private passphrase"
                  className="w-full pl-3 pr-10 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Toggle secret visibility"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="text-[11px] text-slate-500">
            {syncStatusMsg ? (
              <span className={syncStatusMsg.startsWith('Error:') ? 'text-rose-600 font-bold' : 'text-emerald-700 dark:text-emerald-400 font-bold'}>
                {syncStatusMsg}
              </span>
            ) : cfg.lastSyncedAt ? (
              <>Last Cloud Push: <strong>{new Date(cfg.lastSyncedAt).toLocaleString()}</strong></>
            ) : (
              'Not synced to cloud yet'
            )}
          </div>
          <button
            type="submit"
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Save & Push Live Data Now'}
          </button>
        </div>
      </form>

      {/* Right: Phone Connect QR Code & Instant Preview */}
      <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 flex flex-col justify-between">
        <div className="space-y-3">
          <h3 className="font-black text-sm flex items-center gap-2 text-slate-900 dark:text-white">
            <Smartphone className="w-4 h-4 text-emerald-600" />
            Step 3: Open on Your Mobile Phone
          </h3>
          <p className="text-slate-500">
            {cloudReady
              ? 'Scan this QR code with your phone camera (or send the Magic Link to WhatsApp). It pairs your phone automatically — just enter your Owner PIN (1111)!'
              : 'You can preview the Owner Mobile Monitor right now on this browser in Local Mode, or configure Supabase on the left to access it anywhere on mobile data.'}
          </p>

          <div>
            <label className="font-bold block mb-1 text-[11px] text-slate-600 dark:text-slate-400">
              Web App Base URL (use your Vercel URL for phone access anywhere)
            </label>
            <input
              type="url"
              value={publicOrigin}
              onChange={(e) => setPublicOrigin(e.target.value)}
              placeholder="https://your-pos-app.vercel.app"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px]"
            />
          </div>

          {/* QR Code Card */}
          <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Owner Mobile Monitor Setup QR Code"
                className="w-44 h-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs"
              />
            ) : (
              <div className="w-44 h-44 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            )}
            <div className="mt-2.5 text-center">
              <div className="font-extrabold text-slate-800 dark:text-slate-200">
                {cloudReady ? '1-Scan Mobile Auto-Pair QR' : 'Local Preview QR (/owner)'}
              </div>
              <div className="text-[10.5px] text-slate-500 mt-0.5">
                Tip: In Chrome / Safari on mobile, tap <strong>Add to Home Screen</strong> to install like a native app!
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
          <button
            type="button"
            onClick={() => void handleCopyMagicLink()}
            className="py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            {copiedLink ? 'Copied!' : cloudReady ? 'Copy Magic Link' : 'Copy /owner URL'}
          </button>
          <a
            href="/owner"
            target="_blank"
            rel="noopener noreferrer"
            className="py-2.5 px-3 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white font-extrabold inline-flex items-center justify-center gap-1.5"
          >
            <ExternalLink className="w-4 h-4" />
            Open Owner Monitor
          </a>
        </div>
      </div>
    </div>
  );
};
