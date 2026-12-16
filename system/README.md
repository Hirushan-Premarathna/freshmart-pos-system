# FreshMart Modern Grocery Checkout POS System (v2.0)

A blazing-fast, offline-first, multi-branch Grocery Checkout Point of Sale (POS) & Store Management platform implementing all **Modules A–O** and **90 core requirements** from `Grocery_POS_Master_Specification.md`.

## Key Highlights

- **High-Speed 60/40 POS Checkout (`Module C`)**: Always-focused barcode scanning, `Qty*Scan` multipliers (`6*4791000010015`), direct/virtual weighing scale + Auto-Tare + EAN-13 weight-embedded produce barcode parsing, Multi-MRP batch picker, 18+ age verification, refundable glass bottle deposits, automated promotions engine (BOGO, Bulk Tier, Combo Bundles, Mix & Match, Near-Expiry Auto-Markdown, Coupon codes like `FRESH10`), Hold/Resume multi-carts, Price Check (`F7`), full keyboard shortcuts (`F1–F12`, `Ctrl+Z`), and Web Audio chimes.
- **Omni-Payments & Receipts (`C-08`–`C-13`)**: Cash (1-tap smart LKR quick-note buttons), Card/NFC, Dynamic LankaQR, Koko BNPL, Mintpay, Bank Transfer, Store Credit (Khata), Loyalty Points, Store Credit E-Vouchers, Multi-Tender, Split Bill (Equal / By Items), 80mm/58mm Thermal Print + WhatsApp / QR Digital Receipts.
- **Standalone Second Screens**:
  - Live Customer-Facing Display (CFD): `/cfd` (real-time `<10ms` BroadcastChannel sync)
  - Self-Checkout (SCO) Kiosk Mode: `/kiosk` (3-step Scan → Bag Weight Check → QR/Tap Pay)
- **Complete Back-Office & Financial Accuracy (`Modules A, B, D–O`)**:
  - Multi-Branch, Multi-Counter, Business Templates, Modular Toggles, 5-Min Setup Wizard, Light/Dark Mode, `EN | සිං | தமி` Localization.
  - Multi-Barcode Catalog, Bulk Excel/CSV Import & Export, Thermal Barcode & Shelf-Edge Label Studio.
  - Returns, Condition Routing (Restock vs. Waste), Store Credit E-Vouchers & 1-Step Exchanges.
  - Customers, VIP Loyalty Tiers, Store Credit Receivables & Suppliers.
  - FEFO Inventory Valuation (FIFO / Weighted Avg), Traffic-Light Expiry Dashboard, Controlled Adjustments, Shrinkage/Waste, Branch Transfers & Append-Only Stock Ledger.
  - Purchase Orders, Smart Reorder Assistant, Two-Step GRN Approval, Variance & Cost-Hike Highlights, Supplier Debit Notes, Multi-GRN & Partial Supplier Payments, PDC Cheque Tracking & Aging (`0–30 / 31–60 / 61–90 / 90+`).
  - **Negative Stock Auto-Clearance & Retroactive COGS Recalculation (`Module I`)**: Automatically clears deficits on GRN approval (`-5 + 20 = +15`) and recalculates provisional COGS for earlier negative-stock sales into P&L.
  - Blind Denomination Cash Shifts, Safe Drops, Operating Expenses, Live P&L, Cash Flow, VAT Tax Summary, X/Z-Reports, Peak Traffic Heatmap, PDF/Excel/CSV Exports.
  - RBAC, 3-Second PIN Switch, Remote Manager Approvals, Real-Time Fraud Alerts, Immutable Security Audit Log, Offline-First ACID IndexedDB + Sync Queue, AES-256 Encrypted Backup/Restore & Built-In Hardware Test Center.

## Demo Staff Quick PINs

| Role | Staff Name | PIN |
| :--- | :--- | :---: |
| Owner | Hirushan (Owner) | `1111` |
| Store Manager | Kasun Perera | `2222` |
| Senior Cashier | Nimal Silva | `3333` |
| Cashier | Dilani Fernando | `4444` |
| Inventory Clerk | Ruwan Bandara | `5555` |
| Accountant | Amaya Jayawardena | `6666` |

## Local Development & Testing

```bash
npm install
npm test        # Run Vitest unit suite
npm run dev     # Start local dev server
npm run build   # Type-check & production bundle
```

## Hosting on Vercel

Configured with `vercel.json` SPA rewrites (for `/`, `/cfd`, `/kiosk`) and PWA Service Worker (`public/sw.js`). Deploy with `vercel --prod` or import directly from GitHub in Vercel Dashboard.
