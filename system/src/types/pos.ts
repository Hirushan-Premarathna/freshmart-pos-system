// Core Domain Types for FreshMart Modern Grocery Checkout POS System (v2.0)
// All monetary values are stored in integer minor units (cents: Rs. 1.00 = 100) to guarantee exact arithmetic (§7.3).

export type LanguageCode = 'en' | 'si' | 'ta';
export type ThemeMode = 'light' | 'dark';

export type UserRole =
  | 'owner'
  | 'manager'
  | 'senior_cashier'
  | 'cashier'
  | 'inventory_clerk'
  | 'accountant';

export type BusinessTemplate =
  | 'grocery'
  | 'minimart'
  | 'retail'
  | 'pharmacy'
  | 'bakery';

export type TaxClass = 'inclusive' | 'exclusive' | 'exempt';
export type NegativeStockPolicy = 'inherit' | 'allow' | 'block';
export type ValuationMethod = 'fifo' | 'weighted_avg';

export type PaymentMethod =
  | 'cash'
  | 'card'
  | 'bank_transfer'
  | 'lanka_qr'
  | 'koko'
  | 'mintpay'
  | 'store_credit'
  | 'loyalty_points'
  | 'voucher';

export interface RolePermissions {
  canCheckout: boolean;
  canVoidItem: boolean;
  canCancelCart: boolean;
  maxDiscountPercent: number;
  canPriceOverride: boolean;
  canSellNegativeStock: boolean;
  canProcessReturn: boolean;
  canNoReceiptReturn: boolean;
  canOpenDrawerNoSale: boolean;
  canManageCatalog: boolean;
  canManagePurchasing: boolean;
  canApproveGrn: boolean;
  canManagePayables: boolean;
  canViewFinance: boolean;
  canViewReports: boolean;
  canManageUsers: boolean;
  canManageSettings: boolean;
}

export interface ModuleToggles {
  loyalty: boolean;
  promotions: boolean;
  quotations: boolean;
  orders: boolean;
  multiBranchTransfers: boolean;
  negativeStock: boolean;
  selfCheckout: boolean;
  bottleDeposits: boolean;
  ageVerification: boolean;
  queueBuster: boolean;
  aiForecasting: boolean;
  headOfficePush: boolean;
}

export interface BusinessSettings {
  id: 'default';
  businessName: string;
  tagline: string;
  logoText: string;
  currencyCode: string;
  currencySymbol: string;
  decimalPlaces: number;
  defaultTaxRate: number; // e.g. 18 for 18% VAT
  taxRegistrationId: string;
  phone: string;
  email: string;
  address: string;
  template: BusinessTemplate;
  receiptHeader: string;
  receiptFooter: string;
  returnPolicyDays: number;
  allowNegativeStockDefault: boolean;
  requireManagerForNegativeStock: boolean;
  autoApproveOwnerGrn: boolean;
  blindCashCount: boolean;
  cashVarianceToleranceCents: number;
  valuationMethod: ValuationMethod;
  idleLockMinutes: number;
  loyaltyEarnPerCents: number; // e.g. 10000 = 1 pt per Rs. 100
  loyaltyRedeemValueCents: number; // e.g. 100 = 1 pt = Rs. 1
  dailyReportTime: string; // e.g. "22:00"
  dailyReportEnabled: boolean;
  dailyReportChannel: 'email' | 'whatsapp' | 'both';
  autoBackupEnabled: boolean;
  lastBackupAt?: string;
  fraudMaxVoidsPerShift: number;
  fraudMaxDiscountPercent: number;
  fraudMaxNoSaleDrawerOpens: number;
  fraudLargeCashRefundCents: number;
  fraudCashShortageAlertCents: number;
  modules: ModuleToggles;
  setupCompleted: boolean;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  openingHours: string;
  taxRateOverride?: number;
  receiptHeader?: string;
  receiptFooter?: string;
  negativeStockPolicy: NegativeStockPolicy;
  active: boolean;
}

export interface Counter {
  id: string;
  branchId: string;
  code: string;
  name: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  offlineSeq: number;
  printerWidth: '80mm' | '58mm';
  hasScale: boolean;
  hasCashDrawer: boolean;
  hasCfd: boolean;
}

