# FreshMart Commercial Grocery POS — Backend (NestJS + PostgreSQL + Prisma)

Commercial multi-tenant SaaS backend designed for high-speed offline-first grocery checkout, ACID FEFO inventory, GRN approval with negative-stock auto-clearance & retroactive COGS recalculation, Accounts Payable, blind cash shifts, and audit-proof append-only ledgers.

## Database Architecture Highlights

- **65 Normalized Tables** across 7 domains (`prisma/schema.prisma`) covering Modules A–O and all 90 requirements.
- **Zero Floating-Point Math**: Every money column is `BIGINT` minor units (`cents`); weights/quantities are `NUMERIC(14, 3)`; tax/discount percentages are `NUMERIC(5, 2)`.
- **Defense-in-Depth Multi-Tenant Isolation**: `ENABLE` + `FORCE ROW LEVEL SECURITY` on all 65 tables using transaction-local `app.current_tenant_id` (`PrismaService.runInTenantContext()`).
- **6 Append-Only Immutable Ledgers**: `stock_ledger`, `cogs_adjustments`, `supplier_ledger`, `customer_credit_ledger`, `loyalty_ledger`, `audit_logs` protected by PostgreSQL triggers + `pos_app` privilege revocations.
- **Database-Enforced Commercial Invariants**: Partial unique indexes for 1 open cash shift per counter, 1 open attendance clock-in per staff member, 1 negative-stock bucket per product/branch, active supplier invoice deduplication, O(1) partial index for retroactive COGS (`WHERE cogs_status = 'provisional'`), and `pg_trgm` multilingual search (EN / Sinhala / Tamil).

---

## Quick Start: Connect PostgreSQL & Run Migrations

### Option A — Cloud PostgreSQL (Fastest: Neon / Supabase / Railway)
1. Create a PostgreSQL 16 database on [Neon](https://neon.tech) or [Supabase](https://supabase.com).
2. Copy `.env.example` to `.env`:
   ```powershell
   copy .env.example .env
   ```
3. Set `DATABASE_URL` (pooled/runtime connection) and `DIRECT_URL` (direct connection for migrations) in `.env`.
   - *Production commercial recommendation:* Create the restricted `pos_app` role (`NOSUPERUSER NOBYPASSRLS`, see `docker/postgres-init.sql`) and point `DATABASE_URL` to `pos_app`, while keeping `DIRECT_URL` on the migrator role so RLS is enforced on every API query.
4. Deploy migrations, seed the demo tenant, and start the API:
   ```powershell
   npm run prisma:migrate:deploy
   npm run db:seed
   npm run start:dev
   ```

### Option B — Local Docker PostgreSQL 16 + Redis
```powershell
docker compose up -d
copy .env.example .env
npm run prisma:migrate:deploy
npm run db:seed
npm run start:dev
```

---

## Verify Setup

- **Swagger Interactive API Docs:** `http://localhost:4000/api/docs`
- **Health & RLS Role Check:** `GET http://localhost:4000/api/v1/health/db`
- **Demo Tenant Credentials (from `npm run db:seed`):**
  - Tenant Slug: `freshmart-demo`
  - Owner Login: `owner` / `FreshMart@2026` (PIN: `1111`)
  - Manager PIN: `2222` · Senior Cashier: `3333` · Cashier: `4444` · Inventory Clerk: `5555` · Accountant: `6666`

## Useful Commands

```powershell
npm run prisma:validate        # Validate schema.prisma
npm run prisma:generate        # Regenerate Prisma Client
npm run prisma:migrate:deploy  # Apply production SQL migrations (init + RLS hardening)
npm run db:seed                # Seed FreshMart demo tenant (idempotent)
npm run typecheck              # TypeScript strict type check
npm run build                  # Compile NestJS production bundle
npm test                       # Run Vitest financial math & RLS schema audit suite
```
