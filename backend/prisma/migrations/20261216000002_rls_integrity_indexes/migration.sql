-- ==============================================================================
-- FreshMart Commercial Grocery POS — PostgreSQL Hardening Migration (v1.0)
-- Adds commercial database invariants that Prisma schema syntax cannot express:
--   1. Extensions (pg_trgm for sub-150ms multilingual catalog search)
--   2. Partial Unique Indexes (single open shift/counter, single negative bucket,
--      active supplier invoice dedup, active PLU & coupon uniqueness)
--   3. High-Performance Partial & GIN Indexes (provisional COGS O(1) lookup,
--      FEFO sellable batches, AP aging, multilingual search)
--   4. Domain CHECK Constraints (money >= 0, transfer branches distinct, etc.)
--   5. Append-Only Immutability Triggers on all 6 Financial & Audit Ledgers
--   6. Defense-in-Depth Row-Level Security (FORCE RLS) on all 65 tables
--   7. Least-Privilege Grants for `pos_app` runtime database role
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. EXTENSIONS
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ------------------------------------------------------------------------------
-- 2. PARTIAL UNIQUE INDEXES (DATABASE-ENFORCED BUSINESS INVARIANTS)
-- ------------------------------------------------------------------------------

-- Only ONE open cash register shift per checkout counter at any moment (J-01)
CREATE UNIQUE INDEX uq_cash_shifts_one_open_per_counter
  ON cash_shifts (tenant_id, counter_id)
  WHERE status = 'open';

-- Only ONE active clock-in attendance record per staff member at a time (K-01)
CREATE UNIQUE INDEX uq_attendance_one_open_per_user
  ON attendance_records (tenant_id, user_id)
  WHERE clock_out_at IS NULL;

-- Only ONE negative-stock deficit bucket per (branch, product) (Module I)
CREATE UNIQUE INDEX uq_stock_batches_one_negative_bucket
  ON stock_batches (tenant_id, branch_id, product_id)
  WHERE is_negative_bucket = true;

-- Prevent accidental duplicate supplier bill entry on non-rejected GRNs (G-04)
CREATE UNIQUE INDEX uq_grns_supplier_invoice_active
  ON grns (tenant_id, supplier_id, supplier_invoice_no)
  WHERE status <> 'rejected';

-- Unique active PLU per tenant (ignoring archived products) (B-10)
CREATE UNIQUE INDEX uq_products_active_plu
  ON products (tenant_id, plu)
  WHERE plu IS NOT NULL AND archived_at IS NULL;

-- Case-insensitive unique coupon codes per tenant (C-04)
CREATE UNIQUE INDEX uq_promotions_coupon_code
  ON promotions (tenant_id, UPPER(coupon_code))
  WHERE coupon_code IS NOT NULL;

-- Unique optional user email & NFC badge UID per tenant (K-01)
CREATE UNIQUE INDEX uq_users_email_per_tenant
  ON users (tenant_id, LOWER(email))
  WHERE email IS NOT NULL;

CREATE UNIQUE INDEX uq_users_nfc_badge_per_tenant
  ON users (tenant_id, nfc_badge_uid)
  WHERE nfc_badge_uid IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 3. PERFORMANCE-CRITICAL PARTIAL & GIN INDEXES
-- ------------------------------------------------------------------------------

