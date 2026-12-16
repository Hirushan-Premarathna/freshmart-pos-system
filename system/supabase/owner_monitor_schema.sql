-- ============================================================================
-- FreshMart POS — Owner Mobile Monitor Cloud Sync Schema (Supabase PostgreSQL)
-- ============================================================================
-- Run this script ONCE in Supabase Dashboard -> SQL Editor -> New Query -> Run.
--
-- Security Design:
--   * Row-Level Security (RLS) is ENABLED on all tables with ZERO direct public
--     SELECT/INSERT/UPDATE policies for `anon`.
--   * All reads and writes go through SECURITY DEFINER RPC functions that verify
--     both `store_code` and `sync_secret` before returning or mutating any data.
-- ============================================================================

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

-- Lock down direct table access from anon/authenticated roles (RPC-only access)
revoke all on public.pos_owner_snapshots from anon, authenticated;
revoke all on public.pos_remote_approvals from anon, authenticated;

-- 1. Push full live store snapshot from Shop POS -> Supabase
create or replace function public.pos_push_snapshot(
  p_store_code text,
  p_sync_secret text,
  p_business_name text,
  p_snapshot jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_secret text;
  v_updated_at timestamptz := now();
begin
  if length(trim(coalesce(p_store_code, ''))) < 3 or length(trim(coalesce(p_sync_secret, ''))) < 6 then
    raise exception 'Store code (min 3 chars) and Sync Secret (min 6 chars) are required.';
  end if;

  select sync_secret into v_existing_secret
  from public.pos_owner_snapshots
  where store_code = p_store_code;

  if v_existing_secret is not null and v_existing_secret <> p_sync_secret then
    raise exception 'Invalid Sync Secret for store %', p_store_code;
  end if;

  insert into public.pos_owner_snapshots (store_code, sync_secret, business_name, snapshot_json, updated_at)
  values (p_store_code, p_sync_secret, coalesce(nullif(trim(p_business_name), ''), 'FreshMart POS'), coalesce(p_snapshot, '{}'::jsonb), v_updated_at)
  on conflict (store_code) do update
  set business_name = excluded.business_name,
      snapshot_json = excluded.snapshot_json,
      updated_at = v_updated_at;

  return jsonb_build_object(
    'ok', true,
    'store_code', p_store_code,
    'updated_at', v_updated_at
  );
end;
$$;

-- 2. Pull live snapshot + remote approvals for Owner Mobile Web App
create or replace function public.pos_pull_snapshot(
  p_store_code text,
  p_sync_secret text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.pos_owner_snapshots%rowtype;
  v_approvals jsonb;
begin
  select * into v_row
  from public.pos_owner_snapshots
  where store_code = p_store_code and sync_secret = p_sync_secret;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Store not found or invalid Sync Secret.');
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'branchId', r.branch_id,
        'requestedById', r.requested_by_id,
        'requestedByName', r.requested_by_name,
        'actionType', r.action_type,
        'summary', r.summary,
        'status', r.status,
        'resolvedBy', r.resolved_by,
        'resolvedAt', r.resolved_at,
        'createdAt', r.created_at
      )
      order by r.created_at desc
    ),
    '[]'::jsonb
  )
  into v_approvals
  from (
    select *
    from public.pos_remote_approvals
    where store_code = p_store_code
    order by created_at desc
    limit 100
  ) r;

  return jsonb_build_object(
    'ok', true,
    'store_code', v_row.store_code,
    'business_name', v_row.business_name,
    'updated_at', v_row.updated_at,
    'snapshot', v_row.snapshot_json,
    'acknowledged_fraud_ids', to_jsonb(v_row.acknowledged_fraud_ids),
    'remote_approvals', v_approvals
  );
end;
$$;

-- 3. Push a new Remote Approval request from Cashier POS -> Owner Mobile
create or replace function public.pos_push_approval(
  p_store_code text,
  p_sync_secret text,
  p_id text,
  p_branch_id text,
  p_requested_by_id text,
  p_requested_by_name text,
  p_action_type text,
  p_summary text,
  p_created_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exists boolean;
begin
  select exists(
    select 1 from public.pos_owner_snapshots
    where store_code = p_store_code and sync_secret = p_sync_secret
  ) into v_exists;

  if not v_exists then
    raise exception 'Store not registered or invalid Sync Secret.';
  end if;

  insert into public.pos_remote_approvals (
    id, store_code, branch_id, requested_by_id, requested_by_name,
    action_type, summary, status, created_at
  )
  values (
    p_id, p_store_code, p_branch_id, p_requested_by_id, p_requested_by_name,
    p_action_type, p_summary, 'pending', coalesce(p_created_at, now())
  )
  on conflict (id) do nothing;

  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;

-- 4. Resolve (Approve / Deny) a Remote Approval from Owner Mobile -> Shop POS
create or replace function public.pos_resolve_approval(
  p_store_code text,
  p_sync_secret text,
  p_id text,
  p_status text,
  p_resolved_by text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exists boolean;
  v_now timestamptz := now();
begin
  if p_status not in ('approved', 'denied') then
    raise exception 'Invalid status %', p_status;
  end if;

  select exists(
    select 1 from public.pos_owner_snapshots
    where store_code = p_store_code and sync_secret = p_sync_secret
  ) into v_exists;

  if not v_exists then
    raise exception 'Invalid store credentials.';
  end if;

  update public.pos_remote_approvals
  set status = p_status,
      resolved_by = coalesce(nullif(trim(p_resolved_by), ''), 'Owner (Mobile)'),
      resolved_at = v_now
  where id = p_id and store_code = p_store_code;

  return jsonb_build_object('ok', true, 'id', p_id, 'status', p_status, 'resolved_at', v_now);
end;
$$;

-- 5. Poll a single Remote Approval status from Cashier POS
create or replace function public.pos_get_approval_status(
  p_store_code text,
  p_sync_secret text,
  p_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exists boolean;
  v_rec public.pos_remote_approvals%rowtype;
begin
  select exists(
    select 1 from public.pos_owner_snapshots
    where store_code = p_store_code and sync_secret = p_sync_secret
  ) into v_exists;

  if not v_exists then
    return jsonb_build_object('ok', false);
  end if;

  select * into v_rec
  from public.pos_remote_approvals
  where id = p_id and store_code = p_store_code;

  if not found then
    return jsonb_build_object('ok', false);
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', v_rec.status,
    'resolvedBy', v_rec.resolved_by,
    'resolvedAt', v_rec.resolved_at
  );
end;
$$;

-- 6. Acknowledge a Fraud Alert from Owner Mobile
create or replace function public.pos_acknowledge_fraud(
  p_store_code text,
  p_sync_secret text,
  p_alert_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.pos_owner_snapshots
  set acknowledged_fraud_ids = array(
        select distinct x
        from unnest(array_append(acknowledged_fraud_ids, p_alert_id)) as x
      )
  where store_code = p_store_code and sync_secret = p_sync_secret;

  return jsonb_build_object('ok', true, 'alert_id', p_alert_id);
end;
$$;

grant execute on function public.pos_push_snapshot(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.pos_pull_snapshot(text, text) to anon, authenticated;
grant execute on function public.pos_push_approval(text, text, text, text, text, text, text, text, timestamptz) to anon, authenticated;
grant execute on function public.pos_resolve_approval(text, text, text, text, text) to anon, authenticated;
grant execute on function public.pos_get_approval_status(text, text, text) to anon, authenticated;
grant execute on function public.pos_acknowledge_fraud(text, text, text) to anon, authenticated;
