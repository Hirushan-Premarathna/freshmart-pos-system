// Offline-First ACID IndexedDB Database using Dexie (M-04, §7.2)

import Dexie, { type Table } from 'dexie';
import type {
  AttendanceRecord,
  AuditLogEntry,
  Branch,
  BusinessSettings,
  CashMovement,
  CashShift,
  Category,
  CogsAdjustment,
  Counter,
  Customer,
  CustomerCreditPayment,
  ExpenseIncome,
  FraudAlert,
  GRN,
  GroceryOrder,
  HeldCart,
  OfflineSyncItem,
  Product,
  Promotion,
  PurchaseOrder,
  PurchaseReturn,
  Quotation,
  RemoteApprovalRequest,
  ReturnRecord,
  Sale,
  ScheduledPricePush,
  StockBatch,
  StockLedgerEntry,
  StockTransfer,
  StoreVoucher,
  Supplier,
  SupplierPayment,
  User,
} from '../types/pos';

export class FreshMartPosDB extends Dexie {
  settings!: Table<BusinessSettings, string>;
  branches!: Table<Branch, string>;
  counters!: Table<Counter, string>;
  users!: Table<User, string>;
  attendance!: Table<AttendanceRecord, string>;
  categories!: Table<Category, string>;
  products!: Table<Product, string>;
  batches!: Table<StockBatch, string>;
  stockLedger!: Table<StockLedgerEntry, string>;
  cogsAdjustments!: Table<CogsAdjustment, string>;
  promotions!: Table<Promotion, string>;
  heldCarts!: Table<HeldCart, string>;
  sales!: Table<Sale, string>;
  returns!: Table<ReturnRecord, string>;
  vouchers!: Table<StoreVoucher, string>;
  customers!: Table<Customer, string>;
  customerCreditPayments!: Table<CustomerCreditPayment, string>;
  suppliers!: Table<Supplier, string>;
  purchaseOrders!: Table<PurchaseOrder, string>;
  grns!: Table<GRN, string>;
  purchaseReturns!: Table<PurchaseReturn, string>;
  supplierPayments!: Table<SupplierPayment, string>;
  stockTransfers!: Table<StockTransfer, string>;
  quotations!: Table<Quotation, string>;
  orders!: Table<GroceryOrder, string>;
  cashShifts!: Table<CashShift, string>;
  cashMovements!: Table<CashMovement, string>;
  expensesIncome!: Table<ExpenseIncome, string>;
  auditLogs!: Table<AuditLogEntry, string>;
  fraudAlerts!: Table<FraudAlert, string>;
  remoteApprovals!: Table<RemoteApprovalRequest, string>;
  scheduledPricePushes!: Table<ScheduledPricePush, string>;
  offlineSyncQueue!: Table<OfflineSyncItem, string>;

  constructor() {
    super('FreshMartPosV2DB');
    this.version(1).stores({
      settings: 'id',
      branches: 'id, code',
      counters: 'id, branchId, code',
      users: 'id, username, role',
      attendance: 'id, userId, branchId, clockInAt',
      categories: 'id, sortOrder',
      products: 'id, sku, plu, categoryId, *barcodes, archived',
      batches: 'id, productId, branchId, [productId+branchId], expiryDate',
      stockLedger: 'id, productId, branchId, type, createdAt',
      cogsAdjustments: 'id, branchId, productId, grnId, saleId, createdAt',
      promotions: 'id, type, active, couponCode',
      heldCarts: 'id, branchId, ticketCode, createdAt',
      sales: 'id, invoiceNo, branchId, shiftId, cashierId, customerId, createdAt, synced',
      returns: 'id, returnNo, originalSaleId, branchId, createdAt',
      vouchers: 'code, customerId, active',
      customers: 'id, phone, name, group',
      customerCreditPayments: 'id, customerId, branchId, createdAt',
      suppliers: 'id, name, active',
      purchaseOrders: 'id, poNumber, branchId, supplierId, status, createdAt',
      grns: 'id, grnNumber, branchId, supplierId, status, paymentStatus, dueDate, createdAt',
      purchaseReturns: 'id, debitNoteNo, grnId, supplierId, createdAt',
      supplierPayments: 'id, voucherNo, supplierId, branchId, pdcMaturityDate, createdAt',
      stockTransfers: 'id, transferNo, fromBranchId, toBranchId, status, createdAt',
      quotations: 'id, quoteNo, branchId, status, createdAt',
      orders: 'id, orderNo, branchId, status, channel, createdAt',
      cashShifts: 'id, branchId, counterId, cashierId, status, openedAt',
      cashMovements: 'id, shiftId, branchId, type, createdAt',
      expensesIncome: 'id, branchId, kind, category, date',
      auditLogs: 'id, branchId, userId, action, severity, createdAt',
      fraudAlerts: 'id, branchId, acknowledged, severity, createdAt',
      remoteApprovals: 'id, branchId, status, createdAt',
      scheduledPricePushes: 'id, status, effectiveAt',
      offlineSyncQueue: 'id, status, createdAt',
    });
    this.version(2).stores({
      purchaseReturns: 'id, debitNoteNo, grnId, branchId, supplierId, createdAt',
    });
  }
}

export const db = new FreshMartPosDB();

export async function exportFullDatabaseJson(): Promise<string> {
  const data: Record<string, unknown[]> = {};
  for (const table of db.tables) {
    data[table.name] = await table.toArray();
  }
  return JSON.stringify(
    {
      format: 'freshmart-pos-backup-v2',
      exportedAt: new Date().toISOString(),
      tables: data,
    },
    null,
    2
  );
}

export async function restoreFullDatabaseJson(jsonText: string): Promise<void> {
  const parsed = JSON.parse(jsonText) as { format?: string; tables?: Record<string, unknown[]> };
  if (!parsed.tables || typeof parsed.tables !== 'object') {
    throw new Error('Invalid backup file format.');
  }
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      await table.clear();
      const rows = parsed.tables?.[table.name];
      if (Array.isArray(rows) && rows.length > 0) {
        await table.bulkPut(rows);
      }
    }
  });
}