export interface User {
  id: string;
  name: string;
  username: string;
  pinHash: string; // SHA-256 or deterministic local hash
  pinHint?: string; // Demo helper label for quick switching
  role: UserRole;
  branchIds: string[]; // ['*'] for all branches
  active: boolean;
  phone?: string;
  permissions: RolePermissions;
  clockedInAt?: string;
}

export interface AttendanceRecord {
  id: string;
  userId: string;
  userName: string;
  branchId: string;
  clockInAt: string;
  clockOutAt?: string;
  durationMinutes?: number;
  note?: string;
}

export interface Category {
  id: string;
  name: string;
  nameSi?: string;
  nameTa?: string;
  parentId?: string;
  icon: string;
  color: string;
  showInQuickKeys: boolean;
  sortOrder: number;
}

export interface Product {
  id: string;
  sku: string;
  plu?: string; // Short numeric PLU for loose items e.g. "101"
  name: string;
  nameSi?: string; // Sinhala script
  nameTa?: string; // Tamil script
  categoryId: string;
  brand: string;
  barcodes: string[]; // Primary + multi-barcodes (B-04)
  unit: 'pcs' | 'kg' | 'g' | 'L' | 'ml' | 'pack' | 'box' | 'dozen';
  purchaseUnit?: string; // e.g. "sack (50kg)"
  purchaseToBaseFactor: number; // e.g. 50 for 50kg sack -> base unit kg
  sellFactor?: number; // e.g. 0.5 for 500g retail pack
  isService?: boolean;
  isWeighted: boolean;
  tareWeightKg: number; // Auto-tare deduction (B-07)
  variantGroup?: string;
  variantLabel?: string; // e.g. "400g", "1kg", "Chocolate"
  costCents: number;
  sellingPriceCents: number;
  mrpCents: number;
  wholesalePriceCents?: number;
  minAllowedPriceCents: number; // Margin floor (B-06)
  taxClass: TaxClass;
  taxRate: number; // e.g. 18 or 0
  reorderLevel: number;
  negativeStockPolicy: NegativeStockPolicy;
  trackExpiry: boolean;
  ageRestricted?: boolean;
  minAge?: number;
  bottleDepositCents?: number; // Refundable deposit (B-12)
  isFavorite: boolean;
  emoji: string;
  imageColor: string;
  archived: boolean;
  createdAt: string;
}

export interface StockBatch {
  id: string;
  productId: string;
  branchId: string;
  batchNumber: string;
  expiryDate?: string; // YYYY-MM-DD
  costCents: number;
  mrpCents: number;
  sellingPriceCents: number;
  qtyOnHand: number; // Can be negative on default/active batch if sold without stock
  grnId?: string;
  receivedAt: string;
  clearanceDiscountPercent?: number;
}

