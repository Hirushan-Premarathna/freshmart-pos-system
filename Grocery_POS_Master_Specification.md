# Modern Grocery Checkout POS System
## Master Product Requirements & Functional Specification Document (v2.0)

| Document Field | Details |
| :--- | :--- |
| **Project Name** | Modern Grocery Checkout Point of Sale (POS) System |
| **Document Version** | 2.0 (Expanded & Modernized from Initial `POS.pdf` v1.0) |
| **Target Domain** | Grocery Shops, Mini-Marts, Fresh Produce Markets & Supermarkets (with Modular Expansion) |
| **Audience** | Store Owners, Project Managers, UI/UX Designers, Software Developers, QA Engineers |
| **Primary Goal** | Deliver a blazing-fast, ultra-user-friendly, offline-reliable, modern grocery checkout & store management platform |

---

## Table of Contents

1. [Executive Overview & Product Vision](#1-executive-overview--product-vision)
2. [Who Uses the System (User Personas)](#2-who-uses-the-system-user-personas)
3. [User-Friendly UX/UI Design Standards (High Priority)](#3-user-friendly-uxui-design-standards-high-priority)
4. [Visual Screen Blueprints (Cashier Screen & Customer Display)](#4-visual-screen-blueprints-cashier-screen--customer-display)
5. [End-to-End Core Grocery Workflows](#5-end-to-end-core-grocery-workflows)
6. [Detailed Functional Specification (Modules A–O)](#6-detailed-functional-specification-modules-ao)
   - [Module A: Business Setup, Branching & Modular Configuration](#module-a-business-setup-branching--modular-configuration)
   - [Module B: Grocery Product Catalog, Units, Variations & Pricing](#module-b-grocery-product-catalog-units-variations--pricing)
   - [Module C: High-Speed Checkout (POS Billing Screen)](#module-c-high-speed-checkout-pos-billing-screen)
   - [Module D: Returns, Refunds & Exchanges](#module-d-returns-refunds--exchanges)
   - [Module E: Customers, Loyalty & Supplier Directory](#module-e-customers-loyalty--supplier-directory)
   - [Module F: Purchasing, Smart Inventory & Freshness Control](#module-f-purchasing-smart-inventory--freshness-control)
   - [Module G: Goods Received Note (GRN) Process](#module-g-goods-received-note-grn-process)
   - [Module H: Supplier Payments & Accounts Payable](#module-h-supplier-payments--accounts-payable)
   - [Module I: Selling Without Stock (Negative Stock) & Retroactive COGS](#module-i-selling-without-stock-negative-stock--retroactive-cogs)
   - [Module J: Cash Register, Shifts & Financial Accounting](#module-j-cash-register-shifts--financial-accounting)
   - [Module K: Employees, Access Control & Loss Prevention](#module-k-employees-access-control--loss-prevention)
   - [Module L: Analytics, Reports & Executive Dashboard](#module-l-analytics-reports--executive-dashboard)
   - [Module M: Automation, Offline Resilience, Security & Cross-Device Support](#module-m-automation-offline-resilience-security--cross-device-support)
   - [Module N: Grocery Hardware & Peripheral Integration](#module-n-grocery-hardware--peripheral-integration)
   - [Module O: Modern Omnichannel & Future-Ready Grocery Extensions](#module-o-modern-omnichannel--future-ready-grocery-extensions)
7. [Non-Functional Requirements & Technical Architecture Guidance](#7-non-functional-requirements--technical-architecture-guidance)
8. [Phased Implementation Roadmap](#8-phased-implementation-roadmap)
9. [Complete Requirement Traceability Matrix (Original POS.pdf #1–#90)](#9-complete-requirement-traceability-matrix-original-pospdf-190)

---

## 1. Executive Overview & Product Vision

### 1.1 Why We Upgraded the Initial Document
The initial specification (`POS.pdf`) laid out a strong functional foundation of 90 core requirements covering setup, billing, inventory, GRN, supplier payments, finance, and negative-stock accounting. However, real-world **grocery stores** operate under unique daily pressures that generic retail POS systems struggle with:

- **High basket sizes & peak-hour queues:** A single shopper may buy 25–40 items, and evening rush hours leave zero tolerance for slow screens or confusing buttons.
- **Loose & weighed produce:** Vegetables, fruits, rice, spices, bakery items, and meat have no factory barcode and require instant weighing scale integration or visual one-tap buttons.
- **Perishability & multiple prices (MRPs):** Groceries expire quickly, and two batches of the same biscuit or milk brand on the shelf often have different printed prices (MRPs).
- **Internet or power drops:** A grocery counter **must never stop billing** if the Wi-Fi drops.
- **Staff turnover & training speed:** New cashiers must be able to learn and operate the checkout counter confidently within minutes, not days.

This **Master Specification (v2.0)** preserves **100% of the original requirements (`Orig #1` to `Orig #90`)**, explains every single function in plain, practical language with grocery examples, elevates **user-friendly UX/UI design** to a first-class engineering requirement, and incorporates **modern 2025–2026 checkout features** used by leading grocery retailers.

### 1.2 The Five Product Pillars

| Pillar | What It Means in Practice |
| :--- | :--- |
| **1. Blazing Speed** | Scan-to-cart in under 100 ms; 2-tap cash checkout; keyboard shortcuts + touch hybrid; instant Hold & Resume for paused baskets. |
| **2. Extreme User-Friendliness** | Clean, clutter-free checkout screen; picture-based buttons for loose produce; huge readable totals & change due; zero-jargon messages; 5-minute cashier training. |
| **3. Grocery-First Intelligence** | Live weighing scales, weight-embedded barcodes, bulk-to-loose unit conversion (50 kg sack -> 500 g retail), Multi-MRP batch picker, FEFO expiry alerts, auto promotions. |
| **4. 100% Financial & Stock Accuracy** | Approval-controlled GRNs, supplier aging, blind shift cash counts, negative-stock auto-clearance, and automatic retroactive COGS recalculation. |
| **5. Always-On Reliability** | True Offline-First checkout (keeps scanning, weighing, and printing with zero internet), automatic cloud sync, automated backups, and fraud alerts. |

### 1.3 Tag Legend Used Throughout This Document
To make development planning effortless, every feature is tagged clearly:
- **`[Core]`** — Preserved directly from the initial `POS.pdf` specification (with exact `Orig #` reference).
- **`[Modern]`** — Modern grocery checkout & retail capability widely used in leading POS systems today.
- **`[UX]`** — Dedicated user-friendliness, speed, or usability enhancement.
- **Phases:** `MVP (Phase 1)` = Launch essential | `Growth (Phase 2)` = High-value expansion | `Scale (Phase 3)` = Supermarket & omnichannel innovation.

---

## 2. Who Uses the System (User Personas)

Designing a truly user-friendly POS starts with understanding **who** looks at each screen and **what** they need to get done quickly:

| Persona | Primary Screens Used | Biggest Daily Pain Points | What Makes the POS User-Friendly for Them |
| :--- | :--- | :--- | :--- |
| **Cashier** | Checkout POS, Hold Carts, Shift Open/Close, Basic Returns | Long queues, hard-to-find loose vegetables, accidental double scans, calculating change under pressure, waiting for managers | Picture tiles for loose items, always-active barcode scan, big "Change Due" display, 1-tap Hold cart, instant beep feedback, zero menu clutter |
| **Store Manager / Supervisor** | Floor Approvals, GRN Review, Stock Adjustments, Daily Z-Report, Staff Shifts | Walking back and forth to approve voids/discounts, expired items on shelves, stock discrepancies | Quick PIN/NFC badge override (or mobile approval), Traffic-Light expiry alerts, 1-click daily closing summary, negative-stock watch list |
| **Inventory / GRN Clerk** | Purchase Orders, GRN Entry, Barcode/Label Printing, Transfers | Typing dozens of batch numbers & expiry dates, matching supplier invoices to POs, printing shelf tags | Barcode-scanned GRN entry, side-by-side Ordered vs. Received view, 1-click shelf & barcode label printing right from GRN |
| **Store Owner / Admin** | Executive Dashboard, P&L, Supplier Payables, Fraud Alerts, Settings | Not knowing real daily profit, cashier theft/void abuse, missed supplier payments, complex accounting screens | Plain-English mobile dashboard, auto evening WhatsApp/Email summary, real-time unusual-activity alerts, supplier due reminders |
| **Shopper (Customer)** | Customer-Facing Display (CFD), Digital/Printed Receipt, Loyalty, Self-Checkout | Waiting in line, unsure if promo discount applied, cluttered paper receipts | Live item-by-item screen with savings shown, fast QR/Tap/Koko/Mintpay checkout, instant WhatsApp or QR digital receipt |

---

## 3. User-Friendly UX/UI Design Standards (High Priority)

> **Golden UX Rule:** A new cashier with basic smartphone familiarity must be able to complete a full grocery sale (scanning barcoded goods, weighing vegetables, applying loyalty, and giving change) after **5 minutes of guided onboarding** — without reading a manual.

### 3.1 Minimal Cognitive Load & Visual Ergonomics `[UX]`
1. **Strict Role-Based Decluttering:**
   - When a **Cashier** logs in, they land directly on the **Checkout Screen**. Accounting, Supplier Payables, GRN, and System Settings are completely hidden so the screen stays calm and focused.
2. **Large, Finger-Friendly Touch Targets:**
   - Every interactive button on the checkout screen must be at least **48 × 48 px** (ideally 56–64 px for primary controls and quick-keys) with generous spacing to prevent mis-taps during fast rush-hour billing.
3. **High-Contrast Typography & Aligned Numbers:**
   - Use clean sans-serif fonts with **tabular numerals** (`tabular-nums`) so currency amounts (`1,250.00`, `450.00`) align vertically down to the decimal point.
   - The **Grand Total** and **Change Due** must be displayed in extra-large bold text (minimum 28–36 pt) readable from arm's length.
4. **Meaningful Color Semantics (Consistent Everywhere):**
   - **Emerald Green:** Primary Pay / Confirm / Online / Fresh Stock.
   - **Ocean Blue:** Hold Cart / Customer / Info / Quick Actions.
   - **Amber / Orange:** Warnings (Near-Expiry, Negative Stock Warning, Offline Mode Active, Manager Approval Needed).
   - **Crimson Red:** Void / Delete / Expired Block / Cash Shortage / Critical Error.
   - Never rely on color alone — always pair colors with clear icons and short text labels (accessibility-friendly).
5. **Light Mode & Eye-Care Dark Mode `[Core Orig #64]` `[UX]`:**
   - One-tap toggle in the header bar. High-contrast **Light Mode** excels under bright supermarket overhead lights; **Dark Mode** reduces eye fatigue during late-night shifts or back-office inventory work.
6. **Instant Multi-Language Support `[Modern]` `[UX]`:**
   - Switch interface and receipt language effortlessly (e.g., **English, Sinhala, Tamil**, or any configured local language).
   - Store product names in primary + secondary local script (e.g., `Red Onion / රතු ලූණු / சின்ன வெங்காயம்`) so cashiers can search in whichever language is fastest for them and receipts remain clear for shoppers.

### 3.2 High-Speed Interaction Patterns (Touch + Keyboard Hybrid) `[UX]`
A great grocery POS works equally fast whether the cashier uses a **touchscreen**, a **physical keyboard + barcode scanner**, or both:

1. **Always-Focused Barcode Scanner:**
   - The system listens for scanner input globally on the checkout screen. Even if the cashier tapped a category tab or adjusted a quantity, scanning the next item immediately adds it to the cart — **zero clicking into a search box required**.
2. **Instant Quantity Multiplier (`Qty * Scan`):**
   - If a customer buys 6 identical packets of noodles, the cashier types `6*` (or taps `×6`) and scans **once** — adding quantity `6` instantaneously instead of scanning 6 times.
3. **Smart Quick-Cash Denominations:**
   - On the payment screen, instead of typing numbers manually, the system automatically suggests the 4 most likely cash notes based on the bill total.
   - *Example:* If the bill is **Rs. 1,340.00**, the POS displays one-tap buttons: **`Exact (1,340)`** | **`1,500`** | **`2,000`** | **`5,000`**. One tap completes the bill, opens the cash drawer, prints the receipt, and flashes **`CHANGE DUE: Rs. 660.00`** in huge bold text.
4. **Essential Cashier Keyboard Shortcuts (Displayed subtly on button corners):**

| Key | Action | Key | Action |
| :--- | :--- | :--- | :--- |
| **`F1`** | Focus Smart Search | **`F8`** | Apply Bill / Item Discount |
| **`F2`** | Change Selected Item Qty | **`F9`** | Instant Exact Cash & Print |
| **`F3`** | Attach / Add Customer | **`F10`** | Open Payment Modal (All Methods) |
| **`F4`** | Hold (Park) Current Cart | **`F12`** | Quick Weigh from Scale |
| **`F5`** | Resume Held Cart | **`+` / `-`** | Increase / Decrease Selected Item Qty |
| **`F6`** | Void / Remove Item | **`Ctrl+Z`** | Undo Last Scan / Edit |
| **`F7`** | Price Check Mode (No Sale) | **`Esc`** | Close Popup / Cancel Action |

### 3.3 Sensory Feedback (Audio + Visual Cues) `[UX]`
Because cashiers watch the conveyor belt and physical items while scanning, the POS must communicate **without forcing them to look at the screen after every beep**:
- **Valid Scan:** Crisp single high chime + brief green highlight flash on the scanned row (auto-scrolls to keep the newest item visible at the top or highlighted bottom).
- **Duplicate / Quantity Increment:** Subtle double-tick chime so the cashier knows quantity increased (`×2`, `×3`).
- **Auto-Promo Triggered:** Pleasant upbeat chime + green badge on cart line (e.g., `🎉 Buy 2 Get 1 Applied — Saved Rs. 250`).
- **Error / Warning (Unknown Barcode, Expired Batch, Negative Stock):** Distinct low buzz + non-blocking clear banner with immediate 1-tap action (`"Barcode 479123... not found — [Search Product] or [Quick-Add Item]"`).

### 3.4 Zero-Friction Error Prevention & Recovery `[UX]`
- **Instant Undo (`Ctrl+Z` / Undo Toast):** Accidentally deleted an item or scanned twice? A 5-second undo toast lets the cashier fix it in 1 tap.
- **Named Multi-Cart Hold & Resume (`Orig #16` enhanced):** If a shopper forgets their wallet or runs back for bread, 1 tap parks their cart with an auto-timestamp and optional quick label (e.g., *"Blue Shirt - 8 items"*). A visible badge (`Held: 2`) stays in the top bar for instant 1-tap recall.
- **Human-Readable Messages:** Never show raw technical errors (like `HTTP 500` or `NullReferenceException`). Always show plain guidance: *"Printer out of paper — Sale saved safely (#INV-2045). Reload paper and tap [Reprint]."*
- **5-Minute Guided Store Setup Wizard:** First-time store setup walks the owner step-by-step: *(1) Store Name & Logo -> (2) Currency & Tax -> (3) Connect & Test Printer / Scanner / Scale -> (4) Add or Import Products via Excel -> (5) Create Cashier PINs -> Ready to Sell!*
- **Built-In Hardware Test Center:** One-click buttons for **`Test Print Receipt`**, **`Kick Cash Drawer`**, **`Read Test Weight from Scale`**, and **`Test Customer Display`** so staff never struggle with technical driver settings.

### 3.5 Measurable Usability & Speed Benchmarks

| User Action | Target Experience Benchmark |
| :--- | :--- |
| Barcode scan to item appearing in cart | **< 100 milliseconds** |
| Smart product search results appearing | **< 150 milliseconds** (fuzzy + typo-tolerant) |
| Standard 5-item cash checkout (scan to receipt) | **< 15 seconds** total |
| Taps required to pay with Exact Cash or Card | **1 to 2 taps maximum** |
| Hold a cart and start serving next customer | **1 tap (< 1 second)** |
| Switch cashier at register (PIN / NFC badge) | **< 3 seconds** (without closing POS app) |
| New cashier onboarding to independent billing | **< 5 minutes** |

---

## 4. Visual Screen Blueprints (Cashier Screen & Customer Display)

### 4.1 Cashier Checkout Screen Layout (Desktop / Touchscreen Terminal)
A clean **60 / 40 Split Layout** keeps product discovery on the left and the active shopping cart + big payment button on the right:

```text
+---------------------------------------------------------------------------------------------------+
| [LOGO] FreshMart - Main Branch | [● ONLINE / Synced] | [Held Carts: 2] | [Scale: 0.000 kg]        |
|                                | Cashier: Nimal [Switch] | [Price Check] | [☀/🌙] | [EN|සිං|தமி]  |
+-----------------------------------------------------------------+---------------------------------+
| [🔍 Scan Barcode or Search Product / PLU...          ] [× Qty]  | 👤 Customer: Walk-in  [+ Add/F3]|
+-----------------------------------------------------------------+   Loyalty: 420 pts (Rs. 420)    |
| [★ Favorites] [🥬 Veg] [🍎 Fruit] [🥖 Bakery] [🌾 Loose] [🛍 Bags]|---------------------------------|
|                                                                 | #  Item              Qty   Amt  |
|  +-----------+  +-----------+  +-----------+  +-----------+     |---------------------------------|
|  | [Photo]   |  | [Photo]   |  | [Photo]   |  | [Photo]   |     | 1  Anchor Milk 400g   2  2,100  |
|  | Carrots   |  | Red Onion |  | White Egg |  | Roast     |     |    [Batch: MRP 1,050]  [-] [+]  |
|  | 380 / kg  |  | 420 / kg  |  | 45 / pcs  |  | Bread 150 |     | 2  Carrots (Weighed) 0.750  285 |
|  | [⚖ Scale] |  | [⚖ Scale] |  |           |  |           |     |    ⚖ 0.750 kg @ 380/kg [-] [+]  |
|  +-----------+  +-----------+  +-----------+  +-----------+     | 3  Munchee Biscuit    3    440  |
|                                                                 |    🎉 Promo: Buy 2 Get 1 (-220) |
|  +-----------+  +-----------+  +-----------+  +-----------+     | 4  Eco Carry Bag      1     20  |
|  | [Photo]   |  | [Photo]   |  | [Photo]   |  | [Photo]   |     |                                 |
|  | Samba Rice|  | Tomatoes  |  | Banana    |  | Coconuts  |     |                                 |
|  | 230 / kg  |  | 320 / kg  |  | 290 / kg  |  | 110 / pcs |     |---------------------------------|
|  | [⚖ Scale] |  | [⚖ Scale] |  | [⚖ Scale] |  |           |     | Items: 7   Subtotal:   3,065.00 |
|  +-----------+  +-----------+  +-----------+  +-----------+     | Discounts & Promos:     -220.00 |
|                                                                 | Tax (Incl. VAT):         245.00 |
|  +---------------------------------------------------------+    | =============================== |
|  | QUICK TOOLS: [F4 Hold] [F8 Discount] [Return] [Drawer]  |    | TOTAL DUE:     Rs. 2,845.00     |
|  +---------------------------------------------------------+    |---------------------------------|
|                                                                 | [Exact Cash F9] [  PAY NOW F10 ]|
+-----------------------------------------------------------------+---------------------------------+
```

### 4.2 Customer-Facing Display (CFD — Second Monitor / Tablet)
Facing the shopper at checkout to build trust, reduce disputes, and speed up digital payments:

```text
+---------------------------------------------------+-----------------------------------+
|  Welcome to FreshMart!                            |       SCAN TO PAY (LankaQR)       |
|---------------------------------------------------|                                   |
|  Anchor Milk 400g (x2)              Rs. 2,100.00  |           +-----------+           |
|  Carrots (0.750 kg @ 380)             Rs. 285.00  |           | ▀▄▀ █▄▀ ▀ |           |
|  Munchee Biscuit (x3)                 Rs. 440.00  |           | ▄▀▄ ▀▄█ ▄ |           |
|    ✓ Buy 2 Get 1 Free!             (- Rs. 220.00) |           | ▀ █ ▀▄▀ ▀ |           |
|  Eco Carry Bag (x1)                    Rs. 20.00  |           +-----------+           |
|---------------------------------------------------|       Amount: Rs. 2,845.00        |
|  🎉 You Saved Today:                  Rs. 220.00  |                                   |
|  ⭐ Loyalty Points Earned:               +28 pts  |   Or Tap Card / Koko / Mintpay    |
|===================================================|-----------------------------------|
|  TOTAL TO PAY:                     Rs. 2,845.00   |  [Banner: Fresh Mangoes 20% Off!] |
+---------------------------------------------------+-----------------------------------+
```

---

## 5. End-to-End Core Grocery Workflows

### 5.1 Workflow 1: Fast Grocery Checkout (Barcoded + Loose Weighted + Multi-Tender)
1. **Scan / Weigh:** Cashier scans factory-barcoded items continuously. For loose carrots, cashier places the bag on the counter scale, taps the **"Carrots"** picture tile (or scans the produce-scale barcode label) -> exact weight (`0.750 kg`) and price (`Rs. 285`) appear instantly.
2. **Multi-MRP Check (if applicable):** If a scanned item has two active price batches in stock (e.g., Old stock Rs. 450, New stock Rs. 490), a big 2-button popup lets the cashier tap the price printed on the packet in 1 second.
3. **Auto-Promotions & Loyalty:** Cashier asks for the shopper's phone number (or scans their loyalty QR). Active promotions (e.g., Buy 2 Get 1 Free) apply automatically with zero manual math.
4. **Payment (Single or Split):** Cashier presses `F10` (Pay). Customer pays Rs. 1,000 in Cash and Rs. 1,845 via **Koko / LankaQR / Tap Card**. The system dynamically updates the remaining balance (`Rs. 1,845 -> Rs. 0.00`).
5. **Finish & Receipt:** Cash drawer pops open automatically (for cash portion), thermal receipt prints (or sends directly to the shopper's WhatsApp / shows a QR code on the Customer Display), stock decrements immediately, and the screen resets cleanly for the next shopper in under 1 second.

### 5.2 Workflow 2: Purchase Order -> GRN Approval -> Stock & Supplier Payable
1. **Draft Purchase Order (Optional):** Smart Low-Stock Alert notifies the manager that Rice & Sugar are running low -> Manager clicks **"Create PO"** and emails/WhatsApps the PDF PO to the supplier.
2. **Receive Delivery (GRN):** When the truck arrives, the Inventory Clerk creates a **GRN** against the PO (or directly without a PO for walk-in fresh produce deliveries). They enter received quantities, unit cost prices, new selling prices/MRPs, batch numbers, expiry dates, and the supplier's invoice number.
3. **Variance Review & Approval:** System highlights differences (e.g., *"Ordered 50 cases, Received 48 cases — Short by 2"*). Manager reviews and clicks **Approve GRN**.
4. **Automatic Ripple Effects (All at Once):**
   - Stock increases automatically (clearing any negative stock first — see Workflow 3).
   - Supplier Payable balance increases automatically by the GRN invoice total.
   - Shelf-edge price tags and barcode labels can be printed in 1 click for newly received batches.

### 5.3 Workflow 3: Selling Without Stock -> GRN Clearance -> Retroactive COGS Recalculation
*Real-world grocery scenario:* A delivery truck dropped off 20 bags of Samba Rice at 7:30 AM before the Inventory Clerk arrived to enter the GRN. Customers are already buying the rice at 8:00 AM!

| Step | Event | Stock Level | What the POS System Does Automatically |
| :--- | :--- | :---: | :--- |
| **1. Initial State** | Stock in system before GRN is entered | `0` | Selling-without-stock is enabled for this branch/product (`Orig #82–#83`). |
| **2. Morning Sales** | Cashier sells 5 bags @ Rs. 250 each (Total Rs. 1,250) | **`-5`** | Shows gentle amber warning to cashier (`Orig #85`), checks permission (`Orig #86`), logs provisional COGS using last known cost (e.g., Rs. 200/bag = Rs. 1,000), and adds Samba Rice to the **Negative Stock Watch List** (`Orig #87`). |
| **3. GRN Approved** | Clerk enters GRN for 20 bags at the **actual new supplier cost of Rs. 220/bag** and Manager approves | **`+15`** (`-5 + 20`) | Fills the `-5` deficit first, leaving `+15` available (`Orig #88`). Stock history logs: *"GRN #402: 20 received -> 5 cleared negative stock, 15 added to available stock"* (`Orig #89`). |
| **4. Profit Correction** | System runs Retroactive COGS Adjustment | `+15` | Recalculates the 5 earlier morning sales using the real GRN cost (`5 × Rs. 220 = Rs. 1,100` instead of estimated `Rs. 1,000`). Profit & Loss automatically adjusts by `-Rs. 100` so the owner sees **100% true profit** (`Orig #90`)! |

### 5.4 Workflow 4: Offline-First Resilience (Zero Downtime Billing)
1. **Internet Drops:** Top status pill switches smoothly from Green `● Online` to Amber `● Offline Mode (Local Safe)`. No error popups interrupt the cashier.
2. **Uninterrupted Selling:** Product catalog, prices, active promotions, barcodes, and customer list are cached locally on the terminal. Cashiers continue scanning, weighing, accepting cash/external terminal card payments, and printing receipts with offline-safe unique invoice numbers (e.g., `POS1-OFF-0014`).
3. **Internet Restores:** Background sync engine pushes queued bills in chronological order to the central server, merges stock decrements, downloads updated prices/stock from other registers, and switches status back to Green `● Online — Synced`.

---

## 6. Detailed Functional Specification (Modules A–O)

---

### Module A: Business Setup, Branching & Modular Configuration

*Establishes the store identity, branches, tax structure, languages, and plug-and-play module settings.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **A-01** | **Business Profile & Branding** | `[Core Orig #1]` | MVP | Configure business name, tagline, store logo (for receipts & customer display), primary currency & symbol (e.g., LKR / Rs.), decimal precision, contact phone/address, and tax registration ID (VAT/TIN). |
| **A-02** | **Multi-Branch Management** | `[Core Orig #2]` | MVP | Create and manage multiple store branches/outlets from one central account. Each branch can have its own address, receipt header/footer, tax override, opening hours, cash registers, and independent stock ledger. |
| **A-03** | **Users, Roles & Permissions (RBAC)** | `[Core Orig #3]` | MVP | Create unlimited user accounts with pre-built grocery roles (**Owner, Store Manager, Senior Cashier, Cashier, Inventory Clerk, Accountant**) or custom granular permissions per module and action (e.g., *"Can give max 5% discount"*, *"Cannot void items"*). |
| **A-04** | **Business Type Templates** | `[Core Orig #4]` | MVP | Select a business profile template during setup (**Grocery & Supermarket [Default]**, Mini-Mart, General Retail, Pharmacy, Restaurant/Bakery) which automatically pre-configures sensible defaults (e.g., Grocery enables weighing scales, expiry tracking, loose UOMs, and Multi-MRP). |
| **A-05** | **Modular Feature Toggles** | `[Core Orig #5]` | MVP | Turn individual modules On or Off cleanly (e.g., Loyalty Points, Quotations, Multi-Branch Transfers, Self-Checkout, Negative Stock, Online Orders) so smaller shops keep a simple interface while growing supermarkets unlock advanced modules anytime. |
| **A-06** | **Guided 5-Minute Setup Wizard** | `[Modern]` `[UX]` | MVP | Friendly step-by-step onboarding checklist that helps a new store configure profile, tax, receipt layout, hardware tests, initial products (Excel import), and staff accounts without technical support. |
| **A-07** | **Multi-Language & Receipt Localization** | `[Modern]` `[UX]` | MVP | Support instant switching between English and local languages (e.g., Sinhala, Tamil) across the POS UI, Customer Display, and printed/digital receipts, including customizable receipt greetings and return policies. |
| **A-08** | **Multi-Register / Counter Profiles** | `[Modern]` | MVP | Configure multiple checkout counters (Counter 1, Counter 2, Express Lane) per branch, each with its own hardware profile (printer, scale, cash drawer) and sequential offline-safe invoice prefix. |

---

### Module B: Grocery Product Catalog, Units, Variations & Pricing

*Handles everything sold in a grocery shop — from factory-barcoded packaged goods to loose weighed vegetables, bulk sacks, multi-price batches, and combo packs.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **B-01** | **Product & Service Management** | `[Core Orig #6]` | MVP | Add, edit, archive (soft-delete to protect sales history), and duplicate products or services (e.g., delivery fee, gift wrapping, shopping bag). Supports bulk import/export via Excel/CSV with validation error highlights. |
| **B-02** | **Categories, Sub-Categories, Brands & Units** | `[Core Orig #7]` | MVP | Organize products cleanly into Categories & Sub-categories (e.g., *Dairy -> Milk Powder*), Brands (*Anchor, Maliban, Unilever*), and Units of Measure (`pcs`, `kg`, `g`, `L`, `ml`, `pack`, `box`, `dozen`). Assign category colors/icons for fast checkout navigation. |
| **B-03** | **Barcode Management & Auto-Generation** | `[Core Orig #8]` | MVP | Support standard manufacturer barcodes (EAN-13, EAN-8, UPC-A, Code 128, QR). Auto-generate internal shop barcodes for unbarcoded or repacked loose goods (e.g., in-house packed 500 g chili powder). |
| **B-04** | **Multi-Barcode per Product** | `[Modern]` `[UX]` | MVP | Attach multiple barcodes to the same product (common in grocery when manufacturers update packaging barcodes, or when a single bottle and a 6-pack share one SKU). Scanning any linked barcode finds the item seamlessly. |
| **B-05** | **Grocery-Focused Product Variations** | `[Core Orig #9]` | MVP | Support variants tailored to grocery & retail — **Pack Weight / Volume** (`200g`, `400g`, `1kg`), **Flavor / Type** (`Chocolate`, `Vanilla`, `Spicy`), or traditional size/color/model if used in general retail — each with its own barcode, cost, selling price, and stock count. |
| **B-06** | **Flexible Pricing, Cost & Tax Rules** | `[Core Orig #10]` | MVP | Set Purchase Cost, Selling Price, Printed MRP, Wholesale/Tiered Price, Minimum Allowed Price (margin floor to prevent accidental under-pricing), and Tax Class (**Tax-Inclusive** [standard in grocery], **Tax-Exclusive**, or **Tax-Exempt** like essential staples) per product. |
| **B-07** | **Weighted & Loose Item Setup + Auto-Tare** | `[Modern]` `[UX]` | MVP | Mark items as **"Sold by Weight"** (e.g., carrots, potatoes, loose sugar, fish). Configure default **Tare Weight** (e.g., subtracting `0.015 kg` for a plastic container or tray automatically so shoppers only pay for net product weight). |
| **B-08** | **Multi-Unit Conversion (Bulk-to-Retail UOM)** | `[Modern]` | MVP | Link purchase units to selling units (e.g., Buy `1 Sack = 50 kg` or `1 Case = 24 Bottles`; sell as `1 kg`, `500 g`, `1 Bottle`, or `6-Pack`). Selling 500 g automatically deducts `0.5 kg` from the base stock! |
| **B-09** | **Multi-Batch / Multi-MRP Selling Prices** | `[Modern]` `[UX]` | MVP | Crucial for groceries where old and new stock sit together at different MRPs. When multiple active batches have different selling prices, scanning the barcode pops a clean, large-button **Select MRP / Batch** dialog so the cashier picks the exact price printed on the item. |
| **B-10** | **Visual PLU Codes & Quick-Key Grid Setup** | `[Modern]` `[UX]` | MVP | Assign short memorable **PLU codes** (e.g., `101 = Carrots`, `102 = Tomatoes`) and upload crisp product photos to organize visual **Quick-Key Tabs** on the checkout screen for non-barcoded produce and fast movers. |
| **B-11** | **Shelf-Edge Price Tags & Barcode Label Printing** | `[Modern]` `[UX]` | Growth | Design and print thermal sticky barcode labels (with item name, barcode, price, pack date, expiry date) and shelf-edge price/promo tags directly from the Product or GRN screen. |
| **B-12** | **Special Grocery Flags (Age-Check, Deposit, EBT/Voucher)** | `[Modern]` | Growth | Flag regulated items (e.g., tobacco) to trigger an automatic **"Verify Customer Age (18+/21+)"** prompt at checkout, and flag returnable glass bottles (e.g., soda bottle deposit) to automatically add/refund refundable deposit charges. |

---

### Module C: High-Speed Checkout (POS Billing Screen)

*The heart of the grocery shop — engineered for maximum throughput, zero errors, and effortless operation during peak rush hours.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **C-01** | **Always-Focused Barcode Scan & Instant Smart Search** | `[Core Orig #11]` `[UX]` | MVP | Continuously scans 1D/2D barcodes without clicking any field. Instant fuzzy text search finds items by partial name, local language name, PLU code, brand, or SKU in `< 150 ms` (e.g., typing `"anc 400"` immediately shows *Anchor Full Cream Milk 400g*). |
| **C-02** | **Direct Weighing Scale & Weight-Barcode Decoding** | `[Modern]` `[UX]` | MVP | **Two seamless ways to weigh:** (1) Place loose item on the counter scale -> live weight streams directly into the cart; (2) Scan **weight-embedded EAN-13 / GS1 barcode labels** printed by produce/deli/meat scales -> POS automatically parses product + exact weight/price. |
| **C-03** | **Smart Cart Management & `Qty * Scan` Multiplier** | `[Core Orig #12]` `[UX]` | MVP | Add, increment/decrement (`+`/`-`), edit quantity via numpad, apply `N*<scan>` multiplier, add item notes, or remove items cleanly. Auto-merges duplicate scanned items (configurable) and flashes visual/audio confirmation on every action. |
| **C-04** | **Discounts & Automated Grocery Promotions Engine** | `[Core Orig #13]` `[Modern]` | MVP (Manual) / Growth (Auto) | Support both controlled manual item/bill discounts (% or fixed amount with role caps) AND **automatic promo rules** that trigger silently at checkout: **Buy X Get Y (BOGO)**, **Mix & Match**, **Combo Bundles**, **Bulk Tier Pricing** (6+ pcs cheaper), **Happy Hour Bakery Markdowns**, **Near-Expiry Auto-Discounts**, and **Promo Coupons**. |
| **C-05** | **Automatic Tax Calculation** | `[Core Orig #14]` | MVP | Automatically computes item-level and bill-level taxes (tax-inclusive or tax-exclusive, mixed taxable & tax-exempt groceries in the same basket) and displays a transparent tax breakdown on screen and receipt. |
| **C-06** | **Quick Customer Attachment & Phone Lookup** | `[Core Orig #15]` `[UX]` | MVP | Attach a customer to a bill in 2 seconds by typing their mobile number, scanning their loyalty card/QR, or quick-adding a new shopper inline without leaving the checkout screen. Displays customer's loyalty points and credit balance immediately. |
| **C-07** | **Multi-Cart Hold (Park) & Instant Resume** | `[Core Orig #16]` `[UX]` | MVP | Park multiple incomplete baskets simultaneously (e.g., shopper went back to grab eggs) with 1 tap (`F4`), optional reference note, and timestamp. Resume any parked cart in 1 tap (`F5`) from the top badge without losing scanned items or promotions. |
| **C-08** | **Omni-Payment Support (Local & Global Modern Methods)** | `[Core Orig #17]` `[Modern]` | MVP | Accept **Cash**, **Credit/Debit & NFC Tap Cards** (Visa/Mastercard/Apple Pay/Google Pay), **Bank Transfer**, **Dynamic QR Payments** (LankaQR, Genie, FriMi, bank wallet apps), **BNPL Digital Payments** (**Koko**, **Mintpay**), **Store Credit / Customer Account**, **Loyalty Points**, and **Gift Vouchers**. |
| **C-09** | **Multi-Tender Payments (Multiple Methods per Sale)** | `[Core Orig #18]` | MVP | Effortlessly combine different payment types on a single grocery bill (e.g., Rs. 500 Loyalty Points + Rs. 1,000 Cash + Rs. 2,345 Koko or Card). The UI clearly displays **"Remaining Balance"** after each partial tender until it hits `0.00`. |
| **C-10** | **Split Payments (By Amount or By Person/Items)** | `[Core Orig #19]` `[UX]` | MVP | Split a single checkout cleanly across multiple payers (e.g., roommates splitting groceries equally by 2/3, by custom amount, or by selecting specific items) and print individual payment confirmations if needed. |
| **C-11** | **Smart Quick-Cash Buttons & Large Change Display** | `[Modern]` `[UX]` | MVP | Auto-generates smart cash note buttons above the bill total (`Exact`, `500`, `1,000`, `2,000`, `5,000`). Shows **Change Due** in extra-large bold font on both cashier and customer screens until the next scan starts. |
| **C-12** | **Thermal Print & Paperless Digital Receipts** | `[Core Orig #20]` `[Modern]` `[UX]` | MVP (Print) / Growth (Digital) | Instant 80mm/58mm thermal receipt printing (showing itemized prices, total savings, tax summary, loyalty points, return barcode). Plus eco-friendly **Digital Receipts** via **WhatsApp**, **SMS**, **Email**, or an **On-Screen QR Code** on the Customer Display. Supports Gift Receipts (no prices) and Reprint Last Bill. |
| **C-13** | **Automatic Sequential Invoice Numbering** | `[Core Orig #21]` | MVP | Automatically generates gap-free, unique invoice numbers per branch/counter (e.g., `BR1-C1-2026-000451`) including collision-proof offline invoice numbering that reconciles smoothly on sync. |
| **C-14** | **Quotations & One-Click Conversion to Invoice** | `[Core Orig #22]` | Growth | Create formal price quotations (useful for corporate pantry orders, restaurants, bulk grocery buyers, or events), set validity dates, email/WhatsApp PDF quotes, and convert approved quotes directly into a POS checkout invoice in 1 click without re-entering items. |
| **C-15** | **Order Creation & Fulfillment Tracking** | `[Core Orig #23]` `[Modern]` | Growth | Create and track advance/delivery/pickup grocery orders (phone orders, WhatsApp orders, recurring household lists) through clear statuses: **`New -> Packing -> Ready for Pickup / Out for Delivery -> Completed / Paid`**. |
| **C-16** | **Customer-Facing Display (CFD) Integration** | `[Modern]` `[UX]` | Growth | Live second screen showing scanned items, promo savings, running total, dynamic payment QR code (LankaQR/digital wallets), loyalty progress, digital receipt QR, and promotional banners while idle. |
| **C-17** | **Instant Price Check Mode (`F7`)** | `[Modern]` `[UX]` | MVP | One-tap non-selling scan mode to instantly check any item's price, active promos, and branch stock availability for a customer without adding it to the active cart. |

---

### Module D: Returns, Refunds & Exchanges

*Makes handling returns fast, transparent, and protected against return fraud.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **D-01** | **Fast Receipt-Scanned & Partial Item Returns** | `[Core Orig #24]` `[UX]` | MVP | Scan the barcode on the customer's printed/digital receipt (or look up by phone/invoice #) to pull up the exact original sale. Select one or more specific items and quantities to return — automatically honoring the **original discounted price paid** (never over-refunding). |
| **D-02** | **Flexible Refunds & Store Credit Vouchers** | `[Core Orig #25]` `[Modern]` | MVP | Issue refunds back to **Cash**, **Original Card / Digital Method**, **Customer Credit Account**, or an instant scannable **Store Credit E-Voucher**. Automatically adjusts cash register totals and reverses earned loyalty points proportionally. |
| **D-03** | **Seamless One-Step Item Exchanges** | `[Core Orig #26]` `[UX]` | MVP | Exchange a returned item (e.g., wrong milk pack size or swapped cereal flavor) inside a **single transaction**: returned item credits the cart automatically, replacement item rings in, and the customer only pays (or receives) the net price difference! |
| **D-04** | **Condition Routing (Restock vs. Damaged/Spoiled)** | `[Modern]` `[UX]` | MVP | When returning a grocery item, the cashier selects 1 of 2 clear choices: **`Good Condition (Return to Sellable Stock)`** or **`Damaged / Opened / Expired (Move to Waste/Shrinkage Log)`** — keeping inventory counts clean and preventing spoiled goods from re-entering sellable stock. |
| **D-05** | **Return Policy Guardrails & Manager Override** | `[Modern]` | MVP | Enforce configurable rules (e.g., *"Returns allowed within 7 days"*, *"No-receipt return requires Manager PIN"*) with mandatory return reason codes and full audit trail. |

---

### Module E: Customers, Loyalty & Supplier Directory

*Builds repeat grocery shoppers through effortless loyalty rewards while keeping customer credit and supplier profiles organized.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **E-01** | **Customer Profiles & Fast Registration** | `[Core Orig #28]` `[UX]` | MVP | Store customer name, mobile number (primary fast key), address, birthday, tax ID (for B2B buyers), preferred receipt channel (Print / WhatsApp / SMS), and customer group (Regular, VIP, Staff, Wholesale). Quick-add directly at checkout with just Name + Phone. |
| **E-02** | **Complete Customer Purchase History & Insights** | `[Core Orig #29]` `[UX]` | MVP | View every past receipt, total lifetime spend, visit frequency, average basket value, top regularly bought items, and return history — helping staff resolve queries in seconds and owners run smart promotions. |
| **E-03** | **Customer Loyalty Points & Rewards Program** | `[Core Orig #62]` `[Modern]` | Growth | Configurable earn & burn rules (e.g., *Earn 1 point per Rs. 100 spent; 1 point = Rs. 1 discount*), bonus point days, VIP tiers (Silver/Gold), and instant 1-tap point redemption at checkout with optional OTP/PIN protection against unauthorized point use. |
| **E-04** | **Customer Receivables (Store Credit / Khata Tracking)** | `[Core Orig #31]` | MVP | Allow trusted regulars or corporate accounts to buy on credit with configurable **Credit Limits** and **Due Dates**. Track itemized unpaid invoices, accept partial or full settlements at the register, send polite WhatsApp/SMS balance statements, and warn cashiers if a customer exceeds their credit limit. |
| **E-05** | **Supplier Directory & Terms Management** | `[Core Orig #30]` | MVP | Maintain complete supplier profiles (company name, sales rep contact, WhatsApp/email, bank details, tax ID, default payment credit days like Net-15 / Net-30, and linked products with last/preferred purchase cost). |
| **E-06** | **Supplier Payables Overview** | `[Core Orig #32]` | MVP | Real-time dashboard card and profile summary showing exact money owed to every supplier, credit vs. overdue amounts, and direct links to unpaid GRNs (expanded fully in Module H). |

---

### Module F: Purchasing, Smart Inventory & Freshness Control

*Protects grocery profit margins by eliminating out-of-stocks, curbing spoilage/expiry waste, and keeping stock counts accurate across every branch.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **F-01** | **Purchase Order (PO) Creation & Smart Reorder** | `[Core Orig #33]` `[Modern]` | MVP (PO) / Growth (Auto) | Create and send professional PDF Purchase Orders to suppliers via Email/WhatsApp. **Smart Reorder Assistant** automatically suggests reorder quantities based on low-stock thresholds and recent 14/30-day sales velocity so staple groceries never run dry. |
| **F-02** | **Full & Partial Goods Receiving** | `[Core Orig #34]` | MVP | Receive supplier deliveries in full or across multiple partial shipments against an open PO, automatically updating PO status (`Open -> Partially Received -> Completed`). *(Detailed workflow in Module G).* |
| **F-03** | **Automatic Real-Time Stock Deduction on Sale** | `[Core Orig #35]` | MVP | Stock decrements instantaneously on every completed sale (accounting for UOM pack conversions and weighted kg/g quantities). Respects **FEFO (First-Expired, First-Out)** batch order by default. |
| **F-04** | **Automatic Stock Increase on Approved Receiving** | `[Core Orig #36]` | MVP | Approved GRNs and valid customer returns immediately update sellable stock levels and stock valuation without manual double entry. |
| **F-05** | **Controlled Stock Adjustments & Cycle Counts** | `[Core Orig #37]` `[UX]` | MVP | Perform full store stocktakes or quick daily aisle cycle counts (using a mobile phone camera or wireless barcode scanner). Any manual stock increase/decrease requires a **mandatory reason code** (e.g., *Stocktake Variance, Found Stock, Repacking Loss*) and logs user + timestamp. |
| **F-06** | **Inter-Branch Stock Transfers** | `[Core Orig #38]` | Growth | Transfer stock seamlessly from a central warehouse or Branch A to Branch B with clear tracking states: **`Requested -> Dispatched (In-Transit) -> Received & Verified`** — highlighting any transit shortage automatically. |
| **F-07** | **Damaged, Spoiled & Wasted Stock (Shrinkage) Tracking** | `[Core Orig #39]` `[Modern]` | MVP | Fast logging of grocery spoilage (rotten produce, expired dairy, broken glass jars, pest damage, staff consumption) with photo/reason attachment. Automatically deducts stock and records exact cost impact on the Profit & Loss statement. |
| **F-08** | **Proactive Low-Stock & Out-of-Stock Alerts** | `[Core Orig #40]` `[UX]` | MVP | Set per-product, per-branch minimum reorder levels. Displays a clean **Low-Stock Watchlist** on the dashboard and triggers daily alerts so managers reorder before shelves go empty. |
| **F-09** | **Expiry Dates, Batches & Serial Tracking + Traffic-Light Alerts** | `[Core Orig #41]` `[Modern]` `[UX]` | MVP | Track batch/lot numbers and expiry dates for every perishable delivery (plus serial numbers if selling appliances/general retail). **Traffic-Light Expiry Dashboard:** 🔴 **Red** (Expired — blocks sale at checkout automatically!), 🟡 **Amber** (Expiring within 7/14/30 days — suggests 1-click clearance discount to prevent waste), 🟢 **Green** (Fresh). |
| **F-10** | **Real-Time Inventory Valuation** | `[Core Orig #42]` | MVP | Calculates total stock value at any moment using **FIFO** or **Weighted Average Cost** (configurable), showing both **Total Cost Value** and **Potential Retail Sales Value** broken down by branch and category. |

---

### Module G: Goods Received Note (GRN) Process

*A structured, audit-proof receiving workflow that ensures every item entering the back door is verified before hitting store stock or supplier payables.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **G-01** | **Flexible GRN Creation (With PO or Direct Walk-In)** | `[Core Orig #65]` | MVP | Create a GRN linked to an existing Purchase Order OR directly without a PO (essential for daily morning fresh vegetable, bread, and local farm deliveries where no advance PO exists). |
| **G-02** | **Full & Partial Receiving Against Purchase Orders** | `[Core Orig #66]` | MVP | Record partial deliveries effortlessly (e.g., Supplier delivers 30 of 50 ordered milk cartons today and 20 tomorrow). Each delivery generates its own GRN while keeping track of remaining PO balance. |
| **G-03** | **Batch, Cost Price, MRP & Expiry Entry (+ Free Goods)** | `[Core Orig #67]` `[Modern]` | MVP | Capture received quantity, **Free/Bonus units** (super common in FMCG grocery trade deals like *"Buy 12 Get 1 Free"*), unit cost price, new selling price/MRP, batch number, and expiry date per line item. Alerts the clerk if supplier cost increased compared to the previous GRN! |
| **G-04** | **Supplier Invoice Number, Date & Document Attachment** | `[Core Orig #68]` `[Modern]` | MVP | Save the supplier's physical invoice/bill number, invoice date, and due date directly on the GRN — plus optionally snap and attach a mobile photo/PDF of the paper invoice for instant paperless auditing. |
| **G-05** | **Two-Step Review & Approval Before Stock Updates** | `[Core Orig #69]` `[Core Orig #70]` | MVP | GRNs are saved in **`Draft / Pending Approval`** first. Stock counts and supplier payables update **only when an authorized Manager reviews and approves the GRN** (smaller single-owner shops can enable optional *Auto-Approve* for owner entries). |
| **G-06** | **Ordered vs. Received Variance Comparison** | `[Core Orig #71]` `[UX]` | MVP | Displays a clear side-by-side comparison table highlighting **Shortages**, **Over-Deliveries**, and **Cost Price Changes** in color badges so the approving manager catches supplier billing mistakes immediately. |
| **G-07** | **GRN Purchase Returns (Return to Supplier / Debit Note)** | `[Core Orig #72]` | MVP | Return damaged, expired, or wrongly delivered items from a GRN back to the supplier. Automatically generates a printable **Purchase Return / Debit Note**, deducts stock from the exact batch, and reduces the supplier's payable balance (`Orig #81`). |
| **G-08** | **Print GRN & One-Click Batch Label Printing** | `[Core Orig #73]` `[UX]` | MVP | Print or export clean A4 / Thermal GRN verification slips for filing and supplier sign-off — plus a convenient **"Print Barcode / Shelf Labels for This GRN"** button to tag new stock immediately. |

---

### Module H: Supplier Payments & Accounts Payable

*Gives store owners complete control over supplier bills, partial settlements, cheques, and cash-flow planning.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **H-01** | **Automatic Payable Creation on GRN Approval** | `[Core Orig #74]` | MVP | The moment a GRN is approved, the exact net invoice amount is automatically posted as an Account Payable to that supplier with its calculated payment due date (based on supplier credit terms). |
| **H-02** | **Multiple Supplier Payment Methods (+ Cheque Tracking)** | `[Core Orig #75]` `[Modern]` | MVP | Record supplier payouts via **Cash** (from Petty Cash, Safe, or Bank), **Bank Transfer** (with reference #), or **Cheque** (including Cheque #, Bank Name, and **Post-Dated Cheque [PDC] Maturity Date** alerts!). |
| **H-03** | **Consolidated Multi-GRN Payments** | `[Core Orig #76]` `[UX]` | MVP | Pay multiple pending GRNs or invoices for the same supplier using a **single combined payment** (e.g., writing one weekly cheque covering 4 separate bread/dairy deliveries) with automatic or manual FIFO allocation. |
| **H-04** | **Partial Payments & Clear Remaining Balance** | `[Core Orig #77]` | MVP | Make partial settlements toward any GRN/invoice (e.g., paying Rs. 50,000 today on a Rs. 120,000 invoice) while clearly displaying Paid Amount, Remaining Balance, and status (`Unpaid -> Partially Paid -> Paid`). |
| **H-05** | **Supplier Ledger, Outstanding Balance & Payment History** | `[Core Orig #78]` | MVP | Clean, statement-style Supplier Ledger showing every GRN, Purchase Return, Payment Voucher, running balance, and printable **Supplier Payment Receipt / Statement**. |
| **H-06** | **Supplier Payables Aging Report** | `[Core Orig #79]` | Growth | Standard financial aging buckets (**Current / 0–30 days**, **31–60 days**, **61–90 days**, **90+ days overdue**) per supplier and store-wide, helping owners prioritize urgent payments and protect supplier relationships. |
| **H-07** | **Automated Supplier Payment Due Reminders** | `[Core Orig #80]` `[UX]` | Growth | Proactive dashboard alerts and optional WhatsApp/Email reminders (e.g., 3 days before due date and on due date) for upcoming supplier bills and maturing post-dated cheques. |
| **H-08** | **Automatic Balance Reduction on Purchase Returns** | `[Core Orig #81]` | MVP | Whenever goods are returned to a supplier via a GRN Purchase Return (`G-07`), the supplier's outstanding payable balance automatically decreases by the exact return value (or logs a Supplier Credit Note if the GRN was already paid). |

---

### Module I: Selling Without Stock (Negative Stock) & Retroactive COGS

*Solves one of the most common real-world grocery pain points — keeping checkout lines moving even when physical goods hit the shelves before paperwork/GRN entry is completed, while preserving 100% accurate profit accounting.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **I-01** | **Granular Negative Stock Policy Controls** | `[Core Orig #82]` `[Core Orig #83]` | MVP | Turn **"Allow Selling Without Stock"** On or Off flexibly at three hierarchy levels: **Business-wide default**, **Per Branch**, and **Per Product override** (e.g., allow for fast-moving vegetables/milk, block for high-value tracked items). |
| **I-02** | **Accurate Negative Stock Counter** | `[Core Orig #84]` | MVP | Displays true negative quantities clearly in red badges across POS and Inventory (e.g., Stock `0` minus Sale of `5` = **`-5`**) — never silently resetting to `0` so deficits are never hidden. |
| **I-03** | **Clear Cashier Warning Banner & Audio Cue** | `[Core Orig #85]` `[UX]` | MVP | Displays a non-disruptive, unmistakable amber warning badge (`⚠ Out of Stock in System — Sale will set stock to -5`) + gentle warning tone so the cashier is aware while keeping the queue moving. |
| **I-04** | **Role-Restricted Negative Stock Override** | `[Core Orig #86]` | MVP | Optional security rule: restrict below-zero sales to permitted roles only (e.g., Manager or Senior Cashier). If a regular cashier attempts it, a clean **Manager PIN / NFC Badge / Remote Approval** prompt pops up right on screen. |
| **I-05** | **Negative Stock Watchlist (Dashboard & Report)** | `[Core Orig #87]` `[UX]` | MVP | Dedicated dashboard widget and exportable report listing every product currently in negative stock, exact deficit quantity, oldest negative sale date, and a 1-click **"Create GRN / Adjust Stock"** action button so managers resolve gaps every evening. |
| **I-06** | **Automatic Negative Stock Clearance via GRN** | `[Core Orig #88]` | MVP | When a GRN for that product is approved, the incoming stock **automatically clears the negative balance first**. Example: Current stock **`-5`** + Approved GRN of **`20`** = Final available stock **`+15`**. |
| **I-07** | **Transparent Stock History Clearance Audit** | `[Core Orig #89]` | MVP | The product's Stock Ledger explicitly splits and records the exact allocation — e.g., *"GRN #402 (+20 units): 5 units cleared Negative Stock deficit; 15 units added to Available Inventory"*. |
| **I-08** | **Automatic Retroactive COGS & Profit Recalculation** | `[Core Orig #90]` | MVP | During negative-stock sales, the system temporarily estimates Cost of Goods Sold (COGS) using the last known purchase cost. Once the real GRN arrives and clears the negative stock, the system **automatically recalculates COGS for those earlier sales using the true GRN unit cost** and posts a transparent COGS adjustment — guaranteeing 100% accurate Gross & Net Profit reports! |

---

### Module J: Cash Register, Shifts & Financial Accounting

*Eliminates end-of-day cash counting headaches, prevents register skimming, and delivers clear financial visibility.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **J-01** | **Cash Register Open / Close & Safe Drops** | `[Core Orig #43]` `[Modern]` | MVP | Cashiers open their shift with a verified **Opening Float** (starting cash in drawer). During busy days, managers can log **Cash-In** (extra change added) or **Safe Drops / Cash-Out** (removing excess cash from drawer to safe) with instant printable slips. |
| **J-02** | **Blind Cash Count & Variance Calculation** | `[Core Orig #44]` `[Modern]` `[UX]` | MVP | At shift close, a user-friendly **Denomination Calculator** lets the cashier enter counts of notes & coins (`Rs. 5000 × 4`, `Rs. 1000 × 12`, etc.). With **Blind Count** enabled, the cashier enters counted cash *before* seeing expected cash — then the system displays **Expected vs. Counted Cash** and highlights exact **Over / Short Variance**, requiring a note if variance exceeds tolerance. |
| **J-03** | **Expenses & Other Income Tracking** | `[Core Orig #45]` | MVP | Categorize and log daily shop operating expenses (electricity, rent, staff meals, packing bags, transport, repairs) and miscellaneous other income (empty carton/scrap sales, promo shelf rental fees) with receipt photo attachment. |
| **J-04** | **Profit & Loss (P&L) Statement** | `[Core Orig #46]` | MVP | Real-time, plain-English **Profit & Loss** report for any date range or branch: Gross Sales -> Minus Returns & Discounts -> Net Sales -> Minus COGS (including retroactive GRN adjustments!) -> **Gross Profit** -> Minus Expenses & Shrinkage/Waste -> Plus Other Income -> **Net Profit** & Margin %. |
| **J-05** | **Cash Flow Summary** | `[Core Orig #47]` | Growth | Visual breakdown of actual cash & bank inflows (cash sales, card/QR settlements, customer credit collections, other income) vs. outflows (supplier payments, expenses, refunds) so the owner always knows liquid cash health. |
| **J-06** | **Tax Summary & Compliance Report** | `[Core Orig #48]` | MVP | Automated summary of Output Tax collected on sales (grouped by tax rate / VAT / SSCL / Exempt), Input Tax paid on GRNs, and Net Tax Payable for effortless monthly tax filing. |

---

### Module K: Employees, Access Control & Loss Prevention

*Protects store revenue through smart anti-fraud guardrails while making shift handovers effortless for honest staff.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **K-01** | **Employee Shifts, Attendance & Fast Cashier Switch** | `[Core Orig #49]` `[UX]` | MVP | Staff clock in/out at the POS terminal using a 4–6 digit **Quick PIN** or **NFC Staff Badge** (optional webcam selfie on clock-in to prevent buddy-punching). Switch cashiers at a shared register in under 3 seconds without closing open screens. |
| **K-02** | **Immutable Activity & Security Audit Log** | `[Core Orig #50]` | MVP | Tamper-proof, searchable log capturing **Who, What, When, Where (Branch/Terminal), Old Value -> New Value** for every sensitive action: item voids, cart cancellations, manual discounts, price overrides, "No Sale" drawer opens, returns, negative-stock sales, GRN edits, and stock adjustments. |
| **K-03** | **Employee Performance Metrics** | `[Core Orig #51]` `[Modern]` | Growth | Track constructive cashier KPIs: total sales processed, average basket value, items scanned per minute, average checkout duration, loyalty sign-up rate, alongside loss-prevention metrics (void count, discount total, cash variance history). |
| **K-04** | **Strict Role & Branch-Scoped Access Control** | `[Core Orig #52]` | MVP | Restrict every employee strictly to their assigned branch(es) and permitted modules (e.g., Branch B Manager cannot view Branch A profits or delete Branch A invoices). |
| **K-05** | **Remote Manager Approval (Mobile / Smart Override)** | `[Modern]` `[UX]` | Growth | When a cashier needs approval (e.g., high discount, void after subtotal, return without receipt), the POS either accepts a local **Manager PIN/Badge** OR sends an instant **1-Tap Approve/Deny Push Notification** to the Store Manager's phone — eliminating awkward queue delays! |

---

### Module L: Analytics, Reports & Executive Dashboard

*Turns daily grocery transactions into clear, visual insights owners can understand in 30 seconds.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **L-01** | **Interactive Owner Dashboard (Custom Date Range)** | `[Core Orig #58]` `[UX]` | MVP | Clean, card-based executive overview with quick presets (`Today`, `Yesterday`, `This Week`, `This Month`, `Custom Range`) displaying: **Total Sales, Transaction Count, Average Basket Value, Active Customers, Expenses, Gross & Net Profit**, Sales Trend Chart, Payment Split Donut, plus Actionable Alert Cards (Low Stock, Near Expiry, Negative Stock, Due Payables). |
| **L-02** | **Daily Sales Summary (X-Report & End-of-Day Z-Report)** | `[Core Orig #53]` | MVP | **X-Report** (mid-day live snapshot without closing register) and **Z-Report** (official end-of-day closing summary showing sales, tax, discounts, returns, payment method totals, cash variance, and shift sign-off). |
| **L-03** | **Weekly, Monthly & Period Comparison Reports** | `[Core Orig #54]` `[Modern]` | MVP | Compare sales and profit trends week-over-week, month-over-month, or year-over-year, plus **Hourly Peak Traffic Heatmaps** so owners schedule extra cashiers during exact rush hours (e.g., Friday 5–8 PM). |
| **L-04** | **Multi-Dimensional Breakdown Reports** | `[Core Orig #55]` | MVP | One-click filterable sales & margin reports grouped by: **Product**, **Category**, **Brand**, **Employee/Cashier**, **Branch**, and **Payment Method** (Cash, Card, Bank, Koko, Mintpay, LankaQR, Credit). |
| **L-05** | **Best-Selling, Slow-Moving & High-Margin Products** | `[Core Orig #56]` `[Modern]` | MVP | Identify **Top 20 Fast Movers** (by units & revenue), **Dead / Slow-Moving Stock** (items with zero sales in 30/60/90 days tying up shelf space & cash), and **Top Profit Contributors**. |
| **L-06** | **One-Click Export to PDF, Excel & CSV** | `[Core Orig #57]` `[UX]` | MVP | Export any report cleanly to **Print-Ready PDF** (with store branding), **Formatted Excel (`.xlsx`)** for accountants, or raw **CSV** — preserving applied filters and date ranges. |

---

### Module M: Automation, Offline Resilience, Security & Cross-Device Support

*Keeps the business running smoothly in the background — protecting data, alerting owners automatically, and working on any screen.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **M-01** | **Automated Daily Closing Report Delivery** | `[Core Orig #59]` `[Modern]` | Growth | Automatically delivers a concise, easy-to-read **Daily Business Summary** (Sales, Profit, Cash Variance, Top Items, Returns, Low Stock) every evening at a scheduled time (e.g., 10:00 PM) to the owner's **Email, WhatsApp, or Mobile Push**. |
| **M-02** | **Automated Cloud & Local Backups** | `[Core Orig #60]` | MVP | Scheduled daily encrypted cloud backups plus automatic local rolling snapshots (with 1-click export/restore verification) so a computer crash or ransomware attack can never wipe business records. |
| **M-03** | **Real-Time Unusual Transaction & Fraud Alerts** | `[Core Orig #61]` `[Modern]` | Growth | Smart rule-based alerts sent immediately to the owner when suspicious patterns occur: e.g., **Excessive item voids (>5/shift)**, **High single discount (>15%)**, **Cash drawer opened >3 times without a sale**, **Large cash refund**, **Cash shortage > Rs. 500**, or **After-hours register activity**. |
| **M-04** | **True Offline-First POS Mode & Auto-Sync** | `[Modern]` `[UX]` | MVP | Full local database cache on every checkout terminal. If Wi-Fi or fiber internet fails, checkout continues seamlessly (scanning, weighing, printing, offline invoice queue). Automatically syncs cleanly in the background once connectivity returns, with a clear visual sync indicator. |
| **M-05** | **Cross-Platform Responsive Support (Desktop, Tablet, Mobile)** | `[Core Orig #63]` `[UX]` | MVP | Tailored responsive layouts: **Full Dual-Pane POS** on Desktop/Touchscreen Terminals (`1280px+`), **Compact Touch POS** on 10–12" Tablets (ideal for small counters or queue-busting), and **Owner Companion / Stocktake View** on Smartphones. |
| **M-06** | **Light & Dark Visual Themes** | `[Core Orig #64]` `[UX]` | MVP | System-wide Light Mode and High-Contrast Dark Mode persisted per user/terminal with instant 1-tap toggle. |
| **M-07** | **Data Security & Compliance** | `[Modern]` | MVP | HTTPS/TLS encryption in transit, AES-256 encryption for backups & sensitive data, hashed passwords/PINs, automatic screen lock after configurable idle timeout (requiring fast PIN unlock), and PCI-DSS compliant payment handling (never storing raw credit card numbers in the POS database). |

---

### Module N: Grocery Hardware & Peripheral Integration

*Modern grocery POS software is only as smooth as its hardware connection. All peripherals must support plug-and-play setup with built-in diagnostic test buttons.*

| ID | Peripheral Device | Integration Standard | Grocery Role & UX Expectations |
| :--- | :--- | :--- | :--- |
| **N-01** | **Omnidirectional 1D/2D Barcode Scanner** | USB HID / Keyboard Wedge / Bluetooth | Instant hands-free scanning of crumpled, curved, or phone-screen barcodes (loyalty QR, e-vouchers, receipts). |
| **N-02** | **80mm / 58mm Thermal Receipt Printer** | USB / LAN / Bluetooth (ESC/POS silent print) | **Zero-dialog silent printing** (never pops up a browser print dialog!) — receipt cuts automatically in `< 1 second`. |
| **N-03** | **Electronic Cash Drawer** | RJ11 via Receipt Printer kick pulse | Pops open automatically **only** on cash tender, cash refund, or authorized "No Sale" drawer open. |
| **N-04** | **Electronic Weighing Scale (Direct)** | RS-232 Serial / USB / WebSerial | Streams stable net weight directly into POS cart on tap (`F12`) or auto-capture when weighed item is selected. |
| **N-05** | **Barcode-Printing Produce / Deli Scale** | Standard EAN-13 / GS1 Weight-Price Prefix | Decodes pre-weighed produce/meat sticky barcodes automatically at checkout. |
| **N-06** | **Customer-Facing Display (CFD)** | Secondary HDMI/USB Monitor, Tablet, or VFD Pole | Live cart items, promo savings, dynamic LankaQR/wallet QR, loyalty points, and idle store ads. |
| **N-07** | **Barcode & Shelf Label Printer** | USB / LAN (ZPL / TSPL / Thermal) | Prints sticky item barcodes (with pack/expiry dates) and crisp shelf-edge price/discount tags directly from GRN or catalog. |
| **N-08** | **Card & NFC Payment Terminal** | Standalone (Reference sync) or Integrated API | Fast tap/chip/PIN card checkout with automatic amount push (integrated) or quick confirmation entry. |

---

### Module O: Modern Omnichannel & Future-Ready Grocery Extensions

*Optional high-impact modules designed to grow smoothly with the grocery shop as it scales into a modern supermarket.*

| ID | Feature Name | Tags | Phase | Clear Functional Description & Grocery Application |
| :--- | :--- | :--- | :--- | :--- |
| **O-01** | **Self-Checkout (SCO) Kiosk Mode** | `[Modern]` `[UX]` | Scale | Switch any spare touchscreen terminal into a simplified, big-button **Customer Self-Checkout** flow (`1. Scan -> 2. Bag -> 3. Pay by QR/Card`) with clear visual step animations, security weight check, and a discreet **"Need Help?"** attendant call alert. |
| **O-02** | **Queue-Busting Mobile POS (mPOS Pre-Scan)** | `[Modern]` `[UX]` | Scale | During festive/weekend rush hours, a staff member walks the queue with a tablet + handheld scanner, pre-scans a shopper's entire basket, and prints/displays a single **Suspended Cart QR Ticket**. At the counter, the cashier scans that 1 QR -> entire basket loads -> customer pays in 5 seconds! |
| **O-03** | **WhatsApp / Web Click & Collect Grocery Orders** | `[Modern]` | Scale | Let neighborhood regulars browse live in-stock items or send orders via Web/WhatsApp, pick & pack inside the POS Order Tracker (`C-15`), and complete curbside pickup or local delivery seamlessly. |
| **O-04** | **AI Smart Demand Forecasting & Waste Reduction** | `[Modern]` | Scale | Uses past sales velocity, weekends, and festive spikes to forecast optimal PO quantities and proactively recommend exact markdown percentages on near-expiry perishable items before they spoil. |
| **O-05** | **Centralized Head-Office Price & Promo Push** | `[Modern]` | Scale | For multi-branch grocery chains: schedule price changes or weekend promo campaigns centrally (e.g., *"Start Friday 6:00 AM across all 5 branches"*) with automatic branch sync and shelf-tag print alerts. |

---

## 7. Non-Functional Requirements & Technical Architecture Guidance

*Practical engineering benchmarks to guide the development team toward a rock-solid final product.*

### 7.1 Performance, Reliability & Scalability Targets
- **Local Checkout Speed:** Barcode scan to cart update `< 100 ms`; payment finalization & silent thermal print trigger `< 500 ms`.
- **Catalog Scale:** Smooth instant search across **50,000+ SKUs** per store without UI lag (indexed local FTS / SQLite / IndexedDB search).
- **Offline Durability:** Terminal must operate continuously for **7+ days offline** without losing transactions, invoice sequence integrity, or cash shift records, and survive sudden power outages safely via atomic local transactions (ACID).
- **Multi-Terminal Concurrency:** Multiple checkout counters at the same branch must sync stock and held carts cleanly within **2–5 seconds** when online.

### 7.2 Recommended Practical Architecture (Developer Blueprint)

```text
+-----------------------------------------------------------------------------+
|  CHECKOUT TERMINALS (Desktop / Touch POS / Tablet)                          |
|  - UI: Modern Responsive App (Web PWA / Electron / Tauri)                   |
|  - Local Engine: Offline-First SQLite / IndexedDB (Products, Promos, Queue) |
|  - Local Hardware Bridge: Silent ESC/POS Print + Cash Drawer + Scale Serial |
+------------------------------------+----------------------------------------+
                                     |  Encrypted Sync (HTTPS / WebSockets)
                                     v
+-----------------------------------------------------------------------------+
|  CENTRAL CLOUD / STORE SERVER (API & Business Logic)                        |
|  - Core Services: Inventory & FEFO Ledger, GRN & Retroactive COGS Engine,   |
|    Supplier Payables, Promo Engine, Reporting & Audit Log                   |
|  - Database: Relational ACID DB (PostgreSQL) — Decimal/Exact Money Types!   |
|  - Integrations: LankaQR/Koko/Mintpay Webhooks, WhatsApp/SMS/Email, Backups |
+------------------------------------+----------------------------------------+
                                     |
                                     v
+-----------------------------------------------------------------------------+
|  BACK-OFFICE & OWNER APPS (Web Browser + Mobile Companion)                  |
|  - Live Dashboard, GRN Review, Remote Approvals, Stocktake Scanner, Reports |
+-----------------------------------------------------------------------------+
```

### 7.3 Key Engineering Best Practices (Critical for POS Accuracy)
1. **Never Use Floating-Point Math for Money or Weights:** Always use exact decimal / integer minor-unit arithmetic (e.g., cents/paise or `DECIMAL(12,2)` for money, `DECIMAL(12,3)` for kg weights) to prevent rounding bugs like `19.99 + 0.01 = 20.000000004`.
2. **Append-Only Stock & Financial Ledgers:** Never blindly overwrite stock counts or financial balances. Record every movement (Sale, Return, GRN, Negative-Stock Clearance, Transfer, Waste, Adjustment) as an immutable ledger entry so every number is 100% auditable.
3. **Silent Local Print Agent:** Web browsers force a slow print preview popup by default. Provide a lightweight local print/hardware companion bridge (or Electron/Tauri desktop wrapper) so receipts print silently in `< 1 second`, cash drawers kick reliably, and USB/Serial weighing scales connect directly.

---

## 8. Phased Implementation Roadmap

Building everything cleanly in structured phases ensures the grocery shop gets a **working, ultra-reliable checkout system quickly**, then layers on growth and supermarket-scale features without chaos:

| Phase | Target Goal | Included Capabilities |
| :--- | :--- | :--- |
| **Phase 1: Core Grocery MVP** *(Launch Ready)* | Open a blazing-fast, offline-safe, error-proof grocery checkout counter with full inventory, GRN & profit accuracy | • Guided Setup, Multi-Branch, RBAC & Light/Dark/Multi-Language (`A-01`–`A-08`)<br>• Full Grocery Catalog, Loose Weights, UOM Conversion, Multi-Barcode, Multi-MRP & Visual PLU Grid (`B-01`–`B-10`)<br>• High-Speed Checkout, Always-Focused Scan, Direct Scale & Weight-Barcode, Hold/Resume, Omni-Payments (Cash, Card, Bank, Koko, Mintpay, QR), Multi-Tender & Split Pay, Quick-Cash, Silent Thermal Print (`C-01`–`C-13`, `C-17`)<br>• Returns, Refunds, Exchanges & Condition Routing (`D-01`–`D-05`)<br>• Customers, History, Receivables & Suppliers (`E-01`, `E-02`, `E-04`–`E-06`)<br>• POs, Auto Stock, Cycle Counts, Waste Tracking, Expiry Traffic-Light & Valuation (`F-01`–`F-10`)<br>• Full GRN Approval Workflow & Purchase Returns (`G-01`–`G-08`)<br>• Core Supplier Payments & Multi-GRN Settlement (`H-01`–`H-05`, `H-08`)<br>• Full Negative Stock & Retroactive COGS Recalculation (`I-01`–`I-08`)<br>• Shift Open/Close, Blind Cash Count, Expenses, P&L & Tax Summary (`J-01`–`J-04`, `J-06`)<br>• Staff PIN/Attendance, Audit Log, Core Reports & Dashboard, Auto-Backups, Offline-First Mode & Core Hardware (`K-01`, `K-02`, `K-04`, `L-01`–`L-06`, `M-02`, `M-04`–`M-07`, `N-01`–`N-05`, `N-08`) |
| **Phase 2: Growth, Retention & Automation** | Boost repeat shoppers, prevent fraud remotely, and automate management | • Automated Promotions Engine (BOGO, Combos, Tiered Bulk, Near-Expiry Auto-Markdowns) (`C-04`)<br>• Loyalty Points Program & Digital WhatsApp/SMS/QR Receipts (`E-03`, `C-12`)<br>• Customer-Facing Display (CFD) with Live Dynamic Payment QR (`C-16`, `N-06`)<br>• Shelf-Edge Price Tags & Barcode Label Printing (`B-11`, `N-07`)<br>• Quotations-to-Invoice & Order Tracking (`C-14`, `C-15`)<br>• Inter-Branch Stock Transfers & Smart Reorder Assistant (`F-01`, `F-06`)<br>• Supplier Aging Reports, Due Reminders & Cash Flow Report (`H-06`, `H-07`, `J-05`)<br>• Remote Mobile Manager Approvals, Employee KPIs, Auto-Daily Reports & Real-Time Fraud Alerts (`K-03`, `K-05`, `M-01`, `M-03`)<br>• Age-Verification & Bottle Deposit Flags (`B-12`) |
| **Phase 3: Supermarket Scale & Omnichannel** | Eliminate peak-hour queues and expand into digital neighborhood commerce | • Self-Checkout (SCO) Kiosk Mode (`O-01`)<br>• Queue-Busting Mobile POS Pre-Scan Tickets (`O-02`)<br>• WhatsApp / Web Click & Collect Grocery Orders (`O-03`)<br>• AI Demand Forecasting & Expiry Waste Optimizer (`O-04`)<br>• Multi-Branch Central Scheduled Price & Promo Push (`O-05`) |

---

## 9. Complete Requirement Traceability Matrix (Original `POS.pdf` #1–#90)

This matrix guarantees that **every single requirement** from the initial document (`C:\Users\Hirushan Premarathna\Desktop\POS\POS.pdf`) is fully accounted for and enhanced in v2.0. *(Note: Original item `#27` was omitted in the source numbering of `POS.pdf` between sections D and E; all 89 numbered requirements are mapped below.)*

| Orig # | Original Section & Requirement Summary (`POS.pdf`) | New v2.0 Feature ID(s) | Status & Enhancement |
| :---: | :--- | :--- | :--- |
| **1** | Setup business name, logo, currency, tax details | `A-01`, `A-06` | Preserved + Guided Setup Wizard |
| **2** | Add multiple branches | `A-02`, `A-08` | Preserved + Multi-counter profiles |
| **3** | Create users with roles and permissions | `A-03`, `K-04` | Preserved + Grocery role presets |
| **4** | Choose business type template (retail, restaurant, etc.) | `A-04` | Preserved + Grocery-first default |
| **5** | Turn modules on or off | `A-05` | Preserved |
| **6** | Add, edit, delete products and services | `B-01` | Preserved + Bulk Excel import & soft-delete |
| **7** | Manage categories, brands, and units | `B-02`, `B-08` | Preserved + Bulk-to-loose UOM conversion |
| **8** | Assign barcodes to products | `B-03`, `B-04`, `B-11` | Preserved + Multi-barcode & label printing |
| **9** | Add product variations (size, color, model) | `B-05`, `B-09` | Enhanced for Grocery packs/weights + Multi-MRP |
| **10** | Set prices and taxes per product | `B-06`, `B-07` | Preserved + Tax-inclusive/exempt & weighted price |
| **11** | Find products by fast search or barcode scan | `C-01`, `C-02`, `B-10` | Preserved + Always-focused scan, fuzzy search, PLU grid |
| **12** | Add items to cart | `C-03` | Preserved + `Qty*Scan` multiplier & audio cues |
| **13** | Apply discounts and promotions | `C-04` | Preserved + Auto Promo Engine (BOGO, combos, expiry) |
| **14** | Calculate tax automatically | `C-05` | Preserved + Mixed taxable/exempt basket handling |
| **15** | Attach a customer to a sale | `C-06` | Preserved + 2-second phone/QR lookup |
| **16** | Hold and resume a sale later | `C-07` | Preserved + Multi-cart named hold with badge |
| **17** | Payment by cash, card, bank transfer, digital (Koko, Mintpay) | `C-08`, `C-11` | Preserved + NFC Tap, Dynamic LankaQR, Koko, Mintpay, Quick-Cash |
| **18** | Pay one sale with multiple payment methods | `C-09` | Preserved + Live remaining balance guidance |
| **19** | Split payments | `C-10` | Preserved + Split by amount, equal share, or items |
| **20** | Print or send receipt after payment | `C-12`, `N-02` | Preserved + Silent thermal print + WhatsApp/SMS/QR digital |
| **21** | Generate invoice number automatically | `C-13` | Preserved + Offline-safe collision-free numbering |
| **22** | Create quotations and convert to invoices | `C-14` | Preserved + 1-click convert & PDF share |
| **23** | Create and track orders | `C-15`, `O-03` | Preserved + Packing/Pickup/Delivery status workflow |
| **24** | Allow items to be returned | `D-01`, `D-04`, `D-05` | Preserved + Receipt-scan return & condition routing |
| **25** | Allow refunds to be given | `D-02` | Preserved + Original method / Cash / Store Credit E-Voucher |
| **26** | Allow items to be exchanged | `D-03` | Preserved + Single-transaction net-difference exchange |
| *27* | *(Number 27 skipped in original `POS.pdf`)* | *N/A* | *Documented for audit clarity* |
| **28** | Add and manage customers | `E-01` | Preserved + Inline fast checkout signup |
| **29** | Show each customer's purchase history | `E-02` | Preserved + Frequency, basket insights & favorites |
| **30** | Add and manage suppliers | `E-05` | Preserved + Credit terms & bank details |
| **31** | Track money owed by customers (receivables) | `E-04` | Preserved + Credit limits & WhatsApp statements |
| **32** | Track money owed to suppliers (payables) | `E-06`, `H-01`–`H-08` | Preserved + Full AP ledger & aging |
| **33** | Create purchase orders | `F-01` | Preserved + Smart sales-velocity reorder suggestions |
| **34** | Receive goods (full or partial) | `F-02`, `G-02` | Preserved |
| **35** | Reduce stock automatically after each sale | `F-03` | Preserved + FEFO & UOM-aware deduction |
| **36** | Increase stock automatically after goods received | `F-04`, `G-05` | Preserved (on GRN approval) |
| **37** | Adjust stock with a reason | `F-05` | Preserved + Mobile cycle counting |
| **38** | Transfer stock between branches | `F-06` | Preserved + In-Transit verification |
| **39** | Record damaged and wasted stock | `F-07` | Preserved + Grocery spoilage/shrinkage P&L tracking |
| **40** | Send low-stock alerts | `F-08` | Preserved + Dashboard watchlist & auto alerts |
| **41** | Track expiry dates, batches, serial numbers | `F-09` | Preserved + Red/Amber/Green Expiry Traffic-Light |
| **42** | Show stock value (inventory valuation) | `F-10` | Preserved + FIFO / Weighted Avg & Retail Value |
| **43** | Cashier open and close cash register | `J-01` | Preserved + Safe Drops & Cash-In/Out slips |
| **44** | Show difference between expected and counted cash | `J-02` | Preserved + Blind Count & Note Denomination Calculator |
| **45** | Record expenses and other income | `J-03` | Preserved + Receipt photo attachment |
| **46** | Show profit and loss | `J-04` | Preserved + Retroactive COGS & shrinkage accuracy |
| **47** | Show cash flow | `J-05` | Preserved |
| **48** | Show tax summary | `J-06` | Preserved + Input vs. Output tax breakdown |
| **49** | Record employee shifts and attendance | `K-01` | Preserved + Quick PIN / NFC Badge clock-in |
| **50** | Record employee activity in audit log | `K-02` | Preserved + Immutable old->new value trail |
| **51** | Show employee performance | `K-03` | Preserved + Speed, basket & void rate KPIs |
| **52** | Limit each user's access by role and branch | `K-04`, `A-03` | Preserved + Remote Manager Approvals (`K-05`) |
| **53** | Show day report (daily sales summary) | `L-02` | Preserved + Mid-day X-Report & End-of-day Z-Report |
| **54** | Show weekly and monthly sales reports | `L-03` | Preserved + Period comparison & hourly peak heatmap |
| **55** | Reports by product, category, employee, branch, payment | `L-04` | Preserved |
| **56** | Show best-selling and least-selling products | `L-05` | Preserved + Dead stock & margin leaders |
| **57** | Export reports to PDF and Excel | `L-06` | Preserved + CSV support |
| **58** | Dashboard with date range (sales, txns, customers, exp, profit) | `L-01` | Preserved + Actionable grocery alert widgets |
| **59** | Send daily report automatically | `M-01` | Preserved + Email / WhatsApp / Push delivery |
| **60** | Back up data automatically | `M-02` | Preserved + Encrypted cloud + local rolling backups |
| **61** | Alert owner about unusual transactions | `M-03` | Preserved + Configurable real-time fraud rules |
| **62** | Support loyalty points for customers | `E-03` | Preserved + Tiers, QR lookup & 1-tap redemption |
| **63** | Work on desktop, tablet, and mobile | `M-05` | Preserved + Role-tailored responsive layouts |
| **64** | Support light and dark modes | `M-06`, `§3.1` | Preserved + High-contrast shift-friendly palettes |
| **65** | Create GRN against a PO or without one | `G-01` | Preserved (ideal for fresh produce deliveries) |
| **66** | Full or partial receiving against a PO | `G-02` | Preserved |
| **67** | Record received qty, cost price, batch, expiry per item | `G-03` | Preserved + Bonus/free units & cost-hike alerts |
| **68** | Save supplier invoice number and date on GRN | `G-04` | Preserved + Photo/PDF invoice attachment |
| **69** | Increase stock automatically when GRN approved | `G-05`, `F-04` | Preserved |
| **70** | Review and approve GRN before stock updated | `G-05` | Preserved (Draft -> Pending -> Approved) |
| **71** | Show difference between ordered and received quantities | `G-06` | Preserved + Color-coded variance highlights |
| **72** | Allow GRN return to supplier (purchase return) | `G-07` | Preserved + Printable Debit Note |
| **73** | Print the GRN | `G-08` | Preserved + 1-click barcode/shelf label printing |
| **74** | Auto-create supplier payable when GRN approved | `H-01` | Preserved |
| **75** | Pay supplier by cash, bank transfer, or cheque | `H-02` | Preserved + Post-dated cheque (PDC) tracking |
| **76** | One payment covering one or many GRNs/invoices | `H-03` | Preserved |
| **77** | Allow part payments and show remaining balance | `H-04` | Preserved |
| **78** | Show supplier outstanding balance and payment history | `H-05` | Preserved + Printable supplier ledger |
| **79** | Show supplier payables by age (0–30, 31–60, 61–90, 90+) | `H-06` | Preserved |
| **80** | Send reminder when supplier payment is due | `H-07` | Preserved + Upcoming PDC & due alerts |
| **81** | Reduce supplier balance when goods returned | `H-08`, `G-07` | Preserved |
| **82** | Allow invoice when product has no stock (if enabled) | `I-01` | Preserved |
| **83** | Set negative-stock option per business, branch, or product | `I-01` | Preserved |
| **84** | Show stock as negative number after sale (`0 - 5 = -5`) | `I-02` | Preserved |
| **85** | Show warning to cashier when sale makes stock negative | `I-03` | Preserved + Visual banner & gentle audio cue |
| **86** | Restrict below-zero sales to permitted users (e.g., manager) | `I-04` | Preserved + PIN / NFC / Remote override |
| **87** | List all negative-stock products in report and dashboard | `I-05` | Preserved + 1-click Create GRN shortcut |
| **88** | Fill negative stock first when GRN added (`-5 + 20 = 15`) | `I-06` | Preserved |
| **89** | Record in stock history how much GRN cleared negative stock | `I-07` | Preserved |
| **90** | Recalculate COGS for earlier sales once GRN cost is known | `I-08`, `§5.3` | Preserved + Automatic transparent profit correction |

---

*End of Master Specification Document (v2.0) — Ready for UI/UX Design, Technical Architecture, and Phased Engineering Development.*
