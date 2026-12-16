import { Prisma, PrismaClient } from '@prisma/client';
import { hashSecret } from '../src/common/crypto';
import { DEFAULT_MODULE_TOGGLES, PRESET_GROCERY_ROLES } from '../src/common/rbac.constants';
import { uuidv7 } from '../src/common/uuidv7';

const prisma = new PrismaClient();

function addDaysDate(days: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

async function main() {
  const slug = 'freshmart-demo';
  console.log(`Seeding FreshMart Commercial POS tenant (${slug})...`);

  // Check if demo tenant already exists (RLS-safe slug lookup)
  const existing = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_lookup_slug', ${slug}, true)`;
    return tx.tenant.findUnique({ where: { slug } });
  });

  if (existing) {
    console.log(`Tenant "${slug}" already exists (id=${existing.id}). Skipping idempotent seed.`);
    return;
  }

  const tenantId = uuidv7();
  const branchMainId = uuidv7();
  const branchCityId = uuidv7();
  const counterMain1Id = uuidv7();
  const counterMain2Id = uuidv7();
  const counterCity1Id = uuidv7();

  const defaultPasswordHash = await hashSecret('FreshMart@2026');
  const pinHashes = {
    owner: await hashSecret('1111'),
    manager: await hashSecret('2222'),
    senior_cashier: await hashSecret('3333'),
    cashier: await hashSecret('4444'),
    inventory_clerk: await hashSecret('5555'),
    accountant: await hashSecret('6666'),
  };

  await prisma.$transaction(async (tx) => {
    // Pin PostgreSQL RLS context to the newly created tenant
    await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;

    // 1. Root Tenant + Subscription + Operational Settings
    await tx.tenant.create({
      data: {
        id: tenantId,
        slug,
        businessName: 'FreshMart Supermarket',
        tagline: 'Fresh Groceries · Fast Checkout',
        template: 'grocery',
        status: 'active',
        currencyCode: 'LKR',
        currencySymbol: 'Rs.',
        decimalPlaces: 2,
        timezone: 'Asia/Colombo',
        taxRegistrationId: 'VAT-114892034-7000',
        phone: '+94 11 234 5678',
        email: 'owner@freshmart.lk',
        address: '142 Galle Road, Colombo 03',
        setupCompleted: true,
      },
    });

    await tx.tenantSubscription.create({
      data: {
        id: uuidv7(),
        tenantId,
        planCode: 'commercial_pro',
        maxBranches: 10,
        maxCounters: 30,
        maxUsers: 100,
        billingCycle: 'yearly',
        status: 'active',
        startsAt: new Date(),
        expiresAt: addDaysDate(365),
      },
    });

    await tx.tenantSettings.create({
      data: {
        tenantId,
        defaultTaxRate: new Prisma.Decimal('18.00'),
        receiptHeader: 'FreshMart Supermarket — Quality Everyday',
        receiptFooter: 'Thank you for shopping with FreshMart! Returns accepted within 7 days with receipt.',
        returnPolicyDays: 7,
        allowNegativeStockDefault: true,
        requireManagerForNegativeStock: true,
        autoApproveOwnerGrn: false,
        blindCashCount: true,
        cashVarianceToleranceCents: 200_00n,
        valuationMethod: 'fifo',
        idleLockMinutes: 15,
        loyaltyEarnPerCents: 100_00n,
        loyaltyRedeemValueCents: 1_00n,
        dailyReportEnabled: true,
        dailyReportTime: '22:00',
        dailyReportChannel: 'both',
        autoBackupEnabled: true,
        fraudMaxVoidsPerShift: 5,
        fraudMaxDiscountPercent: new Prisma.Decimal('15.00'),
        fraudMaxNoSaleDrawerOpens: 3,
        fraudLargeCashRefundCents: 5000_00n,
        fraudCashShortageAlertCents: 500_00n,
        modulesJson: DEFAULT_MODULE_TOGGLES as unknown as Prisma.InputJsonValue,
      },
    });

    // 2. Multi-Branch & Multi-Counter Setup
    await tx.branch.createMany({
      data: [
        {
          id: branchMainId,
          tenantId,
          code: 'BR1',
          name: 'FreshMart - Main Branch (Colombo 03)',
          address: '142 Galle Road, Colombo 03',
          phone: '+94 11 234 5678',
          openingHours: '07:00 AM – 10:30 PM',
          negativeStockPolicy: 'allow',
          active: true,
        },
        {
          id: branchCityId,
          tenantId,
          code: 'BR2',
          name: 'FreshMart - Kandy City Express',
          address: '45 Peradeniya Road, Kandy',
          phone: '+94 81 223 4455',
          openingHours: '07:30 AM – 10:00 PM',
          negativeStockPolicy: 'inherit',
          active: true,
        },
      ],
    });

    await tx.counter.createMany({
      data: [
        {
          id: counterMain1Id,
          tenantId,
          branchId: branchMainId,
          code: 'C1',
          name: 'Counter 1 (Main Lane)',
          invoicePrefix: 'BR1-C1-2026-',
          nextInvoiceSeq: 1n,
          printerWidth: 'w80mm',
          hasScale: true,
          hasCashDrawer: true,
          hasCfd: true,
        },
        {
          id: counterMain2Id,
          tenantId,
          branchId: branchMainId,
          code: 'C2',
          name: 'Counter 2 (Express Lane)',
          invoicePrefix: 'BR1-C2-2026-',
          nextInvoiceSeq: 1n,
          printerWidth: 'w80mm',
          hasScale: false,
          hasCashDrawer: true,
          hasCfd: true,
        },
        {
          id: counterCity1Id,
          tenantId,
          branchId: branchCityId,
          code: 'C1',
          name: 'Kandy Counter 1',
          invoicePrefix: 'BR2-C1-2026-',
          nextInvoiceSeq: 1n,
          printerWidth: 'w80mm',
          hasScale: true,
          hasCashDrawer: true,
          hasCfd: false,
        },
      ],
    });

    // 3. Preset Grocery Roles & Staff Users
    const roleIds: Record<string, string> = {};
    for (const preset of PRESET_GROCERY_ROLES) {
      const id = uuidv7();
      roleIds[preset.code] = id;
      await tx.role.create({
        data: {
          id,
          tenantId,
          code: preset.code,
          name: preset.name,
          isSystem: true,
          permissionsJson: preset.permissions as unknown as Prisma.InputJsonValue,
        },
      });
    }

    const ownerId = uuidv7();
    const staffDefs = [
      { id: ownerId, name: 'Hirushan (Owner)', username: 'owner', email: 'owner@freshmart.lk', role: 'owner', pin: pinHashes.owner, allBranches: true },
      { id: uuidv7(), name: 'Kasun Perera', username: 'manager', email: 'kasun@freshmart.lk', role: 'manager', pin: pinHashes.manager, allBranches: true },
      { id: uuidv7(), name: 'Nimal Silva', username: 'nimal', email: 'nimal@freshmart.lk', role: 'senior_cashier', pin: pinHashes.senior_cashier, allBranches: false },
      { id: uuidv7(), name: 'Dilani Fernando', username: 'dilani', email: 'dilani@freshmart.lk', role: 'cashier', pin: pinHashes.cashier, allBranches: false },
      { id: uuidv7(), name: 'Ruwan Bandara', username: 'ruwan', email: 'ruwan@freshmart.lk', role: 'inventory_clerk', pin: pinHashes.inventory_clerk, allBranches: false },
      { id: uuidv7(), name: 'Amaya Jayawardena', username: 'amaya', email: 'amaya@freshmart.lk', role: 'accountant', pin: pinHashes.accountant, allBranches: true },
    ];

    for (const s of staffDefs) {
      await tx.user.create({
        data: {
          id: s.id,
          tenantId,
          roleId: roleIds[s.role],
          name: s.name,
          username: s.username,
          email: s.email,
          passwordHash: defaultPasswordHash,
          pinHash: s.pin,
          allBranches: s.allBranches,
          active: true,
        },
      });
      if (!s.allBranches) {
        await tx.userBranch.create({
          data: { tenantId, userId: s.id, branchId: branchMainId },
        });
      }
    }

    // 4. Multilingual Grocery Categories
    const catVegId = uuidv7();
    const catDairyId = uuidv7();
    const catGrainsId = uuidv7();
    const catSnacksId = uuidv7();

    await tx.category.createMany({
      data: [
        { id: catVegId, tenantId, name: 'Fresh Vegetables', nameSi: 'නැවුම් එළවළු', nameTa: 'புதிய காய்கறிகள்', icon: 'carrot', color: '#10b981', showInQuickKeys: true, sortOrder: 1 },
        { id: catDairyId, tenantId, name: 'Dairy & Milk', nameSi: 'කිරි නිෂ්පාදන', nameTa: 'பால் பொருட்கள்', icon: 'milk', color: '#0ea5e9', showInQuickKeys: true, sortOrder: 2 },
        { id: catGrainsId, tenantId, name: 'Rice & Loose Grains', nameSi: 'සහල් සහ ධාන්‍ය', nameTa: 'அரிசி & தானியங்கள்', icon: 'wheat', color: '#f59e0b', showInQuickKeys: true, sortOrder: 3 },
        { id: catSnacksId, tenantId, name: 'Biscuits & Snacks', nameSi: 'බිස්කට් සහ කෙටි කෑම', nameTa: 'பிஸ்கட் & தின்பண்டங்கள்', icon: 'cookie', color: '#8b5cf6', showInQuickKeys: false, sortOrder: 4 },
      ],
    });

    // 5. Representative Grocery Products (Weighed, Multi-MRP, Multi-Barcode, Bulk-to-Loose)
    const prodCarrotsId = uuidv7();
    const prodAnchorId = uuidv7();
    const prodSambaId = uuidv7();
    const prodMuncheeId = uuidv7();

    await tx.product.createMany({
      data: [
        {
          id: prodCarrotsId,
          tenantId,
          categoryId: catVegId,
          sku: 'VEG-CAR-001',
          plu: '101',
          name: 'Nuwara Eliya Carrots',
          nameSi: 'කැරට්',
          nameTa: 'கேரட்',
          brand: 'FreshFarm',
          unit: 'kg',
          purchaseUnit: 'crate (20kg)',
          purchaseToBaseFactor: new Prisma.Decimal('20.0000'),
          isWeighted: true,
          tareWeightKg: new Prisma.Decimal('0.015'),
          costCents: 290_00n,
          sellingPriceCents: 380_00n,
          mrpCents: 380_00n,
          minAllowedPriceCents: 320_00n,
          taxClass: 'exempt',
          taxRate: new Prisma.Decimal('0.00'),
          reorderLevel: new Prisma.Decimal('15.000'),
          negativeStockPolicy: 'allow',
          trackExpiry: true,
          isFavorite: true,
          emoji: '🥕',
          imageColor: '#f97316',
        },
        {
          id: prodAnchorId,
          tenantId,
          categoryId: catDairyId,
          sku: 'DRY-ANC-400',
          name: 'Anchor Full Cream Milk Powder 400g',
          nameSi: 'ඇන්කර් කිරිපිටි 400g',
          nameTa: 'ஆங்கர் பால் மா 400g',
          brand: 'Anchor',
          unit: 'pack',
          variantGroup: 'Anchor Milk Powder',
          variantLabel: '400g',
          costCents: 940_00n,
          sellingPriceCents: 1120_00n,
          mrpCents: 1120_00n,
          minAllowedPriceCents: 1000_00n,
          taxClass: 'inclusive',
          taxRate: new Prisma.Decimal('18.00'),
          reorderLevel: new Prisma.Decimal('20.000'),
          negativeStockPolicy: 'inherit',
          trackExpiry: true,
          isFavorite: true,
          emoji: '🥛',
          imageColor: '#0284c7',
        },
        {
          id: prodSambaId,
          tenantId,
          categoryId: catGrainsId,
          sku: 'GRN-SAM-001',
          plu: '201',
          name: 'Keeri Samba Rice (Loose)',
          nameSi: 'කීරි සම්බා සහල්',
          nameTa: 'கீரி சம்பா அரிசி',
          brand: 'Araliya',
          unit: 'kg',
          purchaseUnit: 'sack (50kg)',
          purchaseToBaseFactor: new Prisma.Decimal('50.0000'),
          isWeighted: true,
          tareWeightKg: new Prisma.Decimal('0.010'),
          costCents: 200_00n,
          sellingPriceCents: 250_00n,
          mrpCents: 250_00n,
          minAllowedPriceCents: 220_00n,
          taxClass: 'exempt',
          taxRate: new Prisma.Decimal('0.00'),
          reorderLevel: new Prisma.Decimal('50.000'),
          negativeStockPolicy: 'allow',
          trackExpiry: false,
          isFavorite: true,
          emoji: '🌾',
          imageColor: '#eab308',
        },
        {
          id: prodMuncheeId,
          tenantId,
          categoryId: catSnacksId,
          sku: 'SNK-MUN-100',
          name: 'Munchee Super Cream Cracker 190g',
          nameSi: 'මන්චි ක්‍රීම් ක්‍රැකර්',
          nameTa: 'மன்ச்சி கிரீம் கிராக்கர்',
          brand: 'Munchee',
          unit: 'pack',
          costCents: 175_00n,
          sellingPriceCents: 220_00n,
          mrpCents: 220_00n,
          minAllowedPriceCents: 190_00n,
          taxClass: 'inclusive',
          taxRate: new Prisma.Decimal('18.00'),
          reorderLevel: new Prisma.Decimal('24.000'),
          negativeStockPolicy: 'inherit',
          trackExpiry: true,
          isFavorite: false,
          emoji: '🍪',
          imageColor: '#a855f7',
        },
      ],
    });

    await tx.productBarcode.createMany({
      data: [
        { id: uuidv7(), tenantId, productId: prodAnchorId, barcode: '4791000010015', packQty: new Prisma.Decimal('1.000'), isPrimary: true },
        { id: uuidv7(), tenantId, productId: prodAnchorId, barcode: '4791000010060', packQty: new Prisma.Decimal('6.000'), isPrimary: false },
        { id: uuidv7(), tenantId, productId: prodMuncheeId, barcode: '4792000020012', packQty: new Prisma.Decimal('1.000'), isPrimary: true },
      ],
    });

    // 6. Opening FEFO & Multi-MRP Batches + Matching Append-Only Stock Ledger Entries
    const openingBatches = [
      { id: uuidv7(), productId: prodCarrotsId, batchNumber: 'VEG-2026-01', expiryDate: addDaysDate(5), costCents: 290_00n, mrpCents: 380_00n, sellingPriceCents: 380_00n, qty: '45.000' },
      // Two Multi-MRP batches for Anchor Milk Powder (Old MRP Rs. 1,050 & New MRP Rs. 1,120)
      { id: uuidv7(), productId: prodAnchorId, batchNumber: 'ANC-OLD-MRP', expiryDate: addDaysDate(45), costCents: 890_00n, mrpCents: 1050_00n, sellingPriceCents: 1050_00n, qty: '12.000' },
      { id: uuidv7(), productId: prodAnchorId, batchNumber: 'ANC-NEW-MRP', expiryDate: addDaysDate(120), costCents: 940_00n, mrpCents: 1120_00n, sellingPriceCents: 1120_00n, qty: '24.000' },
      // Zero stock for Samba Rice to showcase Negative Stock -> GRN Auto-Clearance workflow!
      { id: uuidv7(), productId: prodMuncheeId, batchNumber: 'MUN-2026-A1', expiryDate: addDaysDate(90), costCents: 175_00n, mrpCents: 220_00n, sellingPriceCents: 220_00n, qty: '60.000' },
    ];

    const runningProductTotals = new Map<string, number>();
    for (const b of openingBatches) {
      const qtyNum = Number(b.qty);
      const nextBalance = (runningProductTotals.get(b.productId) ?? 0) + qtyNum;
      runningProductTotals.set(b.productId, nextBalance);

      await tx.stockBatch.create({
        data: {
          id: b.id,
          tenantId,
          branchId: branchMainId,
          productId: b.productId,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          costCents: b.costCents,
          mrpCents: b.mrpCents,
          sellingPriceCents: b.sellingPriceCents,
          qtyOnHand: new Prisma.Decimal(b.qty),
        },
      });

      await tx.stockLedgerEntry.create({
        data: {
          id: uuidv7(),
          tenantId,
          branchId: branchMainId,
          productId: b.productId,
          batchId: b.id,
          movementType: 'adjustment',
          qtyChange: new Prisma.Decimal(b.qty),
          balanceAfter: new Prisma.Decimal(nextBalance.toFixed(3)),
          unitCostCents: b.costCents,
          totalCostCents: b.costCents * BigInt(Math.round(qtyNum)),
          referenceType: 'Opening Stock',
          referenceId: b.id,
          referenceNo: `OPEN-${b.batchNumber}`,
          reason: 'Initial commercial store opening balance',
          userId: ownerId,
        },
      });
    }

    // 7. Suppliers, Customers & Sample Auto-Promotions
    await tx.supplier.createMany({
      data: [
        {
          id: uuidv7(),
          tenantId,
          code: 'SUP-001',
          name: 'Fonterra Brands Lanka (Pvt) Ltd',
          contactPerson: 'Suresh Wijesinghe',
          phone: '+94 11 248 8200',
          whatsapp: '+94 77 248 8200',
          email: 'orders@fonterra-demo.lk',
          creditDays: 30,
        },
        {
          id: uuidv7(),
          tenantId,
          code: 'SUP-002',
          name: 'Araliya Rice Mills Distributors',
          contactPerson: 'Chaminda Rathnayake',
          phone: '+94 27 222 3344',
          whatsapp: '+94 71 222 3344',
          creditDays: 15,
        },
      ],
    });

    await tx.customer.createMany({
      data: [
        {
          id: uuidv7(),
          tenantId,
          name: 'Sanduni Wickramasinghe',
          phone: '0771234567',
          email: 'sanduni@example.lk',
          customerGroup: 'vip',
          preferredReceipt: 'whatsapp',
          loyaltyPoints: 0n,
          tier: 'Silver',
          creditLimitCents: 25000_00n,
        },
        {
          id: uuidv7(),
          tenantId,
          name: 'Colombo Spice Cafe (B2B)',
          phone: '0719876543',
          customerGroup: 'wholesale',
          preferredReceipt: 'email',
          loyaltyPoints: 0n,
          tier: 'Gold',
          creditLimitCents: 150000_00n,
        },
      ],
    });

    const promoBogoId = uuidv7();
    await tx.promotion.create({
      data: {
        id: promoBogoId,
        tenantId,
        name: 'Munchee Buy 2 Get 1 Free',
        type: 'bogo',
        active: true,
        buyQty: 2,
        getQty: 1,
        description: 'Buy 2 Munchee Super Cream Crackers and get 1 free automatically at checkout.',
      },
    });
    await tx.promotionProduct.create({
      data: { tenantId, promotionId: promoBogoId, productId: prodMuncheeId },
    });

    await tx.promotion.create({
      data: {
        id: uuidv7(),
        tenantId,
        name: 'FreshMart Welcome 10% Coupon',
        type: 'coupon',
        active: true,
        couponCode: 'FRESH10',
        discountPercent: new Prisma.Decimal('10.00'),
        description: '10% bill discount with coupon code FRESH10.',
      },
    });

    await tx.auditLog.create({
      data: {
        id: uuidv7(),
        tenantId,
        branchId: branchMainId,
        userId: ownerId,
        action: 'TENANT_SEEDED',
        entityType: 'Tenant',
        entityId: tenantId,
        newValueJson: { slug, businessName: 'FreshMart Supermarket' },
        severity: 'info',
      },
    });
  });

  console.log(`Seed complete! Tenant ID: ${tenantId}`);
  console.log('Demo Login: slug="freshmart-demo" | username="owner" | password="FreshMart@2026" | PIN="1111"');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
