// Live Cloud Sync Bridge for Owner Mobile Monitor PWA (/owner)
// Uses Supabase PostgREST RPC functions (SECURITY DEFINER + store_code/sync_secret check)
// so the Shop POS pushes receipts, reports, shifts, inventory & approvals securely from
// anywhere without needing a separate hosted backend server.

import { db } from '../db/database';
import type {
  AuditLogEntry,
  Branch,
  BusinessSettings,
  CashMovement,
  CashShift,
  Category,
  Counter,
  Customer,
  ExpenseIncome,
  FraudAlert,
  GRN,
  Product,
  RemoteApprovalRequest,
  ReturnRecord,
  Sale,
  StockBatch,
  Supplier,
  User,
} from '../types/pos';

export interface OwnerCloudConfig {
  enabled: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  storeCode: string;
  syncSecret: string;
  deviceLabel: string;
  lastSyncedAt?: string;
}

export type SafeUserSnapshot = Pick<
  User,
  'id' | 'name' | 'username' | 'role' | 'pinHash' | 'branchIds' | 'active'
>;

export interface OwnerMonitorSnapshot {
  schemaVersion: 1;
  pushedAt: string;
  deviceLabel: string;
  settings: BusinessSettings;
  branches: Branch[];
  counters: Counter[];
  users: SafeUserSnapshot[];
  categories: Category[];
  products: Product[];
  batches: StockBatch[];
  sales: Sale[];
  returns: ReturnRecord[];
  cashShifts: CashShift[];
  cashMovements: CashMovement[];
  expensesIncome: ExpenseIncome[];
  customers: Customer[];
  suppliers: Supplier[];
  grns: GRN[];
  auditLogs: AuditLogEntry[];
  fraudAlerts: FraudAlert[];
  remoteApprovals: RemoteApprovalRequest[];
}

export interface PullSnapshotResult {
  ok: boolean;
  error?: string;
  businessName?: string;
  updatedAt?: string;
  snapshot?: OwnerMonitorSnapshot;
  remoteApprovals?: RemoteApprovalRequest[];
  acknowledgedFraudIds?: string[];
}

const STORAGE_KEY = 'fm_owner_cloud_cfg_v1';

function getEnvDefaultConfig(): OwnerCloudConfig {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const supabaseUrl = (env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const storeCode = (env.VITE_OWNER_STORE_CODE ?? 'freshmart-main').trim();
  const syncSecret = (env.VITE_OWNER_SYNC_SECRET ?? '').trim();
  return {
    enabled: Boolean(supabaseUrl && supabaseAnonKey && storeCode && syncSecret),
    supabaseUrl,
    supabaseAnonKey,
    storeCode,
    syncSecret,
    deviceLabel: 'Shop Counter PC',
  };
}

export function loadOwnerCloudConfig(): OwnerCloudConfig {
  const fallback = getEnvDefaultConfig();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<OwnerCloudConfig>;
    return {
      enabled: parsed.enabled ?? fallback.enabled,
      supabaseUrl: (parsed.supabaseUrl ?? fallback.supabaseUrl).trim().replace(/\/+$/, ''),
      supabaseAnonKey: (parsed.supabaseAnonKey ?? fallback.supabaseAnonKey).trim(),
      storeCode: (parsed.storeCode ?? fallback.storeCode).trim(),
      syncSecret: (parsed.syncSecret ?? fallback.syncSecret).trim(),
      deviceLabel: (parsed.deviceLabel ?? fallback.deviceLabel).trim() || 'Shop Counter PC',
      lastSyncedAt: parsed.lastSyncedAt,
    };
  } catch {
    return fallback;
  }
}

export function saveOwnerCloudConfig(cfg: OwnerCloudConfig): OwnerCloudConfig {
  const clean: OwnerCloudConfig = {
    ...cfg,
    supabaseUrl: cfg.supabaseUrl.trim().replace(/\/+$/, ''),
    supabaseAnonKey: cfg.supabaseAnonKey.trim(),
    storeCode: cfg.storeCode.trim(),
    syncSecret: cfg.syncSecret.trim(),
    deviceLabel: cfg.deviceLabel.trim() || 'Shop Counter PC',
  };
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent('fm-owner-cloud-cfg-changed', { detail: clean }));
  }
  return clean;
}

