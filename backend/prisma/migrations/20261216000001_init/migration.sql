-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "BusinessTemplate" AS ENUM ('grocery', 'minimart', 'retail', 'pharmacy', 'bakery');

-- CreateEnum
CREATE TYPE "TenantStatus" AS ENUM ('trial', 'active', 'suspended', 'cancelled');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('trialing', 'active', 'past_due', 'expired', 'cancelled');

-- CreateEnum
CREATE TYPE "BillingCycle" AS ENUM ('monthly', 'yearly');

-- CreateEnum
CREATE TYPE "NegativeStockPolicy" AS ENUM ('inherit', 'allow', 'block');

-- CreateEnum
CREATE TYPE "ValuationMethod" AS ENUM ('fifo', 'weighted_avg');

-- CreateEnum
CREATE TYPE "PrinterWidth" AS ENUM ('80mm', '58mm');

-- CreateEnum
CREATE TYPE "ReportChannel" AS ENUM ('email', 'whatsapp', 'both');

-- CreateEnum
CREATE TYPE "ProductUnit" AS ENUM ('pcs', 'kg', 'g', 'L', 'ml', 'pack', 'box', 'dozen');

-- CreateEnum
CREATE TYPE "TaxClass" AS ENUM ('inclusive', 'exclusive', 'exempt');

-- CreateEnum
CREATE TYPE "PromotionType" AS ENUM ('bogo', 'mix_match', 'combo', 'bulk_tier', 'coupon', 'happy_hour', 'near_expiry');

-- CreateEnum
CREATE TYPE "PricePushStatus" AS ENUM ('scheduled', 'applied', 'cancelled');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('sale', 'return_restock', 'return_waste', 'grn', 'grn_neg_clearance', 'purchase_return', 'adjustment', 'waste', 'transfer_out', 'transfer_in');