-- O(1) Retroactive COGS Recalculation lookup on GRN Approval (Module I-08, Orig #90)
CREATE INDEX idx_sale_items_provisional_cogs
  ON sale_items (tenant_id, branch_id, product_id, created_at ASC)
  WHERE cogs_status = 'provisional';

-- Fast FEFO sellable batch selection & row locking at checkout (Module F-03/F-09)
CREATE INDEX idx_stock_batches_fefo_sellable
  ON stock_batches (tenant_id, branch_id, product_id, expiry_date ASC NULLS LAST, received_at ASC)
  WHERE qty_on_hand > 0;

-- Fast Negative Stock Watchlist query (Module I-05, Orig #87)
CREATE INDEX idx_stock_batches_negative_watchlist
  ON stock_batches (tenant_id, branch_id, product_id)
  WHERE qty_on_hand < 0;

-- Fast Supplier Payables Aging Report 0-30 / 31-60 / 61-90 / 90+ (Module H-06)
CREATE INDEX idx_grns_unpaid_aging
  ON grns (tenant_id, branch_id, due_date ASC)
  WHERE status = 'approved' AND payment_status <> 'paid';

-- Sub-150ms typo-tolerant multilingual product search (EN + Sinhala + Tamil + SKU + PLU)
CREATE INDEX idx_products_multilingual_search_trgm
  ON products USING gin (
    (
      COALESCE(name, '') || ' ' ||
      COALESCE(name_si, '') || ' ' ||
      COALESCE(name_ta, '') || ' ' ||
      COALESCE(brand, '') || ' ' ||
      COALESCE(sku, '') || ' ' ||
      COALESCE(plu, '')
    ) gin_trgm_ops
  );

-- Fast Customer lookup by name or phone (Module C-06)
CREATE INDEX idx_customers_name_search_trgm
  ON customers USING gin ((COALESCE(name, '') || ' ' || COALESCE(phone, '')) gin_trgm_ops);

-- ------------------------------------------------------------------------------
-- 4. DOMAIN CHECK CONSTRAINTS (FINANCIAL & INVENTORY SAFETY)
-- ------------------------------------------------------------------------------

ALTER TABLE products
  ADD CONSTRAINT chk_products_non_negative_prices
    CHECK (cost_cents >= 0 AND selling_price_cents >= 0 AND mrp_cents >= 0 AND min_allowed_price_cents >= 0),
  ADD CONSTRAINT chk_products_valid_factors
    CHECK (purchase_to_base_factor > 0 AND tare_weight_kg >= 0 AND tax_rate >= 0 AND tax_rate <= 100);

ALTER TABLE product_barcodes
  ADD CONSTRAINT chk_product_barcodes_pack_qty_positive CHECK (pack_qty > 0);

ALTER TABLE stock_transfers
  ADD CONSTRAINT chk_stock_transfers_distinct_branches CHECK (from_branch_id <> to_branch_id);

ALTER TABLE suppliers
  ADD CONSTRAINT chk_suppliers_non_negative_balances
    CHECK (payable_balance_cents >= 0 AND credit_note_balance_cents >= 0 AND credit_days >= 0);

ALTER TABLE grns
  ADD CONSTRAINT chk_grns_non_negative_totals
    CHECK (subtotal_cents >= 0 AND tax_total_cents >= 0 AND grand_total_cents >= 0 AND paid_cents >= 0 AND returned_total_cents >= 0);

ALTER TABLE grn_items
  ADD CONSTRAINT chk_grn_items_quantities
    CHECK (received_qty >= 0 AND free_bonus_qty >= 0 AND returned_qty >= 0 AND returned_qty <= received_qty AND unit_cost_cents >= 0);

ALTER TABLE supplier_payments
  ADD CONSTRAINT chk_supplier_payments_amount_positive CHECK (amount_cents > 0);

ALTER TABLE supplier_payment_allocations
  ADD CONSTRAINT chk_supplier_payment_allocs_positive CHECK (amount_cents > 0);

ALTER TABLE customers
  ADD CONSTRAINT chk_customers_non_negative_balances
    CHECK (loyalty_points >= 0 AND credit_limit_cents >= 0 AND credit_balance_cents >= 0 AND lifetime_spend_cents >= 0 AND visit_count >= 0);

ALTER TABLE store_vouchers
  ADD CONSTRAINT chk_store_vouchers_valid_balance
    CHECK (initial_amount_cents > 0 AND balance_cents >= 0 AND balance_cents <= initial_amount_cents);

ALTER TABLE sales
  ADD CONSTRAINT chk_sales_non_negative_totals
    CHECK (subtotal_cents >= 0 AND grand_total_cents >= 0 AND paid_cents >= 0 AND change_cents >= 0 AND credit_amount_cents >= 0);

ALTER TABLE sale_items
  ADD CONSTRAINT chk_sale_items_valid_quantities
    CHECK (qty > 0 AND returned_qty >= 0 AND returned_qty <= qty AND negative_qty_deficit >= 0 AND cleared_negative_qty >= 0 AND cleared_negative_qty <= negative_qty_deficit);

ALTER TABLE sale_item_batch_allocations
  ADD CONSTRAINT chk_sale_batch_alloc_qty_positive CHECK (qty > 0 AND unit_cost_cents >= 0);

ALTER TABLE sale_payments
  ADD CONSTRAINT chk_sale_payments_amount_positive CHECK (amount_cents > 0);

ALTER TABLE cash_shifts
  ADD CONSTRAINT chk_cash_shifts_non_negative_counters
    CHECK (opening_float_cents >= 0 AND void_count >= 0 AND no_sale_drawer_count >= 0);

ALTER TABLE expenses_income
  ADD CONSTRAINT chk_expenses_income_amount_positive CHECK (amount_cents > 0);

-- ------------------------------------------------------------------------------
-- 5. APPEND-ONLY IMMUTABILITY TRIGGERS (6 FINANCIAL & AUDIT LEDGER TABLES)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION prevent_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Table "%" is an immutable append-only commercial ledger and cannot be modified or deleted.', TG_TABLE_NAME
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER trg_immutable_stock_ledger
  BEFORE UPDATE OR DELETE ON stock_ledger
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER trg_immutable_cogs_adjustments
  BEFORE UPDATE OR DELETE ON cogs_adjustments
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER trg_immutable_supplier_ledger
  BEFORE UPDATE OR DELETE ON supplier_ledger
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER trg_immutable_customer_credit_ledger
  BEFORE UPDATE OR DELETE ON customer_credit_ledger
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER trg_immutable_loyalty_ledger
  BEFORE UPDATE OR DELETE ON loyalty_ledger
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER trg_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

-- ------------------------------------------------------------------------------
-- 6. MULTI-TENANT ROW-LEVEL SECURITY (FORCE RLS ON ALL 65 TABLES)
-- ------------------------------------------------------------------------------

-- Helper function: reads transaction-local tenant UUID safely (returns NULL if unset)
CREATE OR REPLACE FUNCTION app_current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid;
$$;

-- Root `tenants` table RLS:
--   SELECT: allowed for active tenant context OR explicit single-slug login lookup
--   INSERT/UPDATE: allowed ONLY for matching transaction-local tenant UUID
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_self_select ON tenants
  FOR SELECT
  USING (
    id = app_current_tenant_id()
    OR (
      NULLIF(current_setting('app.tenant_lookup_slug', true), '') IS NOT NULL
      AND slug = current_setting('app.tenant_lookup_slug', true)
    )
  );

CREATE POLICY tenant_self_insert ON tenants
  FOR INSERT
  WITH CHECK (id = app_current_tenant_id());

CREATE POLICY tenant_self_update ON tenants
  FOR UPDATE
  USING (id = app_current_tenant_id())
  WITH CHECK (id = app_current_tenant_id());

-- Enforce strict tenant isolation across ALL 64 tenant-scoped tables
DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'tenant_subscriptions',
    'tenant_settings',
    'branches',
    'counters',
    'pos_devices',
    'roles',
    'users',
    'user_branches',
    'auth_sessions',
    'attendance_records',
    'categories',
    'products',
    'product_barcodes',
    'product_branch_settings',
    'promotions',
    'promotion_products',
    'promotion_branches',
    'scheduled_price_pushes',
    'scheduled_price_push_items',
    'scheduled_price_push_branches',
    'stock_batches',
    'stock_ledger',
    'cogs_adjustments',
    'stock_transfers',
    'stock_transfer_items',
    'suppliers',
    'supplier_products',
    'purchase_orders',
    'purchase_order_items',
    'grns',
    'grn_items',
    'purchase_returns',
    'purchase_return_items',
    'supplier_payments',
    'supplier_payment_allocations',
    'supplier_ledger',
    'customers',
    'customer_credit_payments',
    'customer_credit_ledger',
    'loyalty_ledger',
    'store_vouchers',
    'voucher_redemptions',
    'held_carts',
    'sales',
    'sale_items',
    'sale_item_batch_allocations',
    'sale_payments',
    'returns',
    'return_items',
    'return_exchange_items',
    'quotations',
    'quotation_items',
    'grocery_orders',
    'grocery_order_items',
    'cash_shifts',
    'cash_movements',
    'expenses_income',
    'audit_logs',
    'fraud_alerts',
    'remote_approval_requests',
    'sync_inbox',
    'sync_change_log',
    'backup_records',
    'notification_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_%s ON %I USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id())',
      tbl,
      tbl
    );
  END LOOP;
END
$$;

-- ------------------------------------------------------------------------------
-- 7. LEAST-PRIVILEGE GRANTS FOR `pos_app` RUNTIME ROLE (IF PRESENT)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pos_app') THEN
    GRANT USAGE ON SCHEMA public TO pos_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pos_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pos_app;

    -- Explicitly revoke UPDATE and DELETE on all 6 immutable append-only ledgers
    REVOKE UPDATE, DELETE ON stock_ledger FROM pos_app;
    REVOKE UPDATE, DELETE ON cogs_adjustments FROM pos_app;
    REVOKE UPDATE, DELETE ON supplier_ledger FROM pos_app;
    REVOKE UPDATE, DELETE ON customer_credit_ledger FROM pos_app;
    REVOKE UPDATE, DELETE ON loyalty_ledger FROM pos_app;
    REVOKE UPDATE, DELETE ON audit_logs FROM pos_app;

    -- Prevent runtime app from hard-deleting tenants or sales
    REVOKE DELETE ON tenants FROM pos_app;
    REVOKE DELETE ON sales FROM pos_app;
    REVOKE DELETE ON grns FROM pos_app;
  END IF;
END
$$;