export function isOwnerCloudReady(cfg: OwnerCloudConfig): boolean {
  return Boolean(
    cfg.enabled &&
      cfg.supabaseUrl.startsWith('http') &&
      cfg.supabaseAnonKey.length >= 20 &&
      cfg.storeCode.length >= 3 &&
      cfg.syncSecret.length >= 6
  );
}

export function generateRandomSyncSecret(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = 'FM-';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

/**
 * Encodes cloud connection settings into a URL hash (#setup=...) so the Owner can scan
 * a single QR code on their mobile phone — secrets stay in the fragment and never hit server logs.
 */
export function buildOwnerMagicSetupUrl(cfg: OwnerCloudConfig, baseOrigin?: string): string {
  const origin =
    baseOrigin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://localhost:5173');
  const payload = {
    u: cfg.supabaseUrl.trim().replace(/\/+$/, ''),
    k: cfg.supabaseAnonKey.trim(),
    s: cfg.storeCode.trim(),
    x: cfg.syncSecret.trim(),
  };
  const json = JSON.stringify(payload);
  const b64 = btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${origin.replace(/\/+$/, '')}/owner#setup=${b64}`;
}

export function tryImportOwnerMagicSetupFromHash(): OwnerCloudConfig | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  const match = hash.match(/setup=([A-Za-z0-9\-_]+)/);
  if (!match) return null;
  try {
    const padded = match[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(padded)));
    const parsed = JSON.parse(json) as { u?: string; k?: string; s?: string; x?: string };
    if (!parsed.u || !parsed.k || !parsed.s || !parsed.x) return null;
    const saved = saveOwnerCloudConfig({
      enabled: true,
      supabaseUrl: parsed.u,
      supabaseAnonKey: parsed.k,
      storeCode: parsed.s,
      syncSecret: parsed.x,
      deviceLabel: 'Owner Mobile',
    });
    // Scrub secret from browser address bar immediately
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    return saved;
  } catch {
    return null;
  }
}