-- CreateEnum
CREATE TYPE "StockTransferStatus" AS ENUM ('requested', 'dispatched', 'received', 'cancelled');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('draft', 'sent', 'partially_received', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "GrnStatus" AS ENUM ('draft', 'pending_approval', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "GrnPaymentStatus" AS ENUM ('unpaid', 'partially_paid', 'paid');

-- CreateEnum
CREATE TYPE "SupplierPaymentMethod" AS ENUM ('cash_petty', 'cash_safe', 'bank_transfer', 'cheque');

-- CreateEnum
CREATE TYPE "PdcStatus" AS ENUM ('na', 'pending', 'cleared', 'bounced');

-- CreateEnum
CREATE TYPE "SupplierLedgerEntryType" AS ENUM ('grn_payable', 'purchase_return', 'payment', 'pdc_bounce', 'credit_note_apply');

-- CreateEnum
CREATE TYPE "CustomerGroup" AS ENUM ('regular', 'vip', 'staff', 'wholesale');

-- CreateEnum
CREATE TYPE "ReceiptPreference" AS ENUM ('print', 'whatsapp', 'sms', 'email');

-- CreateEnum
CREATE TYPE "LoyaltyTier" AS ENUM ('Bronze', 'Silver', 'Gold', 'Platinum');

-- CreateEnum
CREATE TYPE "CustomerCreditEntryType" AS ENUM ('credit_sale', 'settlement', 'refund_credit', 'adjustment');

-- CreateEnum
CREATE TYPE "LoyaltyEntryType" AS ENUM ('earn', 'redeem', 'return_reverse', 'bonus', 'expiry');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('cash', 'card', 'bank_transfer', 'lanka_qr', 'koko', 'mintpay', 'store_credit', 'loyalty_points', 'voucher');

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('completed', 'partially_returned', 'returned', 'voided');

-- CreateEnum
CREATE TYPE "SaleSource" AS ENUM ('pos', 'kiosk', 'quote', 'order');

-- CreateEnum
CREATE TYPE "CogsStatus" AS ENUM ('settled', 'provisional');

-- CreateEnum
CREATE TYPE "ReturnCondition" AS ENUM ('good_restock', 'damaged_waste');

-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('open', 'converted', 'expired', 'cancelled');

-- CreateEnum
CREATE TYPE "OrderChannel" AS ENUM ('phone', 'whatsapp', 'web_click_collect', 'in_store');

-- CreateEnum
CREATE TYPE "FulfillmentType" AS ENUM ('pickup', 'delivery');

-- CreateEnum
CREATE TYPE "GroceryOrderStatus" AS ENUM ('new', 'packing', 'ready', 'out_for_delivery', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "CashShiftStatus" AS ENUM ('open', 'closed');

-- CreateEnum
CREATE TYPE "CashMovementType" AS ENUM ('cash_in', 'safe_drop', 'no_sale_open');

-- CreateEnum
CREATE TYPE "ExpenseIncomeKind" AS ENUM ('expense', 'other_income');

-- CreateEnum
CREATE TYPE "ExpensePaymentMethod" AS ENUM ('cash', 'bank_transfer', 'card');

-- CreateEnum
CREATE TYPE "AuditSeverity" AS ENUM ('info', 'warning', 'critical');

-- CreateEnum
CREATE TYPE "FraudSeverity" AS ENUM ('warning', 'critical');

-- CreateEnum
CREATE TYPE "ApprovalActionType" AS ENUM ('negative_stock', 'high_discount', 'void_item', 'no_receipt_return', 'price_override');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('pending', 'approved', 'denied', 'expired');

-- CreateEnum
CREATE TYPE "SyncEntityType" AS ENUM ('sale', 'return_record', 'shift_open', 'shift_close', 'cash_movement', 'credit_payment', 'customer');

-- CreateEnum
CREATE TYPE "SyncInboxStatus" AS ENUM ('applied', 'duplicate', 'conflict_resolved', 'failed');

-- CreateEnum
CREATE TYPE "SyncChangeOperation" AS ENUM ('upsert', 'delete');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('running', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('email', 'whatsapp', 'sms', 'push');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('queued', 'sent', 'failed');

-- CreateTable
CREATE TABLE "tenants" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "business_name" VARCHAR(160) NOT NULL,
    "tagline" VARCHAR(200),
    "logo_url" TEXT,
    "template" "BusinessTemplate" NOT NULL DEFAULT 'grocery',
    "status" "TenantStatus" NOT NULL DEFAULT 'trial',
    "currency_code" VARCHAR(10) NOT NULL DEFAULT 'LKR',
    "currency_symbol" VARCHAR(12) NOT NULL DEFAULT 'Rs.',
    "decimal_places" INTEGER NOT NULL DEFAULT 2,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Colombo',
    "tax_registration_id" VARCHAR(64),
    "phone" VARCHAR(40),
    "email" VARCHAR(160),
    "address" TEXT,
    "setup_completed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_subscriptions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "plan_code" VARCHAR(40) NOT NULL,
    "max_branches" INTEGER NOT NULL DEFAULT 1,
    "max_counters" INTEGER NOT NULL DEFAULT 2,
    "max_users" INTEGER NOT NULL DEFAULT 10,
    "billing_cycle" "BillingCycle" NOT NULL DEFAULT 'monthly',
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'trialing',
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "grace_until" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tenant_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_settings" (
    "tenant_id" UUID NOT NULL,
    "default_tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 18.00,
    "receipt_header" TEXT NOT NULL DEFAULT '',
    "receipt_footer" TEXT NOT NULL DEFAULT 'Thank you for shopping with us!',
    "return_policy_days" INTEGER NOT NULL DEFAULT 7,
    "allow_negative_stock_default" BOOLEAN NOT NULL DEFAULT true,
    "require_manager_for_negative_stock" BOOLEAN NOT NULL DEFAULT true,
    "auto_approve_owner_grn" BOOLEAN NOT NULL DEFAULT false,
    "blind_cash_count" BOOLEAN NOT NULL DEFAULT true,
    "cash_variance_tolerance_cents" BIGINT NOT NULL DEFAULT 20000,
    "valuation_method" "ValuationMethod" NOT NULL DEFAULT 'fifo',
    "idle_lock_minutes" INTEGER NOT NULL DEFAULT 15,
    "loyalty_earn_per_cents" BIGINT NOT NULL DEFAULT 10000,
    "loyalty_redeem_value_cents" BIGINT NOT NULL DEFAULT 100,
    "daily_report_enabled" BOOLEAN NOT NULL DEFAULT true,
    "daily_report_time" VARCHAR(8) NOT NULL DEFAULT '22:00',
    "daily_report_channel" "ReportChannel" NOT NULL DEFAULT 'both',
    "auto_backup_enabled" BOOLEAN NOT NULL DEFAULT true,
    "last_backup_at" TIMESTAMPTZ(3),
    "fraud_max_voids_per_shift" INTEGER NOT NULL DEFAULT 5,
    "fraud_max_discount_percent" DECIMAL(5,2) NOT NULL DEFAULT 15.00,
    "fraud_max_no_sale_drawer_opens" INTEGER NOT NULL DEFAULT 3,
    "fraud_large_cash_refund_cents" BIGINT NOT NULL DEFAULT 500000,
    "fraud_cash_shortage_alert_cents" BIGINT NOT NULL DEFAULT 50000,
    "modules_json" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tenant_settings_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "branches" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "address" TEXT,
    "phone" VARCHAR(40),
    "opening_hours" VARCHAR(120),
    "tax_rate_override" DECIMAL(5,2),
    "receipt_header" TEXT,
    "receipt_footer" TEXT,
    "negative_stock_policy" "NegativeStockPolicy" NOT NULL DEFAULT 'inherit',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "counters" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "invoice_prefix" VARCHAR(32) NOT NULL,
    "next_invoice_seq" BIGINT NOT NULL DEFAULT 1,
    "printer_width" "PrinterWidth" NOT NULL DEFAULT '80mm',
    "has_scale" BOOLEAN NOT NULL DEFAULT false,
    "has_cash_drawer" BOOLEAN NOT NULL DEFAULT true,
    "has_cfd" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "counters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_devices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "counter_id" UUID NOT NULL,
    "device_code" VARCHAR(32) NOT NULL,
    "device_name" VARCHAR(120) NOT NULL,
    "device_secret_hash" TEXT NOT NULL,
    "offline_seq_prefix" VARCHAR(32) NOT NULL,
    "last_offline_seq" BIGINT NOT NULL DEFAULT 0,
    "hardware_config_json" JSONB,
    "app_version" VARCHAR(32),
    "last_sync_seq" BIGINT NOT NULL DEFAULT 0,
    "last_seen_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "permissions_json" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "username" VARCHAR(64) NOT NULL,
    "email" VARCHAR(160),
    "password_hash" TEXT NOT NULL,
    "pin_hash" TEXT,
    "offline_pin_verifier" TEXT,
    "nfc_badge_uid" VARCHAR(80),
    "phone" VARCHAR(40),
    "all_branches" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failed_pin_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_branches" (
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,

    CONSTRAINT "user_branches_pkey" PRIMARY KEY ("tenant_id","user_id","branch_id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "refresh_token_hash" TEXT NOT NULL,
    "ip_address" VARCHAR(64),
    "user_agent" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_records" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "clock_in_at" TIMESTAMPTZ(3) NOT NULL,
    "clock_out_at" TIMESTAMPTZ(3),
    "duration_minutes" INTEGER,
    "clock_in_photo_url" TEXT,
    "note" TEXT,

    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "parent_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "name_si" VARCHAR(160),
    "name_ta" VARCHAR(160),
    "icon" VARCHAR(40) NOT NULL DEFAULT 'package',
    "color" VARCHAR(24) NOT NULL DEFAULT '#0ea5e9',
    "show_in_quick_keys" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "plu" VARCHAR(20),
    "name" VARCHAR(180) NOT NULL,
    "name_si" VARCHAR(200),
    "name_ta" VARCHAR(200),
    "brand" VARCHAR(100) NOT NULL DEFAULT '',
    "unit" "ProductUnit" NOT NULL DEFAULT 'pcs',
    "purchase_unit" VARCHAR(48),
    "purchase_to_base_factor" DECIMAL(12,4) NOT NULL DEFAULT 1.0000,
    "sell_factor" DECIMAL(12,4),
    "is_service" BOOLEAN NOT NULL DEFAULT false,
    "is_weighted" BOOLEAN NOT NULL DEFAULT false,
    "tare_weight_kg" DECIMAL(10,3) NOT NULL DEFAULT 0.000,
    "variant_group" VARCHAR(80),
    "variant_label" VARCHAR(80),
    "cost_cents" BIGINT NOT NULL DEFAULT 0,
    "selling_price_cents" BIGINT NOT NULL,
    "mrp_cents" BIGINT NOT NULL,
    "wholesale_price_cents" BIGINT,
    "min_allowed_price_cents" BIGINT NOT NULL DEFAULT 0,
    "tax_class" "TaxClass" NOT NULL DEFAULT 'inclusive',
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    "reorder_level" DECIMAL(14,3) NOT NULL DEFAULT 10.000,
    "negative_stock_policy" "NegativeStockPolicy" NOT NULL DEFAULT 'inherit',
    "track_expiry" BOOLEAN NOT NULL DEFAULT true,
    "age_restricted" BOOLEAN NOT NULL DEFAULT false,
    "min_age" INTEGER,
    "bottle_deposit_cents" BIGINT,
    "is_favorite" BOOLEAN NOT NULL DEFAULT false,
    "emoji" VARCHAR(16),
    "image_url" TEXT,
    "image_color" VARCHAR(24),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_barcodes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "barcode" VARCHAR(64) NOT NULL,
    "pack_qty" DECIMAL(12,3) NOT NULL DEFAULT 1.000,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_barcodes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_branch_settings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "reorder_level" DECIMAL(14,3),
    "selling_price_override_cents" BIGINT,
    "mrp_override_cents" BIGINT,
    "negative_stock_policy_override" "NegativeStockPolicy",
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "product_branch_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(140) NOT NULL,
    "type" "PromotionType" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "coupon_code" VARCHAR(40),
    "category_id" UUID,
    "buy_qty" INTEGER,
    "get_qty" INTEGER,
    "min_qty" DECIMAL(12,3),
    "discount_percent" DECIMAL(5,2),
    "discount_fixed_cents" BIGINT,
    "override_unit_price_cents" BIGINT,
    "near_expiry_days" INTEGER,
    "valid_from" TIMESTAMPTZ(3),
    "valid_to" TIMESTAMPTZ(3),
    "priority" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotion_products" (
    "tenant_id" UUID NOT NULL,
    "promotion_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,

    CONSTRAINT "promotion_products_pkey" PRIMARY KEY ("tenant_id","promotion_id","product_id")
);

-- CreateTable
CREATE TABLE "promotion_branches" (
    "tenant_id" UUID NOT NULL,
    "promotion_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,

    CONSTRAINT "promotion_branches_pkey" PRIMARY KEY ("tenant_id","promotion_id","branch_id")
);

-- CreateTable
CREATE TABLE "scheduled_price_pushes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "all_branches" BOOLEAN NOT NULL DEFAULT true,
    "effective_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "PricePushStatus" NOT NULL DEFAULT 'scheduled',
    "created_by_user_id" UUID NOT NULL,
    "applied_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scheduled_price_pushes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scheduled_price_push_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "push_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "old_price_cents" BIGINT NOT NULL,
    "new_price_cents" BIGINT NOT NULL,
    "new_mrp_cents" BIGINT,

    CONSTRAINT "scheduled_price_push_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scheduled_price_push_branches" (
    "tenant_id" UUID NOT NULL,
    "push_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,

    CONSTRAINT "scheduled_price_push_branches_pkey" PRIMARY KEY ("tenant_id","push_id","branch_id")
);

-- CreateTable
CREATE TABLE "stock_batches" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "grn_id" UUID,
    "batch_number" VARCHAR(64) NOT NULL,
    "serial_number" VARCHAR(80),
    "expiry_date" DATE,
    "cost_cents" BIGINT NOT NULL,
    "mrp_cents" BIGINT NOT NULL,
    "selling_price_cents" BIGINT NOT NULL,
    "qty_on_hand" DECIMAL(14,3) NOT NULL,
    "is_negative_bucket" BOOLEAN NOT NULL DEFAULT false,
    "clearance_discount_percent" DECIMAL(5,2),
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_ledger" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "batch_id" UUID,
    "movement_type" "StockMovementType" NOT NULL,
    "qty_change" DECIMAL(14,3) NOT NULL,
    "balance_after" DECIMAL(14,3) NOT NULL,
    "unit_cost_cents" BIGINT NOT NULL,
    "total_cost_cents" BIGINT NOT NULL,
    "cleared_negative_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "added_available_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "reference_type" VARCHAR(60) NOT NULL,
    "reference_id" UUID NOT NULL,
    "reference_no" VARCHAR(64) NOT NULL,
    "reason" TEXT,
    "photo_url" TEXT,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cogs_adjustments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "sale_item_id" UUID NOT NULL,
    "grn_id" UUID NOT NULL,
    "grn_item_id" UUID NOT NULL,
    "qty_cleared" DECIMAL(14,3) NOT NULL,
    "provisional_unit_cost_cents" BIGINT NOT NULL,
    "actual_unit_cost_cents" BIGINT NOT NULL,
    "cogs_delta_cents" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cogs_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "transfer_no" VARCHAR(48) NOT NULL,
    "from_branch_id" UUID NOT NULL,
    "to_branch_id" UUID NOT NULL,
    "status" "StockTransferStatus" NOT NULL DEFAULT 'requested',
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "dispatched_by_user_id" UUID,
    "received_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatched_at" TIMESTAMPTZ(3),
    "received_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "source_batch_id" UUID,
    "dest_batch_id" UUID,
    "requested_qty" DECIMAL(14,3) NOT NULL,
    "dispatched_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "received_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "unit_cost_cents" BIGINT NOT NULL,

    CONSTRAINT "stock_transfer_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(32),
    "name" VARCHAR(160) NOT NULL,
    "contact_person" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(40) NOT NULL,
    "whatsapp" VARCHAR(40),
    "email" VARCHAR(160),
    "address" TEXT,
    "tax_id" VARCHAR(64),
    "bank_details" TEXT,
    "credit_days" INTEGER NOT NULL DEFAULT 30,
    "payable_balance_cents" BIGINT NOT NULL DEFAULT 0,
    "credit_note_balance_cents" BIGINT NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_products" (
    "tenant_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "supplier_sku" VARCHAR(64),
    "last_cost_cents" BIGINT NOT NULL DEFAULT 0,
    "is_preferred" BOOLEAN NOT NULL DEFAULT false,
    "lead_time_days" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "supplier_products_pkey" PRIMARY KEY ("tenant_id","supplier_id","product_id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "po_number" VARCHAR(48) NOT NULL,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'draft',
    "total_cents" BIGINT NOT NULL DEFAULT 0,
    "expected_date" DATE,
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "po_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "ordered_qty" DECIMAL(14,3) NOT NULL,
    "received_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "unit_cost_cents" BIGINT NOT NULL,
    "line_total_cents" BIGINT NOT NULL,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "po_id" UUID,
    "supplier_id" UUID NOT NULL,
    "grn_number" VARCHAR(48) NOT NULL,
    "supplier_invoice_no" VARCHAR(80) NOT NULL,
    "supplier_invoice_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "attachment_url" TEXT,
    "subtotal_cents" BIGINT NOT NULL,
    "tax_total_cents" BIGINT NOT NULL,
    "grand_total_cents" BIGINT NOT NULL,
    "paid_cents" BIGINT NOT NULL DEFAULT 0,
    "returned_total_cents" BIGINT NOT NULL DEFAULT 0,
    "payment_status" "GrnPaymentStatus" NOT NULL DEFAULT 'unpaid',
    "status" "GrnStatus" NOT NULL DEFAULT 'draft',
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "approved_by_user_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grn_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "grn_id" UUID NOT NULL,
    "po_item_id" UUID,
    "product_id" UUID NOT NULL,
    "ordered_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "received_qty" DECIMAL(14,3) NOT NULL,
    "free_bonus_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "returned_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "previous_cost_cents" BIGINT NOT NULL DEFAULT 0,
    "unit_cost_cents" BIGINT NOT NULL,
    "effective_unit_cost_cents" BIGINT NOT NULL,
    "new_selling_price_cents" BIGINT NOT NULL,
    "mrp_cents" BIGINT NOT NULL,
    "batch_number" VARCHAR(64) NOT NULL,
    "expiry_date" DATE,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    "line_total_cents" BIGINT NOT NULL,
    "cost_hike_percent" DECIMAL(7,2),

    CONSTRAINT "grn_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_returns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "grn_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "debit_note_no" VARCHAR(48) NOT NULL,
    "total_cents" BIGINT NOT NULL,
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_return_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "purchase_return_id" UUID NOT NULL,
    "grn_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "batch_id" UUID,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_cost_cents" BIGINT NOT NULL,
    "line_total_cents" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "purchase_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "voucher_no" VARCHAR(48) NOT NULL,
    "method" "SupplierPaymentMethod" NOT NULL,
    "amount_cents" BIGINT NOT NULL,
    "reference" VARCHAR(100),
    "cheque_no" VARCHAR(64),
    "bank_name" VARCHAR(100),
    "pdc_maturity_date" DATE,
    "pdc_status" "PdcStatus" NOT NULL DEFAULT 'na',
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payment_allocations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "supplier_payment_id" UUID NOT NULL,
    "grn_id" UUID NOT NULL,
    "amount_cents" BIGINT NOT NULL,

    CONSTRAINT "supplier_payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_ledger" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "entry_type" "SupplierLedgerEntryType" NOT NULL,
    "amount_delta_cents" BIGINT NOT NULL,
    "balance_after_cents" BIGINT NOT NULL,
    "reference_type" VARCHAR(60) NOT NULL,
    "reference_id" UUID NOT NULL,
    "reference_no" VARCHAR(64) NOT NULL,
    "due_date" DATE,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" VARCHAR(140) NOT NULL,
    "phone" VARCHAR(40) NOT NULL,
    "email" VARCHAR(160),
    "address" TEXT,
    "birthday" DATE,
    "tax_id" VARCHAR(64),
    "customer_group" "CustomerGroup" NOT NULL DEFAULT 'regular',
    "preferred_receipt" "ReceiptPreference" NOT NULL DEFAULT 'print',
    "loyalty_points" BIGINT NOT NULL DEFAULT 0,
    "loyalty_pin_hash" TEXT,
    "tier" "LoyaltyTier" NOT NULL DEFAULT 'Bronze',
    "credit_limit_cents" BIGINT NOT NULL DEFAULT 0,
    "credit_balance_cents" BIGINT NOT NULL DEFAULT 0,
    "lifetime_spend_cents" BIGINT NOT NULL DEFAULT 0,
    "visit_count" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_credit_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "shift_id" UUID,
    "customer_id" UUID NOT NULL,
    "receipt_no" VARCHAR(48) NOT NULL,
    "amount_cents" BIGINT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(100),
    "received_by_user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_credit_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_credit_ledger" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "entry_type" "CustomerCreditEntryType" NOT NULL,
    "amount_delta_cents" BIGINT NOT NULL,
    "balance_after_cents" BIGINT NOT NULL,
    "reference_type" VARCHAR(60) NOT NULL,
    "reference_id" UUID NOT NULL,
    "reference_no" VARCHAR(64) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_credit_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loyalty_ledger" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "entry_type" "LoyaltyEntryType" NOT NULL,
    "points_delta" BIGINT NOT NULL,
    "balance_after" BIGINT NOT NULL,
    "reference_type" VARCHAR(60) NOT NULL,
    "reference_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_vouchers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "customer_id" UUID,
    "source_return_id" UUID,
    "initial_amount_cents" BIGINT NOT NULL,
    "balance_cents" BIGINT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "store_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voucher_redemptions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "voucher_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "sale_payment_id" UUID NOT NULL,
    "amount_cents" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voucher_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "held_carts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "counter_id" UUID,
    "ticket_code" VARCHAR(48) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "customer_id" UUID,
    "payload_json" JSONB NOT NULL,
    "is_queue_buster" BOOLEAN NOT NULL DEFAULT false,
    "created_by_user_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "held_carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "counter_id" UUID NOT NULL,
    "device_id" UUID,
    "shift_id" UUID,
    "cashier_id" UUID NOT NULL,
    "customer_id" UUID,
    "invoice_no" VARCHAR(64) NOT NULL,
    "offline_invoice_no" VARCHAR(64),
    "idempotency_key" VARCHAR(100) NOT NULL,
    "subtotal_cents" BIGINT NOT NULL,
    "item_discount_total_cents" BIGINT NOT NULL DEFAULT 0,
    "promo_discount_total_cents" BIGINT NOT NULL DEFAULT 0,
    "bill_discount_cents" BIGINT NOT NULL DEFAULT 0,
    "bottle_deposit_total_cents" BIGINT NOT NULL DEFAULT 0,
    "tax_total_cents" BIGINT NOT NULL DEFAULT 0,
    "grand_total_cents" BIGINT NOT NULL,
    "total_cost_cents" BIGINT NOT NULL DEFAULT 0,
    "paid_cents" BIGINT NOT NULL,
    "change_cents" BIGINT NOT NULL DEFAULT 0,
    "credit_amount_cents" BIGINT NOT NULL DEFAULT 0,
    "loyalty_points_earned" INTEGER NOT NULL DEFAULT 0,
    "loyalty_points_redeemed" INTEGER NOT NULL DEFAULT 0,
    "coupon_code" VARCHAR(40),
    "status" "SaleStatus" NOT NULL DEFAULT 'completed',
    "source" "SaleSource" NOT NULL DEFAULT 'pos',
    "is_offline_created" BOOLEAN NOT NULL DEFAULT false,
    "client_created_at" TIMESTAMPTZ(3) NOT NULL,
    "synced_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sku_snapshot" VARCHAR(64) NOT NULL,
    "name_snapshot" VARCHAR(180) NOT NULL,
    "unit_snapshot" VARCHAR(20) NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "gross_weight_kg" DECIMAL(10,3),
    "tare_weight_kg" DECIMAL(10,3),
    "returned_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "mrp_cents" BIGINT NOT NULL,
    "unit_price_cents" BIGINT NOT NULL,
    "manual_discount_cents" BIGINT NOT NULL DEFAULT 0,
    "promo_discount_cents" BIGINT NOT NULL DEFAULT 0,
    "promo_label" VARCHAR(160),
    "tax_class" "TaxClass" NOT NULL,
    "tax_rate" DECIMAL(5,2) NOT NULL,
    "tax_amount_cents" BIGINT NOT NULL DEFAULT 0,
    "line_total_cents" BIGINT NOT NULL,
    "bottle_deposit_cents" BIGINT NOT NULL DEFAULT 0,
    "provisional_unit_cost_cents" BIGINT NOT NULL,
    "settled_unit_cost_cents" BIGINT NOT NULL,
    "total_cost_cents" BIGINT NOT NULL,
    "negative_qty_deficit" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "cleared_negative_qty" DECIMAL(14,3) NOT NULL DEFAULT 0.000,
    "cogs_status" "CogsStatus" NOT NULL DEFAULT 'settled',
    "age_verified" BOOLEAN NOT NULL DEFAULT false,
    "override_grant_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_item_batch_allocations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sale_item_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_cost_cents" BIGINT NOT NULL,

    CONSTRAINT "sale_item_batch_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amount_cents" BIGINT NOT NULL,
    "tendered_cents" BIGINT,
    "change_cents" BIGINT,
    "reference" VARCHAR(120),
    "voucher_id" UUID,
    "payer_label" VARCHAR(80),
    "gateway_tx_id" VARCHAR(120),
    "gateway_status" VARCHAR(32),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "returns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "counter_id" UUID NOT NULL,
    "shift_id" UUID,
    "original_sale_id" UUID,
    "cashier_id" UUID NOT NULL,
    "approved_by_user_id" UUID,
    "customer_id" UUID,
    "return_no" VARCHAR(48) NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "total_refund_cents" BIGINT NOT NULL,
    "total_exchange_cents" BIGINT NOT NULL DEFAULT 0,
    "net_difference_cents" BIGINT NOT NULL,
    "refund_method" "PaymentMethod" NOT NULL,
    "loyalty_points_reversed" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "return_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "original_sale_item_id" UUID,
    "product_id" UUID NOT NULL,
    "batch_id" UUID,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_price_cents" BIGINT NOT NULL,
    "refund_cents" BIGINT NOT NULL,
    "condition" "ReturnCondition" NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "return_exchange_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "batch_id" UUID,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_price_cents" BIGINT NOT NULL,
    "unit_cost_cents" BIGINT NOT NULL,
    "line_total_cents" BIGINT NOT NULL,

    CONSTRAINT "return_exchange_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID,
    "quote_no" VARCHAR(48) NOT NULL,
    "customer_name" VARCHAR(140) NOT NULL,
    "customer_phone" VARCHAR(40),
    "valid_until" DATE NOT NULL,
    "status" "QuotationStatus" NOT NULL DEFAULT 'open',
    "subtotal_cents" BIGINT NOT NULL,
    "discount_cents" BIGINT NOT NULL DEFAULT 0,
    "tax_cents" BIGINT NOT NULL DEFAULT 0,
    "grand_total_cents" BIGINT NOT NULL,
    "notes" TEXT,
    "converted_sale_id" UUID,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotation_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "quotation_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "name_snapshot" VARCHAR(180) NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_price_cents" BIGINT NOT NULL,
    "discount_cents" BIGINT NOT NULL DEFAULT 0,
    "tax_class" "TaxClass" NOT NULL,
    "tax_rate" DECIMAL(5,2) NOT NULL,
    "tax_amount_cents" BIGINT NOT NULL DEFAULT 0,
    "line_total_cents" BIGINT NOT NULL,

    CONSTRAINT "quotation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID,
    "order_no" VARCHAR(48) NOT NULL,
    "channel" "OrderChannel" NOT NULL DEFAULT 'whatsapp',
    "fulfillment_type" "FulfillmentType" NOT NULL DEFAULT 'pickup',
    "customer_name" VARCHAR(140) NOT NULL,
    "customer_phone" VARCHAR(40) NOT NULL,
    "delivery_address" TEXT,
    "status" "GroceryOrderStatus" NOT NULL DEFAULT 'new',
    "total_cents" BIGINT NOT NULL,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "sale_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "grocery_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grocery_order_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "name_snapshot" VARCHAR(180) NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_price_cents" BIGINT NOT NULL,
    "line_total_cents" BIGINT NOT NULL,

    CONSTRAINT "grocery_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_shifts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "counter_id" UUID NOT NULL,
    "device_id" UUID,
    "cashier_id" UUID NOT NULL,
    "status" "CashShiftStatus" NOT NULL DEFAULT 'open',
    "opening_float_cents" BIGINT NOT NULL,
    "cash_sales_cents" BIGINT NOT NULL DEFAULT 0,
    "card_sales_cents" BIGINT NOT NULL DEFAULT 0,
    "digital_sales_cents" BIGINT NOT NULL DEFAULT 0,
    "credit_sales_cents" BIGINT NOT NULL DEFAULT 0,
    "cash_refunds_cents" BIGINT NOT NULL DEFAULT 0,
    "cash_credit_collections_cents" BIGINT NOT NULL DEFAULT 0,
    "cash_in_total_cents" BIGINT NOT NULL DEFAULT 0,
    "safe_drops_total_cents" BIGINT NOT NULL DEFAULT 0,
    "expected_cash_cents" BIGINT NOT NULL,
    "counted_cash_cents" BIGINT,
    "variance_cents" BIGINT,
    "denominations_json" JSONB,
    "variance_note" TEXT,
    "void_count" INTEGER NOT NULL DEFAULT 0,
    "no_sale_drawer_count" INTEGER NOT NULL DEFAULT 0,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "cash_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_movements" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "shift_id" UUID NOT NULL,
    "type" "CashMovementType" NOT NULL,
    "amount_cents" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses_income" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "kind" "ExpenseIncomeKind" NOT NULL,
    "category" VARCHAR(80) NOT NULL,
    "description" TEXT NOT NULL,
    "amount_cents" BIGINT NOT NULL,
    "payment_method" "ExpensePaymentMethod" NOT NULL,
    "entry_date" DATE NOT NULL,
    "receipt_url" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_income_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID,
    "counter_id" UUID,
    "user_id" UUID,
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(60) NOT NULL,
    "entity_id" VARCHAR(100) NOT NULL,
    "old_value_json" JSONB,
    "new_value_json" JSONB,
    "severity" "AuditSeverity" NOT NULL DEFAULT 'info',
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fraud_alerts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "shift_id" UUID,
    "rule_code" VARCHAR(64) NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "details" TEXT NOT NULL,
    "cashier_id" UUID NOT NULL,
    "severity" "FraudSeverity" NOT NULL DEFAULT 'warning',
    "acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "acknowledged_by_user_id" UUID,
    "acknowledged_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fraud_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remote_approval_requests" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "counter_id" UUID,
    "requested_by_user_id" UUID NOT NULL,
    "action_type" "ApprovalActionType" NOT NULL,
    "summary" TEXT NOT NULL,
    "payload_json" JSONB,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'pending',
    "resolved_by_user_id" UUID,
    "override_token_hash" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "remote_approval_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_inbox" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "entity_type" "SyncEntityType" NOT NULL,
    "entity_id" UUID NOT NULL,
    "status" "SyncInboxStatus" NOT NULL DEFAULT 'applied',
    "conflict_notes" TEXT,
    "client_created_at" TIMESTAMPTZ(3) NOT NULL,
    "processed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_inbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_change_log" (
    "seq" BIGSERIAL NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID,
    "entity_type" VARCHAR(48) NOT NULL,
    "entity_id" UUID NOT NULL,
    "operation" "SyncChangeOperation" NOT NULL DEFAULT 'upsert',
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_change_log_pkey" PRIMARY KEY ("seq")
);

-- CreateTable
CREATE TABLE "backup_records" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "scope" VARCHAR(40) NOT NULL DEFAULT 'tenant_export',
    "storage_key" TEXT NOT NULL,
    "encryption_algo" VARCHAR(32) NOT NULL DEFAULT 'AES-256-GCM',
    "size_bytes" BIGINT NOT NULL DEFAULT 0,
    "checksum_sha256" VARCHAR(64),
    "status" "BackupStatus" NOT NULL DEFAULT 'running',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "branch_id" UUID,
    "channel" "NotificationChannel" NOT NULL,
    "event_type" VARCHAR(64) NOT NULL,
    "recipient" VARCHAR(180) NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'queued',
    "provider_ref" VARCHAR(120),
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE INDEX "tenant_subscriptions_tenant_id_status_idx" ON "tenant_subscriptions"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "branches_tenant_id_active_idx" ON "branches"("tenant_id", "active");

-- CreateIndex
CREATE UNIQUE INDEX "branches_tenant_id_code_key" ON "branches"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "counters_tenant_id_branch_id_idx" ON "counters"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "counters_tenant_id_branch_id_code_key" ON "counters"("tenant_id", "branch_id", "code");

-- CreateIndex
CREATE INDEX "pos_devices_tenant_id_branch_id_counter_id_idx" ON "pos_devices"("tenant_id", "branch_id", "counter_id");

-- CreateIndex
CREATE UNIQUE INDEX "pos_devices_tenant_id_device_code_key" ON "pos_devices"("tenant_id", "device_code");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_code_key" ON "roles"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "users_tenant_id_role_id_active_idx" ON "users"("tenant_id", "role_id", "active");

-- CreateIndex
CREATE UNIQUE INDEX "users_tenant_id_username_key" ON "users"("tenant_id", "username");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_refresh_token_hash_key" ON "auth_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "auth_sessions_tenant_id_user_id_idx" ON "auth_sessions"("tenant_id", "user_id");

-- CreateIndex
CREATE INDEX "auth_sessions_expires_at_idx" ON "auth_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "attendance_records_tenant_id_branch_id_clock_in_at_idx" ON "attendance_records"("tenant_id", "branch_id", "clock_in_at");

-- CreateIndex
CREATE INDEX "attendance_records_tenant_id_user_id_clock_in_at_idx" ON "attendance_records"("tenant_id", "user_id", "clock_in_at");

-- CreateIndex
CREATE INDEX "categories_tenant_id_sort_order_idx" ON "categories"("tenant_id", "sort_order");

-- CreateIndex
CREATE INDEX "products_tenant_id_category_id_archived_at_idx" ON "products"("tenant_id", "category_id", "archived_at");

-- CreateIndex
CREATE INDEX "products_tenant_id_is_favorite_archived_at_idx" ON "products"("tenant_id", "is_favorite", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "products_tenant_id_sku_key" ON "products"("tenant_id", "sku");

-- CreateIndex
CREATE INDEX "product_barcodes_tenant_id_product_id_idx" ON "product_barcodes"("tenant_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_barcodes_tenant_id_barcode_key" ON "product_barcodes"("tenant_id", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "product_branch_settings_tenant_id_product_id_branch_id_key" ON "product_branch_settings"("tenant_id", "product_id", "branch_id");

-- CreateIndex
CREATE INDEX "promotions_tenant_id_active_type_idx" ON "promotions"("tenant_id", "active", "type");

-- CreateIndex
CREATE INDEX "scheduled_price_pushes_tenant_id_status_effective_at_idx" ON "scheduled_price_pushes"("tenant_id", "status", "effective_at");

-- CreateIndex
CREATE INDEX "scheduled_price_push_items_tenant_id_push_id_idx" ON "scheduled_price_push_items"("tenant_id", "push_id");

-- CreateIndex
CREATE INDEX "stock_batches_tenant_id_branch_id_product_id_idx" ON "stock_batches"("tenant_id", "branch_id", "product_id");

-- CreateIndex
CREATE INDEX "stock_batches_tenant_id_branch_id_expiry_date_idx" ON "stock_batches"("tenant_id", "branch_id", "expiry_date");

-- CreateIndex
CREATE INDEX "stock_ledger_tenant_id_branch_id_product_id_created_at_idx" ON "stock_ledger"("tenant_id", "branch_id", "product_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_ledger_tenant_id_reference_id_idx" ON "stock_ledger"("tenant_id", "reference_id");

-- CreateIndex
CREATE INDEX "stock_ledger_tenant_id_movement_type_created_at_idx" ON "stock_ledger"("tenant_id", "movement_type", "created_at");

-- CreateIndex
CREATE INDEX "cogs_adjustments_tenant_id_branch_id_created_at_idx" ON "cogs_adjustments"("tenant_id", "branch_id", "created_at");

-- CreateIndex
CREATE INDEX "cogs_adjustments_tenant_id_grn_id_idx" ON "cogs_adjustments"("tenant_id", "grn_id");

-- CreateIndex
CREATE INDEX "cogs_adjustments_tenant_id_sale_id_idx" ON "cogs_adjustments"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "stock_transfers_tenant_id_status_created_at_idx" ON "stock_transfers"("tenant_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_tenant_id_transfer_no_key" ON "stock_transfers"("tenant_id", "transfer_no");

-- CreateIndex
CREATE INDEX "stock_transfer_items_tenant_id_transfer_id_idx" ON "stock_transfer_items"("tenant_id", "transfer_id");

-- CreateIndex
CREATE INDEX "suppliers_tenant_id_active_name_idx" ON "suppliers"("tenant_id", "active", "name");

-- CreateIndex
CREATE INDEX "purchase_orders_tenant_id_branch_id_status_created_at_idx" ON "purchase_orders"("tenant_id", "branch_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_tenant_id_po_number_key" ON "purchase_orders"("tenant_id", "po_number");

-- CreateIndex
CREATE INDEX "purchase_order_items_tenant_id_po_id_idx" ON "purchase_order_items"("tenant_id", "po_id");

-- CreateIndex
CREATE INDEX "grns_tenant_id_branch_id_status_created_at_idx" ON "grns"("tenant_id", "branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "grns_tenant_id_supplier_id_payment_status_due_date_idx" ON "grns"("tenant_id", "supplier_id", "payment_status", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "grns_tenant_id_grn_number_key" ON "grns"("tenant_id", "grn_number");

-- CreateIndex
CREATE INDEX "grn_items_tenant_id_grn_id_idx" ON "grn_items"("tenant_id", "grn_id");

-- CreateIndex
CREATE INDEX "grn_items_tenant_id_product_id_idx" ON "grn_items"("tenant_id", "product_id");

-- CreateIndex
CREATE INDEX "purchase_returns_tenant_id_supplier_id_created_at_idx" ON "purchase_returns"("tenant_id", "supplier_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_tenant_id_debit_note_no_key" ON "purchase_returns"("tenant_id", "debit_note_no");

-- CreateIndex
CREATE INDEX "purchase_return_items_tenant_id_purchase_return_id_idx" ON "purchase_return_items"("tenant_id", "purchase_return_id");

-- CreateIndex
CREATE INDEX "supplier_payments_tenant_id_supplier_id_created_at_idx" ON "supplier_payments"("tenant_id", "supplier_id", "created_at");

-- CreateIndex
CREATE INDEX "supplier_payments_tenant_id_pdc_status_pdc_maturity_date_idx" ON "supplier_payments"("tenant_id", "pdc_status", "pdc_maturity_date");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_tenant_id_voucher_no_key" ON "supplier_payments"("tenant_id", "voucher_no");

-- CreateIndex
CREATE INDEX "supplier_payment_allocations_tenant_id_supplier_payment_id_idx" ON "supplier_payment_allocations"("tenant_id", "supplier_payment_id");

-- CreateIndex
CREATE INDEX "supplier_payment_allocations_tenant_id_grn_id_idx" ON "supplier_payment_allocations"("tenant_id", "grn_id");

-- CreateIndex
CREATE INDEX "supplier_ledger_tenant_id_supplier_id_created_at_idx" ON "supplier_ledger"("tenant_id", "supplier_id", "created_at");

-- CreateIndex
CREATE INDEX "customers_tenant_id_customer_group_active_idx" ON "customers"("tenant_id", "customer_group", "active");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_phone_key" ON "customers"("tenant_id", "phone");

-- CreateIndex
CREATE INDEX "customer_credit_payments_tenant_id_customer_id_created_at_idx" ON "customer_credit_payments"("tenant_id", "customer_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_credit_payments_tenant_id_idempotency_key_key" ON "customer_credit_payments"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "customer_credit_payments_tenant_id_receipt_no_key" ON "customer_credit_payments"("tenant_id", "receipt_no");

-- CreateIndex
CREATE INDEX "customer_credit_ledger_tenant_id_customer_id_created_at_idx" ON "customer_credit_ledger"("tenant_id", "customer_id", "created_at");

-- CreateIndex
CREATE INDEX "loyalty_ledger_tenant_id_customer_id_created_at_idx" ON "loyalty_ledger"("tenant_id", "customer_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "store_vouchers_source_return_id_key" ON "store_vouchers"("source_return_id");

-- CreateIndex
CREATE INDEX "store_vouchers_tenant_id_active_idx" ON "store_vouchers"("tenant_id", "active");

-- CreateIndex
CREATE UNIQUE INDEX "store_vouchers_tenant_id_code_key" ON "store_vouchers"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "voucher_redemptions_tenant_id_voucher_id_idx" ON "voucher_redemptions"("tenant_id", "voucher_id");

-- CreateIndex
CREATE INDEX "held_carts_tenant_id_branch_id_created_at_idx" ON "held_carts"("tenant_id", "branch_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "held_carts_tenant_id_ticket_code_key" ON "held_carts"("tenant_id", "ticket_code");

-- CreateIndex
CREATE INDEX "sales_tenant_id_branch_id_created_at_idx" ON "sales"("tenant_id", "branch_id", "created_at");

-- CreateIndex
CREATE INDEX "sales_tenant_id_shift_id_idx" ON "sales"("tenant_id", "shift_id");

-- CreateIndex
CREATE INDEX "sales_tenant_id_customer_id_created_at_idx" ON "sales"("tenant_id", "customer_id", "created_at");

-- CreateIndex
CREATE INDEX "sales_tenant_id_cashier_id_created_at_idx" ON "sales"("tenant_id", "cashier_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "sales_tenant_id_invoice_no_key" ON "sales"("tenant_id", "invoice_no");

-- CreateIndex
CREATE UNIQUE INDEX "sales_tenant_id_idempotency_key_key" ON "sales"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "sale_items_tenant_id_sale_id_idx" ON "sale_items"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "sale_items_tenant_id_branch_id_product_id_created_at_idx" ON "sale_items"("tenant_id", "branch_id", "product_id", "created_at");

-- CreateIndex
CREATE INDEX "sale_item_batch_allocations_tenant_id_sale_item_id_idx" ON "sale_item_batch_allocations"("tenant_id", "sale_item_id");

-- CreateIndex
CREATE INDEX "sale_item_batch_allocations_tenant_id_batch_id_idx" ON "sale_item_batch_allocations"("tenant_id", "batch_id");

-- CreateIndex
CREATE INDEX "sale_payments_tenant_id_sale_id_idx" ON "sale_payments"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "sale_payments_tenant_id_method_created_at_idx" ON "sale_payments"("tenant_id", "method", "created_at");

-- CreateIndex
CREATE INDEX "returns_tenant_id_branch_id_created_at_idx" ON "returns"("tenant_id", "branch_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "returns_tenant_id_return_no_key" ON "returns"("tenant_id", "return_no");

-- CreateIndex
CREATE UNIQUE INDEX "returns_tenant_id_idempotency_key_key" ON "returns"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "return_items_tenant_id_return_id_idx" ON "return_items"("tenant_id", "return_id");

-- CreateIndex
CREATE INDEX "return_exchange_items_tenant_id_return_id_idx" ON "return_exchange_items"("tenant_id", "return_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_converted_sale_id_key" ON "quotations"("converted_sale_id");

-- CreateIndex
CREATE INDEX "quotations_tenant_id_branch_id_status_created_at_idx" ON "quotations"("tenant_id", "branch_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_tenant_id_quote_no_key" ON "quotations"("tenant_id", "quote_no");

-- CreateIndex
CREATE INDEX "quotation_items_tenant_id_quotation_id_idx" ON "quotation_items"("tenant_id", "quotation_id");

-- CreateIndex
CREATE UNIQUE INDEX "grocery_orders_sale_id_key" ON "grocery_orders"("sale_id");

-- CreateIndex
CREATE INDEX "grocery_orders_tenant_id_branch_id_status_created_at_idx" ON "grocery_orders"("tenant_id", "branch_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "grocery_orders_tenant_id_order_no_key" ON "grocery_orders"("tenant_id", "order_no");

-- CreateIndex
CREATE INDEX "grocery_order_items_tenant_id_order_id_idx" ON "grocery_order_items"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "cash_shifts_tenant_id_branch_id_status_opened_at_idx" ON "cash_shifts"("tenant_id", "branch_id", "status", "opened_at");

-- CreateIndex
CREATE UNIQUE INDEX "cash_shifts_tenant_id_idempotency_key_key" ON "cash_shifts"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "cash_movements_tenant_id_shift_id_created_at_idx" ON "cash_movements"("tenant_id", "shift_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "cash_movements_tenant_id_idempotency_key_key" ON "cash_movements"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "expenses_income_tenant_id_branch_id_kind_entry_date_idx" ON "expenses_income"("tenant_id", "branch_id", "kind", "entry_date");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_created_at_idx" ON "audit_logs"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_branch_id_severity_created_at_idx" ON "audit_logs"("tenant_id", "branch_id", "severity", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_entity_type_entity_id_idx" ON "audit_logs"("tenant_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "fraud_alerts_tenant_id_branch_id_acknowledged_created_at_idx" ON "fraud_alerts"("tenant_id", "branch_id", "acknowledged", "created_at");

-- CreateIndex
CREATE INDEX "remote_approval_requests_tenant_id_branch_id_status_created_idx" ON "remote_approval_requests"("tenant_id", "branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "sync_inbox_tenant_id_device_id_processed_at_idx" ON "sync_inbox"("tenant_id", "device_id", "processed_at");

-- CreateIndex
CREATE UNIQUE INDEX "sync_inbox_tenant_id_idempotency_key_key" ON "sync_inbox"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "sync_change_log_tenant_id_seq_idx" ON "sync_change_log"("tenant_id", "seq");

-- CreateIndex
CREATE INDEX "sync_change_log_tenant_id_branch_id_seq_idx" ON "sync_change_log"("tenant_id", "branch_id", "seq");

-- CreateIndex
CREATE INDEX "backup_records_tenant_id_created_at_idx" ON "backup_records"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "notification_logs_tenant_id_status_created_at_idx" ON "notification_logs"("tenant_id", "status", "created_at");

-- AddForeignKey
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_settings" ADD CONSTRAINT "tenant_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "counters" ADD CONSTRAINT "counters_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "counters" ADD CONSTRAINT "counters_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_devices" ADD CONSTRAINT "pos_devices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_devices" ADD CONSTRAINT "pos_devices_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_devices" ADD CONSTRAINT "pos_devices_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "pos_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "pos_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_branch_settings" ADD CONSTRAINT "product_branch_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_branch_settings" ADD CONSTRAINT "product_branch_settings_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_branch_settings" ADD CONSTRAINT "product_branch_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_branches" ADD CONSTRAINT "promotion_branches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_branches" ADD CONSTRAINT "promotion_branches_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_branches" ADD CONSTRAINT "promotion_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_price_pushes" ADD CONSTRAINT "scheduled_price_pushes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_price_pushes" ADD CONSTRAINT "scheduled_price_pushes_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_price_push_items" ADD CONSTRAINT "scheduled_price_push_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_price_push_items" ADD CONSTRAINT "scheduled_price_push_items_push_id_fkey" FOREIGN KEY ("push_id") REFERENCES "scheduled_price_pushes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_price_push_items" ADD CONSTRAINT "scheduled_price_push_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_price_push_branches" ADD CONSTRAINT "scheduled_price_push_branches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_price_push_branches" ADD CONSTRAINT "scheduled_price_push_branches_push_id_fkey" FOREIGN KEY ("push_id") REFERENCES "scheduled_price_pushes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_price_push_branches" ADD CONSTRAINT "scheduled_price_push_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "grns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cogs_adjustments" ADD CONSTRAINT "cogs_adjustments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cogs_adjustments" ADD CONSTRAINT "cogs_adjustments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cogs_adjustments" ADD CONSTRAINT "cogs_adjustments_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cogs_adjustments" ADD CONSTRAINT "cogs_adjustments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cogs_adjustments" ADD CONSTRAINT "cogs_adjustments_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "sale_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cogs_adjustments" ADD CONSTRAINT "cogs_adjustments_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "grns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cogs_adjustments" ADD CONSTRAINT "cogs_adjustments_grn_item_id_fkey" FOREIGN KEY ("grn_item_id") REFERENCES "grn_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_from_branch_id_fkey" FOREIGN KEY ("from_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_to_branch_id_fkey" FOREIGN KEY ("to_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_dispatched_by_user_id_fkey" FOREIGN KEY ("dispatched_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_received_by_user_id_fkey" FOREIGN KEY ("received_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_source_batch_id_fkey" FOREIGN KEY ("source_batch_id") REFERENCES "stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_dest_batch_id_fkey" FOREIGN KEY ("dest_batch_id") REFERENCES "stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grns" ADD CONSTRAINT "grns_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grns" ADD CONSTRAINT "grns_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grns" ADD CONSTRAINT "grns_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grns" ADD CONSTRAINT "grns_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grns" ADD CONSTRAINT "grns_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grns" ADD CONSTRAINT "grns_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grn_items" ADD CONSTRAINT "grn_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grn_items" ADD CONSTRAINT "grn_items_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "grns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grn_items" ADD CONSTRAINT "grn_items_po_item_id_fkey" FOREIGN KEY ("po_item_id") REFERENCES "purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grn_items" ADD CONSTRAINT "grn_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "grns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_purchase_return_id_fkey" FOREIGN KEY ("purchase_return_id") REFERENCES "purchase_returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_grn_item_id_fkey" FOREIGN KEY ("grn_item_id") REFERENCES "grn_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_supplier_payment_id_fkey" FOREIGN KEY ("supplier_payment_id") REFERENCES "supplier_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "grns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_ledger" ADD CONSTRAINT "supplier_ledger_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_ledger" ADD CONSTRAINT "supplier_ledger_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_ledger" ADD CONSTRAINT "supplier_ledger_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_ledger" ADD CONSTRAINT "supplier_ledger_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_payments" ADD CONSTRAINT "customer_credit_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_payments" ADD CONSTRAINT "customer_credit_payments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_payments" ADD CONSTRAINT "customer_credit_payments_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "cash_shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_payments" ADD CONSTRAINT "customer_credit_payments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_payments" ADD CONSTRAINT "customer_credit_payments_received_by_user_id_fkey" FOREIGN KEY ("received_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_ledger" ADD CONSTRAINT "customer_credit_ledger_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_ledger" ADD CONSTRAINT "customer_credit_ledger_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_ledger" ADD CONSTRAINT "customer_credit_ledger_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_ledger" ADD CONSTRAINT "customer_credit_ledger_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_ledger" ADD CONSTRAINT "loyalty_ledger_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_ledger" ADD CONSTRAINT "loyalty_ledger_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_ledger" ADD CONSTRAINT "loyalty_ledger_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_vouchers" ADD CONSTRAINT "store_vouchers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_vouchers" ADD CONSTRAINT "store_vouchers_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_vouchers" ADD CONSTRAINT "store_vouchers_source_return_id_fkey" FOREIGN KEY ("source_return_id") REFERENCES "returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_redemptions" ADD CONSTRAINT "voucher_redemptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_redemptions" ADD CONSTRAINT "voucher_redemptions_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "store_vouchers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_redemptions" ADD CONSTRAINT "voucher_redemptions_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_redemptions" ADD CONSTRAINT "voucher_redemptions_sale_payment_id_fkey" FOREIGN KEY ("sale_payment_id") REFERENCES "sale_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "held_carts" ADD CONSTRAINT "held_carts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "held_carts" ADD CONSTRAINT "held_carts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "held_carts" ADD CONSTRAINT "held_carts_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "held_carts" ADD CONSTRAINT "held_carts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "held_carts" ADD CONSTRAINT "held_carts_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "pos_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "cash_shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_cashier_id_fkey" FOREIGN KEY ("cashier_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_override_grant_id_fkey" FOREIGN KEY ("override_grant_id") REFERENCES "remote_approval_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_item_batch_allocations" ADD CONSTRAINT "sale_item_batch_allocations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_item_batch_allocations" ADD CONSTRAINT "sale_item_batch_allocations_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "sale_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_item_batch_allocations" ADD CONSTRAINT "sale_item_batch_allocations_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "store_vouchers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "cash_shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_original_sale_id_fkey" FOREIGN KEY ("original_sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_cashier_id_fkey" FOREIGN KEY ("cashier_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_original_sale_item_id_fkey" FOREIGN KEY ("original_sale_item_id") REFERENCES "sale_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_exchange_items" ADD CONSTRAINT "return_exchange_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_exchange_items" ADD CONSTRAINT "return_exchange_items_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_exchange_items" ADD CONSTRAINT "return_exchange_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_exchange_items" ADD CONSTRAINT "return_exchange_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "stock_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_converted_sale_id_fkey" FOREIGN KEY ("converted_sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_items" ADD CONSTRAINT "quotation_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_orders" ADD CONSTRAINT "grocery_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_orders" ADD CONSTRAINT "grocery_orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_orders" ADD CONSTRAINT "grocery_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_orders" ADD CONSTRAINT "grocery_orders_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_order_items" ADD CONSTRAINT "grocery_order_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_order_items" ADD CONSTRAINT "grocery_order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "grocery_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grocery_order_items" ADD CONSTRAINT "grocery_order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "pos_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_cashier_id_fkey" FOREIGN KEY ("cashier_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "cash_shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses_income" ADD CONSTRAINT "expenses_income_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses_income" ADD CONSTRAINT "expenses_income_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses_income" ADD CONSTRAINT "expenses_income_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fraud_alerts" ADD CONSTRAINT "fraud_alerts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fraud_alerts" ADD CONSTRAINT "fraud_alerts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fraud_alerts" ADD CONSTRAINT "fraud_alerts_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "cash_shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fraud_alerts" ADD CONSTRAINT "fraud_alerts_cashier_id_fkey" FOREIGN KEY ("cashier_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fraud_alerts" ADD CONSTRAINT "fraud_alerts_acknowledged_by_user_id_fkey" FOREIGN KEY ("acknowledged_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remote_approval_requests" ADD CONSTRAINT "remote_approval_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remote_approval_requests" ADD CONSTRAINT "remote_approval_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remote_approval_requests" ADD CONSTRAINT "remote_approval_requests_counter_id_fkey" FOREIGN KEY ("counter_id") REFERENCES "counters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remote_approval_requests" ADD CONSTRAINT "remote_approval_requests_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remote_approval_requests" ADD CONSTRAINT "remote_approval_requests_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_inbox" ADD CONSTRAINT "sync_inbox_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_inbox" ADD CONSTRAINT "sync_inbox_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "pos_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_change_log" ADD CONSTRAINT "sync_change_log_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backup_records" ADD CONSTRAINT "backup_records_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
