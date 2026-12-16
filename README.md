# FreshMart Modern Grocery POS System

Full-stack commercial grocery Point of Sale (POS) platform with an offline-first React + Vite + Dexie frontend (`system/`), installable Owner Mobile Monitor PWA (`/owner`) with live Supabase cloud sync, and a multi-tenant NestJS + PostgreSQL (RLS) + Prisma backend (`backend/`).

## Repository Structure

- **`system/`** — Offline-first Grocery POS Web App (React 19, TypeScript, Tailwind CSS v4, Dexie IndexedDB, PWA)
  - High-speed POS checkout with 10-digit PLU+weight scale barcodes (`PPPPPWWWWW`), EAN-13 scale labels, Multi-MRP batch selection, automated promotions, omni-payments, and 80mm/58mm thermal + WhatsApp receipts
  - Owner/Manager pre-add quick Price & Quantity popup editor
  - Standalone second screens: Customer-Facing Display (`/cfd`) & Self-Checkout Kiosk (`/kiosk`)
  - **Owner Mobile Monitor PWA (`/owner`)** with live Supabase Cloud Sync (`system/supabase/owner_monitor_schema.sql`), full billed receipt inspector, P&L & analytics reports, cash shifts, inventory/expiry alerts, and 2-way remote approvals
  - Customers & Loyalty (with credit receivables & safe removal), Suppliers, Purchasing/GRN, Inventory & Expiry, Cash Shifts, Reports, Staff & Security
- **`backend/`** — Commercial Multi-Tenant SaaS API (NestJS 11, PostgreSQL 16, Prisma, Row-Level Security across 65 tables, append-only immutable ledgers, BigInt minor-unit arithmetic)
- **`branding/`** — Brand logo concepts
- **Specifications** — `Grocery_POS_Master_Specification.md` / `.pdf` / `.docx`

## Quick Start

### 1. Run POS Frontend & Owner Mobile Monitor (`system/`)
```powershell
cd system
npm install
npm run dev
```
- Main POS: `http://localhost:5173`
- Owner Mobile Monitor PWA: `http://localhost:5173/owner`
- Customer Display: `http://localhost:5173/cfd`
- Self-Checkout Kiosk: `http://localhost:5173/kiosk`

**Demo Staff PINs:** Owner `1111` · Manager `2222` · Senior Cashier `3333` · Cashier `4444` · Inventory Clerk `5555` · Accountant `6666`

### 2. Run Backend API (`backend/`)
See [`backend/README.md`](backend/README.md) for Cloud PostgreSQL (Neon/Supabase) or Docker Compose setup:
```powershell
cd backend
npm install
copy .env.example .env
npm run prisma:migrate:deploy
npm run db:seed
npm run start:dev
```