async function callSupabaseRpc<T>(
  cfg: OwnerCloudConfig,
  fnName: string,
  body: Record<string, unknown>
): Promise<T> {
  const url = `${cfg.supabaseUrl}/rest/v1/rpc/${fnName}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: cfg.supabaseAnonKey,
      Authorization: `Bearer ${cfg.supabaseAnonKey}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `Supabase HTTP ${res.status}`;
    try {
      const errJson = (await res.json()) as { message?: string; hint?: string; error?: string };
      msg = errJson.message || errJson.error || msg;
      if (errJson.hint) msg += ` (${errJson.hint})`;
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

/**
 * Collects a clean, complete snapshot of the POS store from local Dexie IndexedDB.
 */
export async function collectLocalPosSnapshot(deviceLabel = 'Shop Counter PC'): Promise<OwnerMonitorSnapshot> {
  const [
    settings,
    branches,
    counters,
    users,
    categories,
    products,
    batches,
    sales,
    returns,
    cashShifts,
    cashMovements,
    expensesIncome,
    customers,
    suppliers,
    grns,
    auditLogs,
    fraudAlerts,
    remoteApprovals,
  ] = await Promise.all([
    db.settings.get('default'),
    db.branches.toArray(),
    db.counters.toArray(),
    db.users.toArray(),
    db.categories.orderBy('sortOrder').toArray(),
    db.products.toArray(),
    db.batches.toArray(),
    db.sales.reverse().sortBy('createdAt'),
    db.returns.reverse().sortBy('createdAt'),
    db.cashShifts.reverse().sortBy('openedAt'),
    db.cashMovements.reverse().sortBy('createdAt'),
    db.expensesIncome.reverse().sortBy('date'),
    db.customers.toArray(),
    db.suppliers.toArray(),
    db.grns.reverse().sortBy('createdAt'),
    db.auditLogs.reverse().sortBy('createdAt'),
    db.fraudAlerts.reverse().sortBy('createdAt'),
    db.remoteApprovals.reverse().sortBy('createdAt'),
  ]);

  if (!settings) {
    throw new Error('POS database is not initialized yet.');
  }

  const safeUsers: SafeUserSnapshot[] = users.map((u) => ({
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role,
    pinHash: u.pinHash,
    branchIds: u.branchIds,
    active: u.active,
  }));

  return {
    schemaVersion: 1,
    pushedAt: new Date().toISOString(),
    deviceLabel,
    settings,
    branches,
    counters,
    users: safeUsers,
    categories,
    products,
    batches,
    sales: sales.slice(0, 1500),
    returns: returns.slice(0, 400),
    cashShifts: cashShifts.slice(0, 200),
    cashMovements: cashMovements.slice(0, 400),
    expensesIncome: expensesIncome.slice(0, 400),
    customers,
    suppliers,
    grns: grns.slice(0, 300),
    auditLogs: auditLogs.slice(0, 400),
    fraudAlerts: fraudAlerts.slice(0, 120),
    remoteApprovals: remoteApprovals.slice(0, 100),
  };
}

export async function pushSnapshotToSupabase(
  cfg: OwnerCloudConfig
): Promise<{ ok: boolean; updatedAt: string }> {
  if (!isOwnerCloudReady(cfg)) {
    throw new Error('Owner Cloud Sync is not configured.');
  }
  const snapshot = await collectLocalPosSnapshot(cfg.deviceLabel);
  const res = await callSupabaseRpc<{ ok: boolean; updated_at: string }>(cfg, 'pos_push_snapshot', {
    p_store_code: cfg.storeCode,
    p_sync_secret: cfg.syncSecret,
    p_business_name: snapshot.settings.businessName,
    p_snapshot: snapshot,
  });

  // Also ensure any local pending remote approvals exist in cloud table
  const pendingLocal = snapshot.remoteApprovals.filter((r) => r.status === 'pending');
  for (const req of pendingLocal) {
    try {
      await pushRemoteApprovalToSupabase(cfg, req);
    } catch {
      // non-fatal
    }
  }

  const updatedAt = res.updated_at ?? new Date().toISOString();
  saveOwnerCloudConfig({ ...cfg, lastSyncedAt: updatedAt });
  return { ok: true, updatedAt };
}

export async function pullSnapshotFromSupabase(cfg: OwnerCloudConfig): Promise<PullSnapshotResult> {
  if (!isOwnerCloudReady(cfg)) {
    return { ok: false, error: 'Cloud Sync is not configured.' };
  }
  const res = await callSupabaseRpc<{
    ok: boolean;
    error?: string;
    business_name?: string;
    updated_at?: string;
    snapshot?: OwnerMonitorSnapshot;
    remote_approvals?: RemoteApprovalRequest[];
    acknowledged_fraud_ids?: string[];
  }>(cfg, 'pos_pull_snapshot', {
    p_store_code: cfg.storeCode,
    p_sync_secret: cfg.syncSecret,
  });

  if (!res.ok || !res.snapshot) {
    return { ok: false, error: res.error || 'No synced POS data found yet for this store.' };
  }

  // Merge cloud remote_approvals + acknowledged_fraud_ids cleanly into the returned snapshot
  const ackSet = new Set(res.acknowledged_fraud_ids ?? []);
  const mergedFraudAlerts = (res.snapshot.fraudAlerts ?? []).map((f) =>
    ackSet.has(f.id) ? { ...f, acknowledged: true } : f
  );

  const cloudApprovals = res.remote_approvals ?? [];
  const approvalMap = new Map<string, RemoteApprovalRequest>();
  for (const r of res.snapshot.remoteApprovals ?? []) approvalMap.set(r.id, r);
  for (const r of cloudApprovals) approvalMap.set(r.id, r); // Cloud resolution wins!
  const mergedApprovals = Array.from(approvalMap.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  const mergedSnapshot: OwnerMonitorSnapshot = {
    ...res.snapshot,
    fraudAlerts: mergedFraudAlerts,
    remoteApprovals: mergedApprovals,
  };

  return {
    ok: true,
    businessName: res.business_name,
    updatedAt: res.updated_at,
    snapshot: mergedSnapshot,
    remoteApprovals: mergedApprovals,
    acknowledgedFraudIds: res.acknowledged_fraud_ids ?? [],
  };
}

export async function pushRemoteApprovalToSupabase(
  cfg: OwnerCloudConfig,
  req: RemoteApprovalRequest
): Promise<void> {
  if (!isOwnerCloudReady(cfg)) return;
  await callSupabaseRpc(cfg, 'pos_push_approval', {
    p_store_code: cfg.storeCode,
    p_sync_secret: cfg.syncSecret,
    p_id: req.id,
    p_branch_id: req.branchId,
    p_requested_by_id: req.requestedById,
    p_requested_by_name: req.requestedByName,
    p_action_type: req.actionType,
    p_summary: req.summary,
    p_created_at: req.createdAt,
  });
}

export async function resolveRemoteApprovalInSupabase(
  cfg: OwnerCloudConfig,
  id: string,
  status: 'approved' | 'denied',
  resolvedBy: string
): Promise<void> {
  if (!isOwnerCloudReady(cfg)) {
    throw new Error('Cloud Sync is not configured.');
  }
  await callSupabaseRpc(cfg, 'pos_resolve_approval', {
    p_store_code: cfg.storeCode,
    p_sync_secret: cfg.syncSecret,
    p_id: id,
    p_status: status,
    p_resolved_by: resolvedBy,
  });
}

export async function getRemoteApprovalStatusFromSupabase(
  cfg: OwnerCloudConfig,
  id: string
): Promise<{ status: 'pending' | 'approved' | 'denied'; resolvedBy?: string; resolvedAt?: string } | null> {
  if (!isOwnerCloudReady(cfg)) return null;
  try {
    const res = await callSupabaseRpc<{
      ok: boolean;
      status?: 'pending' | 'approved' | 'denied';
      resolvedBy?: string;
      resolvedAt?: string;
    }>(cfg, 'pos_get_approval_status', {
      p_store_code: cfg.storeCode,
      p_sync_secret: cfg.syncSecret,
      p_id: id,
    });
    if (!res.ok || !res.status) return null;
    return { status: res.status, resolvedBy: res.resolvedBy, resolvedAt: res.resolvedAt };
  } catch {
    return null;
  }
}

export async function acknowledgeFraudAlertInSupabase(
  cfg: OwnerCloudConfig,
  alertId: string
): Promise<void> {
  if (!isOwnerCloudReady(cfg)) return;
  await callSupabaseRpc(cfg, 'pos_acknowledge_fraud', {
    p_store_code: cfg.storeCode,
    p_sync_secret: cfg.syncSecret,
    p_alert_id: alertId,
  });
}

/**
 * Full SQL script displayed in Settings so the Owner can copy-paste it into Supabase SQL Editor in 1 click.
 */
export const OWNER_MONITOR_SUPABASE_SQL = `-- Run ONCE in Supabase Dashboard -> SQL Editor -> New Query -> Run
create table if not exists public.pos_owner_snapshots (
  store_code text primary key,
  sync_secret text not null,
  business_name text not null default 'FreshMart POS',
  snapshot_json jsonb not null default '{}'::jsonb,
  acknowledged_fraud_ids text[] not null default '{}'::text[],
  updated_at timestamptz not null default now()
);

create table if not exists public.pos_remote_approvals (
  id text primary key,
  store_code text not null references public.pos_owner_snapshots(store_code) on delete cascade,
  branch_id text not null,
  requested_by_id text not null,
  requested_by_name text not null,
  action_type text not null,
  summary text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_pos_remote_approvals_store_created
  on public.pos_remote_approvals (store_code, created_at desc);

alter table public.pos_owner_snapshots enable row level security;
alter table public.pos_remote_approvals enable row level security;

revoke all on public.pos_owner_snapshots from anon, authenticated;
revoke all on public.pos_remote_approvals from anon, authenticated;

create or replace function public.pos_push_snapshot(
  p_store_code text, p_sync_secret text, p_business_name text, p_snapshot jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_existing_secret text; v_updated_at timestamptz := now();
begin
  if length(trim(coalesce(p_store_code, ''))) < 3 or length(trim(coalesce(p_sync_secret, ''))) < 6 then
    raise exception 'Store code (min 3 chars) and Sync Secret (min 6 chars) are required.';
  end if;
  select sync_secret into v_existing_secret from public.pos_owner_snapshots where store_code = p_store_code;
  if v_existing_secret is not null and v_existing_secret <> p_sync_secret then
    raise exception 'Invalid Sync Secret for store %', p_store_code;
  end if;
  insert into public.pos_owner_snapshots (store_code, sync_secret, business_name, snapshot_json, updated_at)
  values (p_store_code, p_sync_secret, coalesce(nullif(trim(p_business_name), ''), 'FreshMart POS'), coalesce(p_snapshot, '{}'::jsonb), v_updated_at)
  on conflict (store_code) do update
  set business_name = excluded.business_name, snapshot_json = excluded.snapshot_json, updated_at = v_updated_at;
  return jsonb_build_object('ok', true, 'store_code', p_store_code, 'updated_at', v_updated_at);
end; $$;

create or replace function public.pos_pull_snapshot(
  p_store_code text, p_sync_secret text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row public.pos_owner_snapshots%rowtype; v_approvals jsonb;
begin
  select * into v_row from public.pos_owner_snapshots where store_code = p_store_code and sync_secret = p_sync_secret;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Store not found or invalid Sync Secret.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'branchId', r.branch_id, 'requestedById', r.requested_by_id,
    'requestedByName', r.requested_by_name, 'actionType', r.action_type,
    'summary', r.summary, 'status', r.status, 'resolvedBy', r.resolved_by,
    'resolvedAt', r.resolved_at, 'createdAt', r.created_at
  ) order by r.created_at desc), '[]'::jsonb) into v_approvals
  from (select * from public.pos_remote_approvals where store_code = p_store_code order by created_at desc limit 100) r;
  return jsonb_build_object(
    'ok', true, 'store_code', v_row.store_code, 'business_name', v_row.business_name,
    'updated_at', v_row.updated_at, 'snapshot', v_row.snapshot_json,
    'acknowledged_fraud_ids', to_jsonb(v_row.acknowledged_fraud_ids),
    'remote_approvals', v_approvals
  );
end; $$;

create or replace function public.pos_push_approval(
  p_store_code text, p_sync_secret text, p_id text, p_branch_id text,
  p_requested_by_id text, p_requested_by_name text, p_action_type text,
  p_summary text, p_created_at timestamptz default now()
) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from public.pos_owner_snapshots where store_code = p_store_code and sync_secret = p_sync_secret) then
    raise exception 'Store not registered or invalid Sync Secret.';
  end if;
  insert into public.pos_remote_approvals (id, store_code, branch_id, requested_by_id, requested_by_name, action_type, summary, status, created_at)
  values (p_id, p_store_code, p_branch_id, p_requested_by_id, p_requested_by_name, p_action_type, p_summary, 'pending', coalesce(p_created_at, now()))
  on conflict (id) do nothing;
  return jsonb_build_object('ok', true, 'id', p_id);
end; $$;

create or replace function public.pos_resolve_approval(
  p_store_code text, p_sync_secret text, p_id text, p_status text, p_resolved_by text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_now timestamptz := now();
begin
  if p_status not in ('approved', 'denied') then raise exception 'Invalid status %', p_status; end if;
  if not exists(select 1 from public.pos_owner_snapshots where store_code = p_store_code and sync_secret = p_sync_secret) then
    raise exception 'Invalid store credentials.';
  end if;
  update public.pos_remote_approvals
  set status = p_status, resolved_by = coalesce(nullif(trim(p_resolved_by), ''), 'Owner (Mobile)'), resolved_at = v_now
  where id = p_id and store_code = p_store_code;
  return jsonb_build_object('ok', true, 'id', p_id, 'status', p_status, 'resolved_at', v_now);
end; $$;

create or replace function public.pos_get_approval_status(
  p_store_code text, p_sync_secret text, p_id text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_rec public.pos_remote_approvals%rowtype;
begin
  if not exists(select 1 from public.pos_owner_snapshots where store_code = p_store_code and sync_secret = p_sync_secret) then
    return jsonb_build_object('ok', false);
  end if;
  select * into v_rec from public.pos_remote_approvals where id = p_id and store_code = p_store_code;
  if not found then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'status', v_rec.status, 'resolvedBy', v_rec.resolved_by, 'resolvedAt', v_rec.resolved_at);
end; $$;

create or replace function public.pos_acknowledge_fraud(
  p_store_code text, p_sync_secret text, p_alert_id text
) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  update public.pos_owner_snapshots
  set acknowledged_fraud_ids = array(select distinct x from unnest(array_append(acknowledged_fraud_ids, p_alert_id)) as x)
  where store_code = p_store_code and sync_secret = p_sync_secret;
  return jsonb_build_object('ok', true, 'alert_id', p_alert_id);
end; $$;

grant execute on function public.pos_push_snapshot(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.pos_pull_snapshot(text, text) to anon, authenticated;
grant execute on function public.pos_push_approval(text, text, text, text, text, text, text, text, timestamptz) to anon, authenticated;
grant execute on function public.pos_resolve_approval(text, text, text, text, text) to anon, authenticated;
grant execute on function public.pos_get_approval_status(text, text, text) to anon, authenticated;
grant execute on function public.pos_acknowledge_fraud(text, text, text) to anon, authenticated;`;