export interface StockLedgerEntry {
  id: string;
  productId: string;
  branchId: string;
  batchId?: string;
  type:
    | 'sale'
    | 'return_restock'
    | 'return_waste'
    | 'grn'
    | 'grn_neg_clearance'
    | 'purchase_return'
    | 'adjustment'
    | 'waste'
    | 'transfer_out'
    | 'transfer_in';
  qtyChange: number; // positive or negative
  balanceAfter: number;
  unitCostCents: number;
  referenceType: string;
  referenceId: string;
  referenceNo: string;
  clearedNegativeQty?: number;
  addedAvailableQty?: number;
  reason?: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export interface CogsAdjustment {
  id: string;
  branchId: string;
  productId: string;
  productName: string;
  saleId: string;
  invoiceNo: string;
  saleItemId: string;
  grnId: string;
  grnNumber: string;
  qtyCleared: number;
  provisionalUnitCostCents: number;
  actualUnitCostCents: number;
  cogsDeltaCents: number; // (actual - provisional) * qtyCleared; positive delta increases COGS (reduces profit)
  createdAt: string;
}

export interface Promotion {
  id: string;
  name: string;
  type: 'bogo' | 'mix_match' | 'combo' | 'bulk_tier' | 'coupon' | 'happy_hour' | 'near_expiry';
  active: boolean;
  couponCode?: string;
  productIds?: string[];
  categoryId?: string;
  buyQty?: number;
  getQty?: number;
  minQty?: number;
  discountPercent?: number;
  discountFixedCents?: number;
  overrideUnitPriceCents?: number;
  nearExpiryDays?: number;
  branchIds?: string[]; // empty/undefined = all
  validFrom?: string;
  validTo?: string;
  description: string;
}

export interface CartItem {
  id: string;
  productId: string;
  sku: string;
  name: string;
  nameSi?: string;
  nameTa?: string;
  unit: Product['unit'];
  isWeighted: boolean;
  qty: number; // e.g. 2 or 0.750
  grossWeightKg?: number;
  tareWeightKg?: number;
  batchId?: string;
  batchNumber?: string;
  mrpCents: number;
  unitPriceCents: number;
  unitCostCents: number;
  manualDiscountCents: number;
  manualDiscountPercent: number;
  promoDiscountCents: number;
  promoLabel?: string;
  taxClass: TaxClass;
  taxRate: number;
  taxAmountCents: number;
  lineTotalCents: number;
  bottleDepositCents?: number;
  note?: string;
  willGoNegative?: boolean;
  projectedStockAfter?: number;
  ageVerified?: boolean;
}

export interface HeldCart {
  id: string;
  branchId: string;
  counterId: string;
  label: string;
  ticketCode: string; // Also used for Queue-Buster QR tickets (O-02)
  customerId?: string;
  items: CartItem[];
  billDiscountCents: number;
  billDiscountPercent: number;
  couponCode?: string;
  createdBy: string;
  createdAt: string;
  isQueueBuster?: boolean;
}

export interface SalePayment {
  id: string;
  method: PaymentMethod;
  amountCents: number;
  tenderedCents?: number;
  changeCents?: number;
  reference?: string;
  voucherCode?: string;
  payerLabel?: string; // For split payment by person (C-10)
}

export interface SaleItem {
  id: string;
  productId: string;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  returnedQty: number;
  batchId?: string;
  batchNumber?: string;
  mrpCents: number;
  unitPriceCents: number;
  discountCents: number; // manual + promo
  promoLabel?: string;
  taxClass: TaxClass;
  taxRate: number;
  taxAmountCents: number;
  lineTotalCents: number;
  unitCostCents: number; // Provisional cost at time of sale
  settledUnitCostCents: number; // Updated retroactively on GRN clearance
  negativeQtyDeficit: number; // How many units went negative on this sale
  clearedNegativeQty: number; // How many deficit units have been cleared by GRN
  cogsStatus: 'settled' | 'provisional';
}

export interface Sale {
  id: string;
  invoiceNo: string;
  offlineInvoiceNo?: string;
  branchId: string;
  counterId: string;
  shiftId?: string;
  cashierId: string;
  cashierName: string;
  customerId?: string;
  customerName?: string;
  items: SaleItem[];
  subtotalCents: number;
  itemDiscountTotalCents: number;
  promoDiscountTotalCents: number;
  billDiscountCents: number;
  bottleDepositTotalCents: number;
  taxTotalCents: number;
  grandTotalCents: number;
  totalCostCents: number;
  payments: SalePayment[];
  paidCents: number;
  changeCents: number;
  creditAmountCents: number; // Store Credit / Khata portion
  loyaltyPointsEarned: number;
  loyaltyPointsRedeemed: number;
  couponCode?: string;
  status: 'completed' | 'partially_returned' | 'returned' | 'voided';
  isOfflineCreated: boolean;
  synced: boolean;
  source: 'pos' | 'kiosk' | 'quote' | 'order';
  createdAt: string;
}

export interface ReturnRecord {
  id: string;
  returnNo: string;
  originalSaleId?: string;
  originalInvoiceNo?: string;
  branchId: string;
  shiftId?: string;
  cashierId: string;
  cashierName: string;
  approvedBy?: string;
  customerId?: string;
  items: {
    productId: string;
    name: string;
    qty: number;
    unitPriceCents: number;
    refundCents: number;
    condition: 'good_restock' | 'damaged_waste';
    reason: string;
    batchId?: string;
  }[];
  exchangeItems?: {
    productId: string;
    name: string;
    qty: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }[];
  totalRefundCents: number;
  totalExchangeCents: number;
  netDifferenceCents: number; // positive = customer pays, negative = store refunds
  refundMethod: PaymentMethod;
  voucherCode?: string;
  loyaltyPointsReversed: number;
  createdAt: string;
}

export interface StoreVoucher {
  code: string;
  customerId?: string;
  initialAmountCents: number;
  balanceCents: number;
  sourceReturnNo?: string;
  active: boolean;
  createdAt: string;
  expiresAt?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  birthday?: string;
  taxId?: string;
  group: 'regular' | 'vip' | 'staff' | 'wholesale';
  preferredReceipt: 'print' | 'whatsapp' | 'sms' | 'email';
  loyaltyPoints: number;
  loyaltyPin?: string;
  tier: 'Bronze' | 'Silver' | 'Gold' | 'Platinum';
  creditLimitCents: number;
  creditBalanceCents: number; // Money owed BY customer (receivables)
  lifetimeSpendCents: number;
  visitCount: number;
  createdAt: string;
}

export interface CustomerCreditPayment {
  id: string;
  customerId: string;
  customerName: string;
  branchId: string;
  shiftId?: string;
  amountCents: number;
  method: PaymentMethod;
  reference?: string;
  receivedBy: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  taxId?: string;
  bankDetails?: string;
  creditDays: number; // e.g., 15 or 30
  payableBalanceCents: number;
  creditNoteBalanceCents: number;
  active: boolean;
  createdAt: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  branchId: string;
  supplierId: string;
  supplierName: string;
  status: 'draft' | 'sent' | 'partially_received' | 'completed' | 'cancelled';
  items: {
    productId: string;
    sku: string;
    name: string;
    orderedQty: number;
    receivedQty: number;
    unitCostCents: number;
    lineTotalCents: number;
  }[];
  totalCents: number;
  expectedDate?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface GRNItem {
  id: string;
  productId: string;
  sku: string;
  name: string;
  orderedQty: number;
  receivedQty: number;
  freeBonusQty: number; // G-03
  previousCostCents: number;
  unitCostCents: number;
  newSellingPriceCents: number;
  mrpCents: number;
  batchNumber: string;
  expiryDate?: string;
  taxRate: number;
  lineTotalCents: number;
  costHikePercent?: number;
  returnedQty?: number;
}

export interface GRN {
  id: string;
  grnNumber: string;
  branchId: string;
  poId?: string;
  poNumber?: string;
  supplierId: string;
  supplierName: string;
  supplierInvoiceNo: string;
  supplierInvoiceDate: string;
  dueDate: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  items: GRNItem[];
  subtotalCents: number;
  taxTotalCents: number;
  grandTotalCents: number;
  paidCents: number;
  returnedTotalCents: number;
  paymentStatus: 'unpaid' | 'partially_paid' | 'paid';
  status: 'draft' | 'pending_approval' | 'approved' | 'rejected';
  notes?: string;
  createdBy: string;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
  negativeClearedSummary?: string[];
  cogsAdjustmentsSummary?: string[];
}

export interface PurchaseReturn {
  id: string;
  debitNoteNo: string;
  grnId: string;
  grnNumber: string;
  branchId: string;
  supplierId: string;
  supplierName: string;
  items: {
    productId: string;
    name: string;
    batchNumber: string;
    qty: number;
    unitCostCents: number;
    lineTotalCents: number;
    reason: string;
  }[];
  totalCents: number;
  createdBy: string;
  createdAt: string;
}

export interface SupplierPayment {
  id: string;
  voucherNo: string;
  supplierId: string;
  supplierName: string;
  branchId: string;
  method: 'cash_petty' | 'cash_safe' | 'bank_transfer' | 'cheque';
  amountCents: number;
  reference?: string;
  chequeNo?: string;
  bankName?: string;
  pdcMaturityDate?: string; // Post-dated cheque maturity date (H-02)
  pdcCleared?: boolean;
  allocations: {
    grnId: string;
    grnNumber: string;
    amountCents: number;
  }[];
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface StockTransfer {
  id: string;
  transferNo: string;
  fromBranchId: string;
  toBranchId: string;
  status: 'requested' | 'dispatched' | 'received';
  items: {
    productId: string;
    name: string;
    requestedQty: number;
    dispatchedQty: number;
    receivedQty: number;
    unitCostCents: number;
  }[];
  notes?: string;
  createdBy: string;
  createdAt: string;
  dispatchedAt?: string;
  receivedAt?: string;
}

export interface Quotation {
  id: string;
  quoteNo: string;
  branchId: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  validUntil: string;
  status: 'open' | 'converted' | 'expired';
  items: CartItem[];
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  grandTotalCents: number;
  notes?: string;
  convertedInvoiceNo?: string;
  createdBy: string;
  createdAt: string;
}

export interface GroceryOrder {
  id: string;
  orderNo: string;
  branchId: string;
  channel: 'phone' | 'whatsapp' | 'web_click_collect' | 'in_store';
  fulfillmentType: 'pickup' | 'delivery';
  customerId?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  status: 'new' | 'packing' | 'ready' | 'out_for_delivery' | 'completed' | 'cancelled';
  items: {
    productId: string;
    name: string;
    qty: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }[];
  totalCents: number;
  paid: boolean;
  invoiceNo?: string;
  notes?: string;
  createdAt: string;
}

export interface CashShift {
  id: string;
  branchId: string;
  counterId: string;
  cashierId: string;
  cashierName: string;
  status: 'open' | 'closed';
  openingFloatCents: number;
  cashSalesCents: number;
  cardSalesCents: number;
  digitalSalesCents: number;
  creditSalesCents: number;
  cashRefundsCents: number;
  cashCreditCollectionsCents: number;
  cashInTotalCents: number;
  safeDropsTotalCents: number;
  expectedCashCents: number;
  countedCashCents?: number;
  varianceCents?: number;
  denominations?: Record<string, number>;
  varianceNote?: string;
  voidCount: number;
  noSaleDrawerCount: number;
  openedAt: string;
  closedAt?: string;
}

export interface CashMovement {
  id: string;
  shiftId: string;
  branchId: string;
  type: 'cash_in' | 'safe_drop' | 'no_sale_open';
  amountCents: number;
  reason: string;
  userId: string;
  userName: string;
  createdAt: string;
}

export interface ExpenseIncome {
  id: string;
  branchId: string;
  kind: 'expense' | 'other_income';
  category: string;
  description: string;
  amountCents: number;
  paymentMethod: 'cash' | 'bank_transfer' | 'card';
  date: string; // YYYY-MM-DD
  receiptName?: string;
  receiptDataUrl?: string;
  createdBy: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  branchId: string;
  counterId?: string;
  userId: string;
  userName: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: string;
  newValue?: string;
  severity: 'info' | 'warning' | 'critical';
  createdAt: string;
}

export interface FraudAlert {
  id: string;
  branchId: string;
  rule: string;
  title: string;
  details: string;
  cashierId: string;
  cashierName: string;
  severity: 'warning' | 'critical';
  acknowledged: boolean;
  createdAt: string;
}

export interface RemoteApprovalRequest {
  id: string;
  branchId: string;
  requestedById: string;
  requestedByName: string;
  actionType: 'negative_stock' | 'high_discount' | 'void_item' | 'no_receipt_return' | 'price_override';
  summary: string;
  status: 'pending' | 'approved' | 'denied';
  resolvedBy?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface ScheduledPricePush {
  id: string;
  title: string;
  branchIds: string[]; // ['*'] for all
  effectiveAt: string;
  status: 'scheduled' | 'applied';
  changes: {
    productId: string;
    productName: string;
    oldPriceCents: number;
    newPriceCents: number;
  }[];
  createdBy: string;
  createdAt: string;
}

export interface OfflineSyncItem {
  id: string;
  entityType: 'sale' | 'return' | 'shift' | 'stock';
  entityId: string;
  summary: string;
  status: 'queued' | 'synced';
  createdAt: string;
  syncedAt?: string;
}

export interface CfdBroadcastPayload {
  type: 'cart_update' | 'payment_qr' | 'sale_complete' | 'idle' | 'test_ping';
  branchName: string;
  currencySymbol: string;
  items: {
    name: string;
    qty: number;
    unit: string;
    unitPriceCents: number;
    lineTotalCents: number;
    promoLabel?: string;
    promoDiscountCents: number;
  }[];
  subtotalCents: number;
  savingsCents: number;
  taxCents: number;
  grandTotalCents: number;
  loyaltyPointsEarned: number;
  customerName?: string;
  qrPayload?: string;
  qrLabel?: string;
  changeDueCents?: number;
  lastInvoiceNo?: string;
  receiptQrPayload?: string;
  message?: string;
  timestamp: string;
}
