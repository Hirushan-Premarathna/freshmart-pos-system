import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Archive,
  Barcode,
  Check,
  Clock,
  CreditCard,
  Delete,
  ExternalLink,
  History,
  Minus,
  PauseCircle,
  Pencil,
  Percent,
  PlayCircle,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { posAudio } from '../../lib/audio';
import {
  findProductByScalePlu,
  generateTenDigitScaleBarcode,
  generateWeightScaleBarcode,
  normalizePlu,
  parseQuantityMultiplierInput,
  parseScaleBarcode,
} from '../../lib/barcode';
import { broadcastToCfd } from '../../lib/cfdChannel';
import { getLocalizedProductName, t } from '../../lib/i18n';
import { formatMoney, formatQty, multiplyPriceByQty, toCents, uid } from '../../lib/money';
import { evaluateCartWithPromotions } from '../../lib/promotions';
import {
  completeSaleTransaction,
  logAudit,
  recordCashMovementTransaction,
  resolveNegativeStockAllowed,
  summarizeProductStock,
  type ProductStockSummary,
} from '../../services/posEngine';
import type {
  CartItem,
  Customer,
  HeldCart,
  Product,
  Sale,
  SalePayment,
  StockBatch,
} from '../../types/pos';
import { ManagerPinModal } from '../common/ManagerPinModal';
import { ThermalReceiptModal } from '../common/ThermalReceiptModal';
import { PaymentModal } from './PaymentModal';
import {
  QuickItemEditModal,
  type QuickItemEditConfirmPayload,
} from './QuickItemEditModal';

export const CheckoutScreen: React.FC = () => {
  const {
    settings,
    branches,
    users,
    activeBranch,
    activeCounter,
    activeUser,
    language,
    isOfflineMode,
    pushToast,
    setActiveSection,
    pendingCheckoutLoad,
    consumePendingCheckoutLoad,
  } = usePos();

  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []) ?? [];
  const products = useLiveQuery(() => db.products.filter((p) => !p.archived).toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const promotions = useLiveQuery(() => db.promotions.toArray(), []) ?? [];
  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? [];
  const heldCarts =
    useLiveQuery(
      () =>
        activeBranch
          ? db.heldCarts.where('branchId').equals(activeBranch.id).reverse().sortBy('createdAt')
          : [],
      [activeBranch?.id]
    ) ?? [];
  const latestSale = useLiveQuery(
    async (): Promise<Sale | undefined> => {
      if (!activeBranch) return undefined;
      const arr = await db.sales
        .where('branchId')
        .equals(activeBranch.id)
        .reverse()
        .sortBy('createdAt');
      return arr[0];
    },
    [activeBranch?.id]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string>('favorites');
  const [multiplierQty, setMultiplierQty] = useState<number>(1);
  const [rawCartItems, setRawCartItems] = useState<CartItem[]>([]);
  const [selectedCartItemId, setSelectedCartItemId] = useState<string | null>(null);
  const [lastScannedId, setLastScannedId] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<CartItem[] | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | undefined>(undefined);
  const [billDiscountPercent, setBillDiscountPercent] = useState<number>(0);
  const [billDiscountFixedCents, setBillDiscountFixedCents] = useState<number>(0);
  const [couponCode, setCouponCode] = useState<string>('');
  const [checkoutSource, setCheckoutSource] = useState<Sale['source']>('pos');
  const [sourceRefId, setSourceRefId] = useState<string | undefined>(undefined);

  // Modals & Popups
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [multiMrpPicker, setMultiMrpPicker] = useState<{
    product: Product;
    batches: StockBatch[];
    qty: number;
    fromScaleBarcode?: boolean;
  } | null>(null);
  const [ageVerifyPrompt, setAgeVerifyPrompt] = useState<{
    product: Product;
    qty: number;
    batch?: StockBatch;
    fromScaleBarcode?: boolean;
  } | null>(null);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [holdLabelInput, setHoldLabelInput] = useState('');
  const [showHoldPrompt, setShowHoldPrompt] = useState(false);
  const [showPriceCheckModal, setShowPriceCheckModal] = useState(false);
  const [priceCheckQuery, setPriceCheckQuery] = useState('');
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [discInputPct, setDiscInputPct] = useState('0');
  const [discInputFixed, setDiscInputFixed] = useState('0');
  const [managerPrompt, setManagerPrompt] = useState<{
    title: string;
    description: string;
    actionType: 'negative_stock' | 'high_discount' | 'void_item' | 'price_override';
    onApprove: (approver: string) => void;
  } | null>(null);
  const [unknownBarcodeBanner, setUnknownBarcodeBanner] = useState<string | null>(null);
  const [quickEditPromptEnabled, setQuickEditPromptEnabled] = useState<boolean>(true);
  const [quickEditItem, setQuickEditItem] = useState<{
    mode: 'add' | 'edit';
    cartItemId?: string;
    product: Product;
    initialQty: number;
    initialUnitPriceCents?: number;
    initialBatch?: StockBatch;
    stockSummary: ProductStockSummary;
    skipAgeCheck?: boolean;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const scanBufferRef = useRef<{ chars: string; lastTime: number }>({ chars: '', lastTime: 0 });
  const prevPromoCountRef = useRef<number>(0);

  const sym = settings?.currencySymbol ?? 'Rs.';
  const branchId = activeBranch?.id ?? 'br_main';
  const counterId = activeCounter?.id ?? 'cnt_main_1';
  const isOwnerOrManager = activeUser?.role === 'owner' || activeUser?.role === 'manager';

  useEffect(() => {
    if (!isOwnerOrManager) {
      setQuickEditItem(null);
    }
  }, [isOwnerOrManager]);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const batchesById = useMemo(() => new Map(batches.map((b) => [b.id, b])), [batches]);
  const activeCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId),
    [customers, selectedCustomerId]
  );

  // Consume external loads (e.g. Convert Quote to Invoice C-14, Load Order C-15, Queue-Buster O-02)
  useEffect(() => {
    if (pendingCheckoutLoad) {
      const data = consumePendingCheckoutLoad();
      if (data) {
        setRawCartItems(data.items);
        setSelectedCustomerId(data.customerId);
        setBillDiscountCentsFromLoad(data.billDiscountCents ?? 0);
        setBillDiscountPercent(data.billDiscountPercent ?? 0);
        setCouponCode(data.couponCode ?? '');
        setCheckoutSource(data.source ?? 'pos');
        setSourceRefId(data.sourceRefId);
        pushToast({
          type: 'info',
          message: data.label ?? 'Loaded items into Checkout cart.',
        });
      }
    }
  }, [pendingCheckoutLoad, consumePendingCheckoutLoad, pushToast]);

  const setBillDiscountCentsFromLoad = (cents: number) => setBillDiscountFixedCents(cents);

  // Evaluate Cart with Live Promotions Engine (C-04)
  const evaluated = useMemo(() => {
    return evaluateCartWithPromotions({
      rawItems: rawCartItems,
      promotions,
      productsById,
      batchesById,
      branchId,
      promotionsEnabled: settings?.modules.promotions ?? true,
      bottleDepositsEnabled: settings?.modules.bottleDeposits ?? true,
      billDiscountPercent,
      billDiscountFixedCents,
      couponCode,
    });
  }, [
    rawCartItems,
    promotions,
    productsById,
    batchesById,
    branchId,
    settings?.modules.promotions,
    settings?.modules.bottleDeposits,
    billDiscountPercent,
    billDiscountFixedCents,
    couponCode,
  ]);

  // Audio chime when new auto-promo activates (§3.3)
  useEffect(() => {
    if (evaluated.appliedPromos.length > prevPromoCountRef.current) {
      posAudio.playPromo();
    }
    prevPromoCountRef.current = evaluated.appliedPromos.length;
  }, [evaluated.appliedPromos.length]);

  // Live broadcast cart to Customer-Facing Display (C-16)
  useEffect(() => {
    if (!activeBranch || !settings) return;
    const totalSavings =
      evaluated.itemDiscountTotalCents +
      evaluated.promoDiscountTotalCents +
      evaluated.billDiscountCents;
    const loyaltyEarn =
      settings.modules.loyalty && settings.loyaltyEarnPerCents > 0
        ? Math.floor(evaluated.grandTotalCents / settings.loyaltyEarnPerCents)
        : 0;

    broadcastToCfd({
      type: evaluated.items.length > 0 ? 'cart_update' : 'idle',
      branchName: activeBranch.name,
      currencySymbol: sym,
      items: evaluated.items.map((it) => ({
        name: getLocalizedProductName(it, language),
        qty: it.qty,
        unit: it.unit,
        unitPriceCents: it.unitPriceCents,
        lineTotalCents: it.lineTotalCents,
        promoLabel: it.promoLabel,
        promoDiscountCents: it.promoDiscountCents,
      })),
      subtotalCents: evaluated.subtotalCents,
      savingsCents: totalSavings,
      taxCents: evaluated.taxTotalCents,
      grandTotalCents: evaluated.grandTotalCents,
      loyaltyPointsEarned: loyaltyEarn,
      customerName: activeCustomer?.name,
      timestamp: new Date().toISOString(),
    });
  }, [evaluated, activeBranch, settings, sym, language, activeCustomer]);

  // Core Add-to-Cart Routine (handles Expired block, Age Verify, Owner/Manager Quick Edit, Multi-MRP, Negative Stock!)
  const commitAddItem = useCallback(
    (
      product: Product,
      qtyToAdd: number,
      chosenBatch?: StockBatch,
      skipAgeCheck = false,
      skipNegPermCheck = false,
      overrideUnitPriceCents?: number,
      skipQuickEdit = false,
      fromScaleBarcode = false
    ) => {
      if (!settings || !activeUser) return;
      const summary = summarizeProductStock(batches, product.id, branchId);

      // 1. Block completely if only expired stock exists & negative stock not allowed (F-09)
      if (summary.sellableStock <= 0 && summary.expiredStock > 0 && !resolveNegativeStockAllowed(settings, activeBranch, product)) {
        posAudio.playWarning();
        pushToast({
          type: 'error',
          message: `EXPIRED BATCH BLOCKED: ${product.name} has expired stock on shelf and negative sales are blocked.`,
        });
        return;
      }

      // 2. Age Verification Flag (B-12)
      if (settings.modules.ageVerification && product.ageRestricted && !skipAgeCheck) {
        setAgeVerifyPrompt({ product, qty: qtyToAdd, batch: chosenBatch, fromScaleBarcode });
        return;
      }

      // 3. Owner / Manager Pre-Add Quick Price & Quantity Editor Popup (skipped for exact scale barcodes)
      if (isOwnerOrManager && quickEditPromptEnabled && !skipQuickEdit && !fromScaleBarcode) {
        setQuickEditItem({
          mode: 'add',
          product,
          initialQty: qtyToAdd,
          initialUnitPriceCents: overrideUnitPriceCents,
          initialBatch: chosenBatch ?? summary.sellableBatches[0],
          stockSummary: summary,
          skipAgeCheck,
        });
        return;
      }

      // 4. Multi-MRP Picker (B-09) if >1 active selling price batch and not yet selected
      if (!chosenBatch && summary.distinctPriceBatches.length > 1) {
        setMultiMrpPicker({
          product,
          batches: summary.distinctPriceBatches,
          qty: qtyToAdd,
          fromScaleBarcode,
        });
        return;
      }

      const isScaleLine = fromScaleBarcode || product.isWeighted;
      const allowDecimalQty = isScaleLine || product.unit === 'kg' || product.unit === 'L';
      const finalQty = allowDecimalQty ? Math.round(qtyToAdd * 1000) / 1000 : Math.max(1, Math.round(qtyToAdd));

      // 5. Negative Stock Policy & Role Check (Module I: I-01 to I-04)
      const existingInCartQty = rawCartItems
        .filter((i) => i.productId === product.id)
        .reduce((s, i) => s + i.qty, 0);
      const projectedStockAfter =
        Math.round((summary.totalStock - existingInCartQty - finalQty) * 1000) / 1000;
      const willGoNegative = !product.isService && projectedStockAfter < 0;

      if (willGoNegative) {
        const negAllowed = resolveNegativeStockAllowed(settings, activeBranch, product);
        if (!negAllowed) {
          posAudio.playWarning();
          pushToast({
            type: 'error',
            message: `Out of Stock: "${product.name}" (Stock: ${summary.totalStock}). Selling without stock is disabled for this item.`,
          });
          return;
        }
        if (
          settings.requireManagerForNegativeStock &&
          !activeUser.permissions.canSellNegativeStock &&
          !skipNegPermCheck
        ) {
          posAudio.playWarning();
          setManagerPrompt({
            title: 'Negative Stock Sale Override',
            description: `Selling ${finalQty} ${product.unit} of "${product.name}" will set branch stock to ${projectedStockAfter}. Manager PIN or Remote Approval required.`,
            actionType: 'negative_stock',
            onApprove: (approver) => {
              setManagerPrompt(null);
              pushToast({ type: 'info', message: `Negative stock approved by ${approver}.` });
              commitAddItem(
                product,
                qtyToAdd,
                chosenBatch,
                true,
                true,
                overrideUnitPriceCents,
                true,
                fromScaleBarcode
              );
            },
          });
          return;
        }
        posAudio.playWarning();
        pushToast({
          type: 'warning',
          message: `⚠ Out of Stock in System: "${product.name}" will go to ${projectedStockAfter} ${product.unit} (tracked for GRN clearance).`,
        });
      }

      const activeBatch = chosenBatch ?? summary.sellableBatches[0];
      const defaultUnitPriceCents = activeBatch?.sellingPriceCents ?? product.sellingPriceCents;
      const unitPriceCents =
        overrideUnitPriceCents !== undefined ? overrideUnitPriceCents : defaultUnitPriceCents;
      const mrpCents = activeBatch?.mrpCents ?? product.mrpCents;
      const unitCostCents = activeBatch?.costCents ?? product.costCents;

      if (overrideUnitPriceCents !== undefined && overrideUnitPriceCents !== defaultUnitPriceCents) {
        void logAudit({
          branchId,
          counterId,
          userId: activeUser.id,
          userName: activeUser.name,
          action: 'PRICE_OVERRIDE',
          entityType: 'sale_item',
          entityId: product.id,
          oldValue: formatMoney(defaultUnitPriceCents, sym),
          newValue: `${formatMoney(unitPriceCents, sym)} (Qty: ${finalQty} ${product.unit})`,
          severity: unitPriceCents < unitCostCents ? 'warning' : 'info',
        });
      }

      setUndoSnapshot(rawCartItems);

      setRawCartItems((prev) => {
        const existingIdx = prev.findIndex(
          (line) =>
            line.productId === product.id &&
            line.batchId === activeBatch?.id &&
            line.unitPriceCents === unitPriceCents &&
            !isScaleLine
        );
        if (existingIdx >= 0) {
          posAudio.playIncrement();
          const next = [...prev];
          const updated = {
            ...next[existingIdx],
            qty: Math.round((next[existingIdx].qty + finalQty) * 1000) / 1000,
            willGoNegative,
            projectedStockAfter,
          };
          next[existingIdx] = updated;
          setSelectedCartItemId(updated.id);
          setLastScannedId(updated.id);
          return next;
        }

        if (!willGoNegative) posAudio.playScan();
        const newItem: CartItem = {
          id: uid('ci'),
          productId: product.id,
          sku: product.sku,
          name: product.name,
          nameSi: product.nameSi,
          nameTa: product.nameTa,
          unit: fromScaleBarcode && product.unit === 'pcs' ? 'kg' : product.unit,
          isWeighted: isScaleLine,
          qty: finalQty,
          batchId: activeBatch?.id,
          batchNumber: activeBatch?.batchNumber,
          mrpCents,
          unitPriceCents,
          unitCostCents,
          manualDiscountCents: 0,
          manualDiscountPercent: 0,
          promoDiscountCents: 0,
          taxClass: product.taxClass,
          taxRate: activeBranch?.taxRateOverride ?? product.taxRate,
          taxAmountCents: 0,
          lineTotalCents: multiplyPriceByQty(unitPriceCents, finalQty),
          bottleDepositCents: product.bottleDepositCents,
          willGoNegative,
          projectedStockAfter,
          ageVerified: skipAgeCheck,
        };
        setSelectedCartItemId(newItem.id);
        setLastScannedId(newItem.id);
        return [newItem, ...prev];
      });

      setMultiplierQty(1);
      setUnknownBarcodeBanner(null);
    },
    [
      settings,
      activeUser,
      batches,
      branchId,
      counterId,
      sym,
      activeBranch,
      isOwnerOrManager,
      quickEditPromptEnabled,
      rawCartItems,
      pushToast,
    ]
  );

  // Open Quick Edit Modal for an existing bill item (Owner / Manager)
  const openEditBillItem = useCallback(
    (item: CartItem) => {
      if (!isOwnerOrManager) return;
      const prod = productsById.get(item.productId);
      if (!prod) return;
      const summary = summarizeProductStock(batches, prod.id, branchId);
      const currentBatch = item.batchId ? batchesById.get(item.batchId) : summary.sellableBatches[0];
      setQuickEditItem({
        mode: 'edit',
        cartItemId: item.id,
        product: prod,
        initialQty: item.qty,
        initialUnitPriceCents: item.unitPriceCents,
        initialBatch: currentBatch,
        stockSummary: summary,
        skipAgeCheck: true,
      });
    },
    [isOwnerOrManager, productsById, batches, branchId, batchesById]
  );

  // Confirm Owner / Manager Quick Price & Quantity Modal
  const handleQuickEditConfirm = useCallback(
    async (payload: QuickItemEditConfirmPayload) => {
      if (!quickEditItem || !activeUser || !settings) return;
      const target = quickEditItem;
      setQuickEditItem(null);

      // Optional: persist updated default selling price to product catalog / active batch
      if (payload.saveToCatalog) {
        const oldPriceCents = payload.batch?.sellingPriceCents ?? target.product.sellingPriceCents;
        await db.products.update(target.product.id, {
          sellingPriceCents: payload.unitPriceCents,
        });
        if (payload.batch) {
          await db.batches.update(payload.batch.id, {
            sellingPriceCents: payload.unitPriceCents,
          });
        }
        await logAudit({
          branchId,
          counterId,
          userId: activeUser.id,
          userName: activeUser.name,
          action: 'CATALOG_PRICE_UPDATE',
          entityType: 'product',
          entityId: target.product.id,
          oldValue: formatMoney(oldPriceCents, sym),
          newValue: formatMoney(payload.unitPriceCents, sym),
          severity: 'info',
        });
        pushToast({
          type: 'success',
          message: `Updated catalog price of "${target.product.name}" to ${formatMoney(payload.unitPriceCents, sym)}.`,
        });
      }

      if (target.mode === 'add') {
        commitAddItem(
          target.product,
          payload.qty,
          payload.batch,
          Boolean(target.skipAgeCheck),
          false,
          payload.unitPriceCents,
          true
        );
        window.setTimeout(() => searchInputRef.current?.focus(), 30);
        return;
      }

      // Edit existing cart line item
      if (target.mode === 'edit' && target.cartItemId) {
        const summary = summarizeProductStock(batches, target.product.id, branchId);
        const otherInCartQty = rawCartItems
          .filter((i) => i.productId === target.product.id && i.id !== target.cartItemId)
          .reduce((s, i) => s + i.qty, 0);
        const projectedStockAfter =
          Math.round((summary.totalStock - otherInCartQty - payload.qty) * 1000) / 1000;
        const willGoNegative = !target.product.isService && projectedStockAfter < 0;

        if (willGoNegative && !resolveNegativeStockAllowed(settings, activeBranch, target.product)) {
          posAudio.playWarning();
          pushToast({
            type: 'error',
            message: `Out of Stock: "${target.product.name}" (Stock: ${summary.totalStock}). Selling without stock is disabled for this item.`,
          });
          return;
        }

        const oldLine = rawCartItems.find((i) => i.id === target.cartItemId);
        if (oldLine && oldLine.unitPriceCents !== payload.unitPriceCents) {
          void logAudit({
            branchId,
            counterId,
            userId: activeUser.id,
            userName: activeUser.name,
            action: 'PRICE_OVERRIDE',
            entityType: 'sale_item',
            entityId: target.product.id,
            oldValue: formatMoney(oldLine.unitPriceCents, sym),
            newValue: `${formatMoney(payload.unitPriceCents, sym)} (Qty: ${payload.qty} ${target.product.unit})`,
            severity:
              payload.unitPriceCents < (payload.batch?.costCents ?? target.product.costCents)
                ? 'warning'
                : 'info',
          });
        }

        setUndoSnapshot(rawCartItems);
        setRawCartItems((prev) =>
          prev.map((line) => {
            if (line.id !== target.cartItemId) return line;
            return {
              ...line,
              qty: payload.qty,
              batchId: payload.batch?.id ?? line.batchId,
              batchNumber: payload.batch?.batchNumber ?? line.batchNumber,
              mrpCents: payload.batch?.mrpCents ?? line.mrpCents,
              unitCostCents: payload.batch?.costCents ?? line.unitCostCents,
              unitPriceCents: payload.unitPriceCents,
              lineTotalCents: multiplyPriceByQty(payload.unitPriceCents, payload.qty),
              willGoNegative,
              projectedStockAfter,
            };
          })
        );
        posAudio.playIncrement();
        pushToast({
          type: 'info',
          message: `Updated ${target.product.name}: ${payload.qty} ${target.product.unit} × ${formatMoney(payload.unitPriceCents, sym)}`,
        });
        window.setTimeout(() => searchInputRef.current?.focus(), 30);
      }
    },
    [
      quickEditItem,
      activeUser,
      settings,
      branchId,
      counterId,
      sym,
      batches,
      rawCartItems,
      activeBranch,
      commitAddItem,
      pushToast,
    ]
  );

  // Smart Scan / Barcode / Queue-Buster Ticket / Weight-Barcode Resolver (C-01, C-02, O-02)
  const handleBarcodeOrQuerySubmit = useCallback(
    async (rawInput: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed) return;

      // 1. Check Queue-Buster / Held Ticket Code (e.g., QBUST-1234 or HOLD-1234)
      if (/^(QBUST|HOLD)-/i.test(trimmed)) {
        const ticket = await db.heldCarts
          .where('ticketCode')
          .equalsIgnoreCase(trimmed.toUpperCase())
          .first();
        if (ticket) {
          setRawCartItems(ticket.items);
          setSelectedCustomerId(ticket.customerId);
          setBillDiscountFixedCents(ticket.billDiscountCents);
          setBillDiscountPercent(ticket.billDiscountPercent);
          setCouponCode(ticket.couponCode ?? '');
          await db.heldCarts.delete(ticket.id);
          posAudio.playPromo();
          pushToast({
            type: 'success',
            message: `Loaded Queue-Buster / Held Basket "${ticket.label}" (${ticket.items.length} items)!`,
          });
          setSearchQuery('');
          return;
        }
      }

      // 2. Parse Qty*Code multiplier (e.g., "6*4791000010015" or "6*101")
      const { qty: parsedMult, query } = parseQuantityMultiplierInput(trimmed);
      const effectiveQty = parsedMult > 1 ? parsedMult : multiplierQty;

      // 3. Check 10-Digit Weighing Scale Barcode ([PPPPP][WWWWW]) & EAN-13 Scale Barcode (C-02, N-05)
      const scaleParsed = parseScaleBarcode(query);
      if (scaleParsed.isWeightBarcode) {
        const prod = findProductByScalePlu(products, scaleParsed.plu);
        if (prod) {
          const weightQty =
            scaleParsed.weightKg ??
            (scaleParsed.embeddedPriceCents && prod.sellingPriceCents > 0
              ? Math.round((scaleParsed.embeddedPriceCents / prod.sellingPriceCents) * 1000) / 1000
              : 1);
          commitAddItem(prod, weightQty, undefined, false, false, undefined, true, true);
          const displayUnit = prod.unit === 'pcs' ? 'kg' : prod.unit;
          pushToast({
            type: 'success',
            message: `Scale Item Added: ${prod.name} (PLU #${scaleParsed.plu}) — ${weightQty.toFixed(3)} ${displayUnit}`,
          });
          setSearchQuery('');
          return;
        }
        if (scaleParsed.format === '10digit') {
          posAudio.playWarning();
          pushToast({
            type: 'error',
            message: `Scale barcode "${query}" decoded PLU #${scaleParsed.plu} (${(scaleParsed.weightKg ?? 0).toFixed(3)} kg), but no weighing item has PLU #${scaleParsed.plu} in Catalog.`,
          });
          setUnknownBarcodeBanner(`PLU #${scaleParsed.plu} (${query})`);
          setSearchQuery('');
          return;
        }
      }

      // 4. Exact Barcode / Multi-Barcode / SKU / PLU match
      const qLower = query.toLowerCase();
      const qNormPlu = normalizePlu(query);
      const exact = products.find(
        (p) =>
          p.barcodes.some((bc) => bc.toLowerCase() === qLower) ||
          p.sku.toLowerCase() === qLower ||
          (p.plu && (p.plu.toLowerCase() === qLower || normalizePlu(p.plu) === qNormPlu))
      );
      if (exact) {
        commitAddItem(exact, effectiveQty);
        setSearchQuery('');
        return;
      }

      // 5. Fuzzy single match if user hits Enter on search text (e.g. "anc 400")
      const tokens = qLower.split(/\s+/).filter(Boolean);
      const fuzzyMatches = products.filter((p) => {
        const hay = `${p.name} ${p.nameSi ?? ''} ${p.nameTa ?? ''} ${p.brand} ${p.sku} ${p.plu ?? ''} ${p.barcodes.join(' ')}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      });

      if (fuzzyMatches.length === 1) {
        commitAddItem(fuzzyMatches[0], effectiveQty);
        setSearchQuery('');
        return;
      }

      if (fuzzyMatches.length === 0) {
        posAudio.playWarning();
        setUnknownBarcodeBanner(trimmed);
      }
    },
    [multiplierQty, products, commitAddItem, pushToast]
  );

  // Instant Fuzzy Filtered Product Grid (<150ms, C-01)
  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const { query } = parseQuantityMultiplierInput(q);
      const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
      return products.filter((p) => {
        const hay = `${p.name} ${p.nameSi ?? ''} ${p.nameTa ?? ''} ${p.brand} ${p.sku} ${p.plu ?? ''} ${p.barcodes.join(' ')}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      });
    }
    if (activeCategoryId === 'favorites') return products.filter((p) => p.isFavorite);
    if (activeCategoryId === 'all') return products;
    return products.filter((p) => p.categoryId === activeCategoryId);
  }, [products, searchQuery, activeCategoryId]);

  // Cart Quantity & Void Controls (with Role Permission + Undo Toast + Fraud Void Check!)
  const updateLineQty = (itemId: string, delta: number) => {
    setUndoSnapshot(rawCartItems);
    setRawCartItems((prev) =>
      prev
        .map((it) => {
          if (it.id !== itemId) return it;
          const step = it.isWeighted ? delta * 0.25 : delta;
          const nextQty = Math.round((it.qty + step) * 1000) / 1000;
          if (nextQty <= 0) return null;
          return { ...it, qty: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const executeVoidLine = useCallback(
    async (item: CartItem, approverName?: string) => {
      if (!activeUser || !settings) return;
      const snapshot = rawCartItems;
      setUndoSnapshot(snapshot);
      setRawCartItems((prev) => prev.filter((x) => x.id !== item.id));

      await logAudit({
        branchId,
        counterId,
        userId: activeUser.id,
        userName: activeUser.name,
        action: 'VOID_CART_ITEM',
        entityType: 'Cart',
        entityId: item.sku,
        oldValue: `${item.name} × ${item.qty}`,
        newValue: approverName ? `Voided (Approved by ${approverName})` : 'Voided',
        severity: 'warning',
      });

      // Increment shift void count & check Fraud Alert Rule (M-03)
      const openShift = await db.cashShifts
        .where('branchId')
        .equals(branchId)
        .filter((s) => s.status === 'open' && s.counterId === counterId)
        .first();
      if (openShift) {
        const nextVoids = openShift.voidCount + 1;
        await db.cashShifts.update(openShift.id, { voidCount: nextVoids });
        if (nextVoids > settings.fraudMaxVoidsPerShift) {
          await db.fraudAlerts.add({
            id: uid('frd'),
            branchId,
            rule: 'EXCESSIVE_VOIDS',
            title: `Excessive Item Voids (${nextVoids} in shift)`,
            details: `${activeUser.name} exceeded limit of ${settings.fraudMaxVoidsPerShift} voids in shift.`,
            cashierId: activeUser.id,
            cashierName: activeUser.name,
            severity: 'warning',
            acknowledged: false,
            createdAt: new Date().toISOString(),
          });
        }
      }

      pushToast({
        type: 'info',
        message: `Removed "${item.name}" from cart.`,
        actionLabel: 'Undo (Ctrl+Z)',
        onAction: () => setRawCartItems(snapshot),
      });
    },
    [activeUser, settings, rawCartItems, branchId, counterId, pushToast]
  );

  const requestVoidLine = useCallback(
    (item: CartItem) => {
      if (!activeUser) return;
      if (!activeUser.permissions.canVoidItem) {
        posAudio.playWarning();
        setManagerPrompt({
          title: 'Void Item Approval',
          description: `${activeUser.name} does not have void permission. Approve removing "${item.name}"?`,
          actionType: 'void_item',
          onApprove: (approver) => {
            setManagerPrompt(null);
            void executeVoidLine(item, approver);
          },
        });
        return;
      }
      void executeVoidLine(item);
    },
    [activeUser, executeVoidLine]
  );

  // Hold / Park Current Cart (F4, C-07)
  const handleHoldCart = async () => {
    if (evaluated.items.length === 0 || !activeUser) return;
    const ticketCode = `HOLD-${Math.floor(1000 + Math.random() * 9000)}`;
    const held: HeldCart = {
      id: uid('hold'),
      branchId,
      counterId,
      label:
        holdLabelInput.trim() ||
        `${activeCustomer?.name ?? 'Walk-in'} (${evaluated.items.length} items)`,
      ticketCode,
      customerId: selectedCustomerId,
      items: evaluated.items,
      billDiscountCents: billDiscountFixedCents,
      billDiscountPercent,
      couponCode: couponCode || undefined,
      createdBy: activeUser.name,
      createdAt: new Date().toISOString(),
    };
    await db.heldCarts.add(held);
    setRawCartItems([]);
    setSelectedCustomerId(undefined);
    setBillDiscountPercent(0);
    setBillDiscountFixedCents(0);
    setCouponCode('');
    setHoldLabelInput('');
    setShowHoldPrompt(false);
    posAudio.playIncrement();
    pushToast({
      type: 'info',
      message: `Cart parked (${ticketCode}) — Ready for next shopper!`,
    });
  };

  const handleResumeHeldCart = async (held: HeldCart) => {
    setRawCartItems(held.items);
    setSelectedCustomerId(held.customerId);
    setBillDiscountFixedCents(held.billDiscountCents);
    setBillDiscountPercent(held.billDiscountPercent);
    setCouponCode(held.couponCode ?? '');
    await db.heldCarts.delete(held.id);
    setShowHeldModal(false);
    posAudio.playScan();
    pushToast({ type: 'success', message: `Resumed cart "${held.label}".` });
  };

  // Finalize Sale (Exact Cash F9 OR Payment Modal F10)
  const finalizeSale = useCallback(
    async (payments: SalePayment[]) => {
      if (!activeUser || !settings || !activeBranch || evaluated.items.length === 0) return;

      const sale = await completeSaleTransaction({
        branchId,
        counterId,
        user: activeUser,
        customerId: selectedCustomerId,
        items: evaluated.items,
        subtotalCents: evaluated.subtotalCents,
        itemDiscountTotalCents: evaluated.itemDiscountTotalCents,
        promoDiscountTotalCents: evaluated.promoDiscountTotalCents,
        billDiscountCents: evaluated.billDiscountCents,
        bottleDepositTotalCents: evaluated.bottleDepositTotalCents,
        taxTotalCents: evaluated.taxTotalCents,
        grandTotalCents: evaluated.grandTotalCents,
        payments,
        couponCode: couponCode || undefined,
        isOfflineMode,
        source: checkoutSource,
      });

      // Mark converted quotation / paid order if originated there
      if (checkoutSource === 'quote' && sourceRefId) {
        await db.quotations.update(sourceRefId, { status: 'converted', convertedInvoiceNo: sale.invoiceNo });
      } else if (checkoutSource === 'order' && sourceRefId) {
        await db.orders.update(sourceRefId, { status: 'completed', paid: true, invoiceNo: sale.invoiceNo });
      }

      posAudio.playSaleComplete();
      setShowPaymentModal(false);
      setReceiptSale(sale);

      // Broadcast Sale Complete + Digital Receipt QR to CFD
      broadcastToCfd({
        type: 'sale_complete',
        branchName: activeBranch.name,
        currencySymbol: sym,
        items: [],
        subtotalCents: sale.subtotalCents,
        savingsCents:
          sale.itemDiscountTotalCents + sale.promoDiscountTotalCents + sale.billDiscountCents,
        taxCents: sale.taxTotalCents,
        grandTotalCents: sale.grandTotalCents,
        loyaltyPointsEarned: sale.loyaltyPointsEarned,
        customerName: sale.customerName,
        changeDueCents: sale.changeCents,
        lastInvoiceNo: sale.invoiceNo,
        receiptQrPayload: `RECEIPT:${sale.invoiceNo}|TOTAL:${formatMoney(sale.grandTotalCents, sym)}`,
        timestamp: new Date().toISOString(),
      });

      // Reset cart cleanly for next shopper in < 1 second
      setRawCartItems([]);
      setSelectedCustomerId(undefined);
      setBillDiscountPercent(0);
      setBillDiscountFixedCents(0);
      setCouponCode('');
      setCheckoutSource('pos');
      setSourceRefId(undefined);
    },
    [
      activeUser,
      settings,
      activeBranch,
      evaluated,
      branchId,
      counterId,
      selectedCustomerId,
      couponCode,
      isOfflineMode,
      checkoutSource,
      sourceRefId,
      sym,
    ]
  );

  // Instant 1-Tap Exact Cash (F9)
  const handleExactCashCheckout = useCallback(async () => {
    if (evaluated.items.length === 0) return;
    await finalizeSale([
      {
        id: uid('pay'),
        method: 'cash',
        amountCents: evaluated.grandTotalCents,
        tenderedCents: evaluated.grandTotalCents,
        changeCents: 0,
      },
    ]);
  }, [evaluated.items.length, evaluated.grandTotalCents, finalizeSale]);

  // No-Sale Drawer Kick
  const handleNoSaleDrawerKick = async () => {
    if (!activeUser) return;
    const openShift = await db.cashShifts
      .where('branchId')
      .equals(branchId)
      .filter((s) => s.status === 'open' && s.counterId === counterId)
      .first();
    posAudio.playDrawerKick();
    if (openShift) {
      await recordCashMovementTransaction({
        shiftId: openShift.id,
        branchId,
        type: 'no_sale_open',
        amountCents: 0,
        reason: 'Manual No-Sale Drawer Kick from POS Checkout',
        user: activeUser,
      });
    }
    pushToast({ type: 'warning', message: 'Cash Drawer Kicked Open (Logged in Security Audit).' });
  };

  // Global Keyboard Shortcuts (F1-F10, +/-, Ctrl+Z, Esc) & Always-Focused HID Barcode Scanner (§3.2)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (quickEditItem) {
        if (e.key === 'Escape') {
          setQuickEditItem(null);
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.key === 'F3') {
        e.preventDefault();
        setShowCustomerModal(true);
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        if (evaluated.items.length > 0) setShowHoldPrompt(true);
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        setShowHeldModal(true);
        return;
      }
      if (e.key === 'F6' && selectedCartItemId) {
        e.preventDefault();
        const found = evaluated.items.find((i) => i.id === selectedCartItemId);
        if (found) requestVoidLine(found);
        return;
      }
      if (e.key === 'F7') {
        e.preventDefault();
        setShowPriceCheckModal(true);
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        setShowDiscountModal(true);
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        void handleExactCashCheckout();
        return;
      }
      if (e.key === 'F10') {
        e.preventDefault();
        if (evaluated.items.length > 0) setShowPaymentModal(true);
        return;
      }
      if (e.key === 'Escape') {
        setShowPaymentModal(false);
        setShowCustomerModal(false);
        setShowHeldModal(false);
        setShowHoldPrompt(false);
        setShowPriceCheckModal(false);
        setShowDiscountModal(false);
        setMultiMrpPicker(null);
        setAgeVerifyPrompt(null);
        setQuickEditItem(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undoSnapshot) {
        e.preventDefault();
        setRawCartItems(undoSnapshot);
        setUndoSnapshot(null);
        pushToast({ type: 'info', message: 'Undid last cart action.' });
        return;
      }

      if (!inInput) {
        if ((e.key === '+' || e.key === '=') && selectedCartItemId) {
          e.preventDefault();
          updateLineQty(selectedCartItemId, 1);
          return;
        }
        if (e.key === '-' && selectedCartItemId) {
          e.preventDefault();
          updateLineQty(selectedCartItemId, -1);
          return;
        }

        // Always-Focused HID Scanner Capture: captures rapid barcode bursts anywhere on screen!
        const now = Date.now();
        if (e.key === 'Enter' && scanBufferRef.current.chars.length >= 3) {
          e.preventDefault();
          const code = scanBufferRef.current.chars;
          scanBufferRef.current.chars = '';
          void handleBarcodeOrQuerySubmit(code);
          return;
        }
        if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
          if (now - scanBufferRef.current.lastTime > 120) {
            scanBufferRef.current.chars = '';
          }
          scanBufferRef.current.chars += e.key;
          scanBufferRef.current.lastTime = now;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    evaluated.items,
    selectedCartItemId,
    undoSnapshot,
    quickEditItem,
    handleExactCashCheckout,
    handleBarcodeOrQuerySubmit,
    requestVoidLine,
    pushToast,
  ]);

  const applyBillDiscount = () => {
    if (!activeUser) return;
    const pct = Math.max(0, Math.min(100, parseFloat(discInputPct) || 0));
    const fixedCents = toCents(discInputFixed);
    const effectivePct =
      evaluated.subtotalCents > 0
        ? pct + (fixedCents / evaluated.subtotalCents) * 100
        : pct;

    if (effectivePct > activeUser.permissions.maxDiscountPercent) {
      setManagerPrompt({
        title: 'High Discount Override',
        description: `Discount (${effectivePct.toFixed(1)}%) exceeds ${activeUser.name}'s role cap (${activeUser.permissions.maxDiscountPercent}%).`,
        actionType: 'high_discount',
        onApprove: (approver) => {
          setManagerPrompt(null);
          setBillDiscountPercent(pct);
          setBillDiscountFixedCents(fixedCents);
          setShowDiscountModal(false);
          pushToast({ type: 'success', message: `Discount approved by ${approver}.` });
        },
      });
      return;
    }

    setBillDiscountPercent(pct);
    setBillDiscountFixedCents(fixedCents);
    setShowDiscountModal(false);
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustName.trim() || !quickCustPhone.trim()) return;
    const newCust: Customer = {
      id: uid('cust'),
      name: quickCustName.trim(),
      phone: quickCustPhone.trim(),
      group: 'regular',
      preferredReceipt: 'whatsapp',
      loyaltyPoints: 0,
      tier: 'Bronze',
      creditLimitCents: 10000_00,
      creditBalanceCents: 0,
      lifetimeSpendCents: 0,
      visitCount: 0,
      createdAt: new Date().toISOString(),
    };
    await db.customers.add(newCust);
    setSelectedCustomerId(newCust.id);
    setQuickCustName('');
    setQuickCustPhone('');
    setShowCustomerModal(false);
    pushToast({ type: 'success', message: `Added & attached ${newCust.name}!` });
  };

  const totalItemsQty = evaluated.items.reduce((s, it) => s + (it.isWeighted ? 1 : it.qty), 0);
  const totalSavingsCents =
    evaluated.itemDiscountTotalCents +
    evaluated.promoDiscountTotalCents +
    evaluated.billDiscountCents;

  // Price check lookup (also decodes 10-digit & EAN-13 weighing scale barcodes)
  const priceCheckScaleParsed = useMemo(
    () => parseScaleBarcode(priceCheckQuery),
    [priceCheckQuery]
  );

  const priceCheckMatches = useMemo(() => {
    const q = priceCheckQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 6);
    if (priceCheckScaleParsed.isWeightBarcode) {
      const matched = findProductByScalePlu(products, priceCheckScaleParsed.plu);
      if (matched) return [matched];
    }
    const qNorm = normalizePlu(priceCheckQuery);
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.plu && (p.plu.toLowerCase() === q || normalizePlu(p.plu) === qNorm)) ||
        p.barcodes.some((b) => b.includes(q))
    );
  }, [priceCheckQuery, priceCheckScaleParsed, products]);

  return (
    <div className="min-h-[calc(100vh-3.75rem)] lg:h-[calc(100vh-3.75rem)] flex flex-col lg:flex-row gap-3 p-3 bg-slate-100 dark:bg-slate-950 lg:overflow-hidden">
      {/* LEFT 60%: Scan, Scale, Categories & Visual Quick-Key Product Grid */}
      <div className="lg:w-[60%] flex flex-col gap-2.5 min-h-0">
        {/* Always-Focused Barcode Scan & Smart Search Bar + Multiplier */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-2.5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleBarcodeOrQuerySubmit(searchQuery);
              }}
              className="relative flex-1 min-w-[220px]"
            >
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(language, 'scanPlaceholder')}
                className="w-full pl-11 pr-24 py-3 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                F1 · Scan
              </span>
            </form>

            {/* Quick Qty Multiplier Pills (C-03) */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {[1, 2, 3, 6].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMultiplierQty(m)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    multiplierQty === m
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                  }`}
                >
                  ×{m}
                </button>
              ))}
            </div>

            {/* Instant Demo Barcode Simulator Dropdown for fast testing! */}
            <select
              aria-label="Test Barcode Scan Simulator"
              value=""
              onChange={(e) => {
                if (e.target.value) void handleBarcodeOrQuerySubmit(e.target.value);
              }}
              className="px-2.5 py-2.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-bold cursor-pointer"
            >
              <option value="">⚡ Simulate Scan...</option>
              <option value="9415007014002">Anchor Milk 400g (Multi-MRP)</option>
              <option value={generateTenDigitScaleBarcode('401', 2.565)}>
                Scale 10-Digit: Samba Rice PLU 401 · 2.565kg ({generateTenDigitScaleBarcode('401', 2.565)})
              </option>
              <option value={generateTenDigitScaleBarcode('101', 0.75)}>
                Scale 10-Digit: Carrots PLU 101 · 0.750kg ({generateTenDigitScaleBarcode('101', 0.75)})
              </option>
              <option value={generateWeightScaleBarcode('101', 0.75)}>
                Scale EAN-13: Carrots 0.750kg
              </option>
              <option value="3*4791000010015">3× Munchee Cracker (BOGO Auto-Promo)</option>
              <option value="2990000004012">Samba Rice (Negative Stock Alert)</option>
              <option value="4791032003004">Ginger Beer (Bottle Deposit +Rs 50)</option>
              <option value="5010106110188">Cooking Wine (18+ Age Check)</option>
              <option value="4792008001007">Highland Milk (Near-Expiry -20%)</option>
            </select>

            {/* Owner / Manager Quick Price & Qty Popup Toggle */}
            {isOwnerOrManager && (
              <button
                type="button"
                onClick={() => setQuickEditPromptEnabled((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                  quickEditPromptEnabled
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
                title="When ON, clicking or scanning an item opens the quick Price & Quantity editor before adding it to the bill."
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Before Add: {quickEditPromptEnabled ? 'ON' : 'OFF'}
              </button>
            )}
          </div>

          {/* Unknown Barcode Helpful Non-Blocking Banner (§3.3) */}
          {unknownBarcodeBanner && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-xs">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                Barcode "{unknownBarcodeBanner}" not found in catalog.
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setUnknownBarcodeBanner(null);
                    setActiveSection('catalog');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold cursor-pointer"
                >
                  Quick-Add Item
                </button>
                <button
                  type="button"
                  onClick={() => setUnknownBarcodeBanner(null)}
                  className="p-1 text-amber-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Category Quick-Key Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveCategoryId('favorites')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
              activeCategoryId === 'favorites'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
            }`}
          >
            ★ {t(language, 'favorites')}
          </button>
          <button
            type="button"
            onClick={() => setActiveCategoryId('all')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
              activeCategoryId === 'all'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
            }`}
          >
            {t(language, 'allItems')} ({products.length})
          </button>
          {categories
            .filter((c) => c.showInQuickKeys)
            .map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategoryId(cat.id)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  activeCategoryId === cat.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
                }`}
              >
                {cat.icon}{' '}
                {language === 'si' && cat.nameSi
                  ? cat.nameSi
                  : language === 'ta' && cat.nameTa
                  ? cat.nameTa
                  : cat.name}
              </button>
            ))}
        </div>

        {/* Visual Touch-Friendly Product Tile Grid */}
        <div className="flex-1 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {visibleProducts.map((product) => {
              const stock = summarizeProductStock(batches, product.id, branchId);
              const isNeg = stock.totalStock < 0;
              const isLow = stock.totalStock >= 0 && stock.totalStock <= product.reorderLevel;
              const hasMultiMrp = stock.distinctPriceBatches.length > 1;
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => commitAddItem(product, multiplierQty)}
                  className="group relative flex flex-col justify-between p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 hover:shadow-md active:scale-[0.98] transition text-left min-h-[124px] cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-2xl shrink-0"
                      style={{ backgroundColor: `${product.imageColor}20` }}
                    >
                      {product.emoji}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md tabular-nums ${
                          isNeg
                            ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                            : isLow
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {stock.totalStock} {product.unit}
                      </span>
                      {hasMultiMrp && (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                          Multi-MRP
                        </span>
                      )}
                      {stock.nearExpiryStock > 0 && (
                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                          Near Exp -20%
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                      {getLocalizedProductName(product, language)}
                    </div>
                    <div className="flex items-center justify-between mt-1.5">
                      <span className="text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatMoney(product.sellingPriceCents, sym, 0)}
                        <span className="text-[10px] font-semibold text-slate-400">
                          /{product.unit}
                        </span>
                      </span>
                      <div className="flex items-center gap-1">
                        {product.plu && (
                          <span className="text-[9.5px] font-mono font-bold text-slate-400">
                            #{product.plu}
                          </span>
                        )}
                        {product.isWeighted && (
                          <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            ⚖
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          {visibleProducts.length === 0 && (
            <div className="text-center py-12 text-slate-500">
              No matching grocery products found. Try clearing search or switch category.
            </div>
          )}
        </div>

        {/* Bottom Quick Tools Strip (§4.1 Blueprint) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-2 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={evaluated.items.length === 0}
            onClick={() => setShowHoldPrompt(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-xs hover:bg-blue-100 disabled:opacity-40 cursor-pointer"
          >
            <PauseCircle className="w-4 h-4" />
            {t(language, 'holdCart')} <span className="opacity-60">F4</span>
          </button>
          <button
            type="button"
            onClick={() => setShowHeldModal(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 cursor-pointer"
          >
            <PlayCircle className="w-4 h-4 text-blue-600" />
            {t(language, 'heldCarts')} ({heldCarts.length}) <span className="opacity-60">F5</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPriceCheckModal(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 cursor-pointer"
          >
            <Barcode className="w-4 h-4 text-emerald-600" />
            {t(language, 'priceCheck')} <span className="opacity-60">F7</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDiscountModal(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 cursor-pointer"
          >
            <Percent className="w-4 h-4 text-amber-600" />
            {t(language, 'discount')} <span className="opacity-60">F8</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('returns')}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-rose-600" />
            {t(language, 'returns')}
          </button>
          <button
            type="button"
            onClick={() => void handleNoSaleDrawerKick()}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 cursor-pointer"
          >
            <Archive className="w-4 h-4 text-slate-600" />
            {t(language, 'openDrawer')}
          </button>
          {latestSale && (
            <button
              type="button"
              onClick={() => setReceiptSale(latestSale)}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-indigo-600" />
              Reprint Last
            </button>
          )}
          <button
            type="button"
            onClick={() => window.open('/cfd', 'freshmart_cfd', 'width=1100,height=680')}
            className="ml-auto flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold text-xs hover:bg-emerald-100 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            CFD Screen
          </button>
        </div>
      </div>

      {/* RIGHT 40%: Customer Strip, Active Cart, Totals & Big Pay Buttons */}
      <div className="lg:w-[40%] flex flex-col bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden min-h-0">
        {/* Customer Attachment Strip (C-06) */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                {activeCustomer ? activeCustomer.name : t(language, 'walkInCustomer')}
              </span>
              {activeCustomer && (
                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                  {activeCustomer.tier}
                </span>
              )}
            </div>
            {activeCustomer ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-3 mt-0.5 tabular-nums">
                <span>
                  ⭐ {activeCustomer.loyaltyPoints} pts (
                  {formatMoney(
                    activeCustomer.loyaltyPoints * (settings?.loyaltyRedeemValueCents ?? 100),
                    sym,
                    0
                  )}
                  )
                </span>
                {activeCustomer.creditBalanceCents > 0 && (
                  <span className="text-amber-600 font-semibold">
                    Credit Due: {formatMoney(activeCustomer.creditBalanceCents, sym, 0)}
                  </span>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-slate-500">
                Attach phone # for loyalty points or credit (F3)
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {activeCustomer && (
              <button
                type="button"
                onClick={() => setSelectedCustomerId(undefined)}
                className="p-2 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                title="Remove Customer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCustomerModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              {activeCustomer ? 'Change' : '+ Add / F3'}
            </button>
          </div>
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {evaluated.items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center text-slate-400">
              <ShoppingCart className="w-12 h-12 mb-3 opacity-30" />
              <div className="font-bold text-slate-600 dark:text-slate-300">
                Ready for Next Customer
              </div>
              <p className="text-xs mt-1 max-w-[260px]">
                Scan any barcode, tap a produce tile on the left, or press <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono">F1</kbd> to search.
              </p>
            </div>
          ) : (
            evaluated.items.map((item, index) => {
              const selected = selectedCartItemId === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedCartItemId(item.id)}
                  className={`px-4 py-3 transition cursor-pointer ${
                    lastScannedId === item.id ? 'animate-scan-flash' : ''
                  } ${
                    selected
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                          {evaluated.items.length - index}.
                        </span>
                        <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {getLocalizedProductName(item, language)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                        <span className="tabular-nums">
                          {formatMoney(item.unitPriceCents, sym)} / {item.unit}
                        </span>
                        {(() => {
                          const baseBatch = item.batchId ? batchesById.get(item.batchId) : undefined;
                          const baseProd = productsById.get(item.productId);
                          const stdPrice = baseBatch?.sellingPriceCents ?? baseProd?.sellingPriceCents;
                          return stdPrice !== undefined && item.unitPriceCents !== stdPrice ? (
                            <span className="px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-[10px]">
                              Custom Price
                            </span>
                          ) : null;
                        })()}
                        {item.batchNumber && (
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                            MRP {formatMoney(item.mrpCents, sym, 0)}
                          </span>
                        )}
                        {item.grossWeightKg && item.tareWeightKg ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            ⚖ {item.qty.toFixed(3)}kg net (tare {item.tareWeightKg}kg)
                          </span>
                        ) : null}
                      </div>

                      {item.promoLabel && (
                        <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
                          <Sparkles className="w-3 h-3" />
                          {item.promoLabel} (-{formatMoney(item.promoDiscountCents, sym)})
                        </div>
                      )}

                      {item.willGoNegative && (
                        <div className="inline-flex items-center gap-1 mt-1 ml-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-[10.5px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          Negative Stock ({item.projectedStockAfter})
                        </div>
                      )}

                      {item.bottleDepositCents && settings?.modules.bottleDeposits ? (
                        <div className="text-[10.5px] text-cyan-700 dark:text-cyan-400 font-semibold mt-0.5">
                          + Refundable Bottle Deposit: {formatMoney(item.bottleDepositCents * Math.ceil(item.qty), sym)}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="font-black text-base text-slate-900 dark:text-white tabular-nums">
                        {formatMoney(item.lineTotalCents, sym)}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateLineQty(item.id, -1);
                          }}
                          className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="min-w-[46px] text-center font-extrabold text-xs tabular-nums">
                          {formatQty(item.qty, item.isWeighted, item.unit)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateLineQty(item.id, 1);
                          }}
                          className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {isOwnerOrManager && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditBillItem(item);
                            }}
                            className="w-8 h-8 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center cursor-pointer"
                            title="Edit Price & Quantity"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            requestVoidLine(item);
                          }}
                          className="w-8 h-8 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center cursor-pointer"
                          title="Void Item (F6)"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Totals & Primary Pay CTAs */}
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3 shrink-0">
          {/* Coupon Quick Strip */}
          {settings?.modules.promotions && (
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-emerald-600 shrink-0" />
              <input
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Promo Coupon (try FRESH10)"
                className="flex-1 px-2.5 py-1.5 text-xs font-mono font-bold uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              {evaluated.couponAppliedLabel && (
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  ✓ Applied
                </span>
              )}
              {evaluated.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setUndoSnapshot(rawCartItems);
                    setRawCartItems([]);
                    setBillDiscountPercent(0);
                    setBillDiscountFixedCents(0);
                    setCouponCode('');
                  }}
                  className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  {t(language, 'clearCart')}
                </button>
              )}
            </div>
          )}

          {/* Numeric Summary */}
          <div className="space-y-1 text-xs tabular-nums">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>
                {t(language, 'itemsCount')}: <strong className="text-slate-900 dark:text-white">{totalItemsQty}</strong> · {t(language, 'subtotal')}
              </span>
              <span className="font-bold text-slate-900 dark:text-white">
                {formatMoney(evaluated.subtotalCents, sym)}
              </span>
            </div>
            {totalSavingsCents > 0 && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold">
                <span>{t(language, 'discountsPromos')}</span>
                <span>-{formatMoney(totalSavingsCents, sym)}</span>
              </div>
            )}
            {evaluated.bottleDepositTotalCents > 0 && (
              <div className="flex justify-between text-cyan-700 dark:text-cyan-400 font-semibold">
                <span>{t(language, 'bottleDeposit')}</span>
                <span>+{formatMoney(evaluated.bottleDepositTotalCents, sym)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500">
              <span>{t(language, 'taxIncluded')}</span>
              <span>{formatMoney(evaluated.taxTotalCents, sym)}</span>
            </div>
          </div>

          {/* Huge Readable Grand Total (§3.1) */}
          <div className="flex items-baseline justify-between pt-2 border-t-2 border-slate-200 dark:border-slate-800">
            <span className="text-sm font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              {t(language, 'totalDue')}
            </span>
            <span className="text-3xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
              {formatMoney(evaluated.grandTotalCents, sym)}
            </span>
          </div>

          {/* 56px High-Contrast Pay Buttons */}
          <div className="grid grid-cols-12 gap-2.5 pt-1">
            <button
              type="button"
              disabled={evaluated.items.length === 0}
              onClick={() => void handleExactCashCheckout()}
              className="col-span-5 py-4 px-3 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-extrabold text-sm disabled:opacity-40 transition cursor-pointer flex flex-col items-center justify-center leading-tight"
            >
              <span>{t(language, 'exactCash')}</span>
              <span className="text-[10px] opacity-70 font-semibold mt-0.5">1-Tap · F9</span>
            </button>
            <button
              type="button"
              disabled={evaluated.items.length === 0}
              onClick={() => setShowPaymentModal(true)}
              className="col-span-7 py-4 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base shadow-lg shadow-emerald-600/25 disabled:opacity-40 transition cursor-pointer flex items-center justify-center gap-2"
            >
              <CreditCard className="w-5 h-5" />
              {t(language, 'payNow')} <span className="text-xs font-bold opacity-80">(F10)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Owner / Manager Quick Price & Quantity Editor Modal (Before Adding or Editing Bill Item) */}
      {quickEditItem && activeUser && isOwnerOrManager && (
        <QuickItemEditModal
          mode={quickEditItem.mode}
          product={quickEditItem.product}
          role={activeUser.role}
          language={language}
          currencySymbol={sym}
          initialQty={quickEditItem.initialQty}
          initialUnitPriceCents={quickEditItem.initialUnitPriceCents}
          initialBatch={quickEditItem.initialBatch}
          stockSummary={quickEditItem.stockSummary}
          existingInCartQty={rawCartItems
            .filter((i) => i.productId === quickEditItem.product.id)
            .reduce((s, i) => s + i.qty, 0)}
          bottleDepositsEnabled={Boolean(settings?.modules.bottleDeposits)}
          onConfirm={(payload) => void handleQuickEditConfirm(payload)}
          onClose={() => {
            setQuickEditItem(null);
            window.setTimeout(() => searchInputRef.current?.focus(), 30);
          }}
        />
      )}

      {/* Multi-MRP Batch Picker Modal (B-09) */}
      {multiMrpPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-lg text-slate-900 dark:text-white">
                  Select Printed MRP / Batch
                </h3>
                <p className="text-xs text-slate-500">{multiMrpPicker.product.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setMultiMrpPicker(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {multiMrpPicker.batches.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    const { product, qty, fromScaleBarcode } = multiMrpPicker;
                    setMultiMrpPicker(null);
                    commitAddItem(product, qty, b, false, false, undefined, Boolean(fromScaleBarcode), Boolean(fromScaleBarcode));
                  }}
                  className="flex items-center justify-between p-4 rounded-2xl border-2 border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition cursor-pointer"
                >
                  <div className="text-left">
                    <div className="text-xs font-bold text-slate-500 font-mono">
                      Batch: {b.batchNumber}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Stock: {b.qtyOnHand} {multiMrpPicker.product.unit}
                      {b.expiryDate ? ` · Exp: ${b.expiryDate}` : ''}
                    </div>
                  </div>
                  <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatMoney(b.sellingPriceCents, sym)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Age Verification Prompt (B-12) */}
      {ageVerifyPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border-2 border-rose-400 max-w-md w-full p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                Verify Customer Age ({ageVerifyPrompt.product.minAge ?? 18}+)
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                <strong>{ageVerifyPrompt.product.name}</strong> is a regulated item. Confirm the shopper meets the minimum legal age requirement.
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setAgeVerifyPrompt(null)}
                className="flex-1 py-3 rounded-xl border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
              >
                Cancel Item
              </button>
              <button
                type="button"
                onClick={() => {
                  const { product, qty, batch, fromScaleBarcode } = ageVerifyPrompt;
                  setAgeVerifyPrompt(null);
                  commitAddItem(product, qty, batch, true, false, undefined, Boolean(fromScaleBarcode), Boolean(fromScaleBarcode));
                }}
                className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" /> ID Verified (18+)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customer Lookup & Quick-Add Modal (C-06, E-01) */}
      {showCustomerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-slate-900 dark:text-white">
                Attach Customer · Phone / Loyalty Lookup
              </h3>
              <button
                type="button"
                onClick={() => setShowCustomerModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              autoFocus
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search by mobile number or name..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />

            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {customers
                .filter((c) =>
                  `${c.name} ${c.phone}`.toLowerCase().includes(customerSearch.trim().toLowerCase())
                )
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedCustomerId(c.id);
                      setShowCustomerModal(false);
                      posAudio.playScan();
                    }}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-left cursor-pointer"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900 dark:text-white">{c.name}</div>
                      <div className="text-xs text-slate-500">
                        {c.phone} · {c.tier} · ⭐ {c.loyaltyPoints} pts
                      </div>
                    </div>
                    <span className="text-xs font-bold text-emerald-600">Select</span>
                  </button>
                ))}
            </div>

            <form
              onSubmit={handleQuickAddCustomer}
              className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
            >
              <div className="text-xs font-bold uppercase text-slate-500">
                Inline Quick-Add New Shopper
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={quickCustName}
                  onChange={(e) => setQuickCustName(e.target.value)}
                  placeholder="Customer Name"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <input
                  required
                  value={quickCustPhone}
                  onChange={(e) => setQuickCustPhone(e.target.value)}
                  placeholder="Mobile (e.g. 077...)"
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm cursor-pointer"
              >
                + Register & Attach to Sale
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Hold Cart Name Prompt (F4) */}
      {showHoldPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-sm w-full p-5 space-y-4">
            <h3 className="font-extrabold text-slate-900 dark:text-white">Park / Hold Current Cart</h3>
            <input
              autoFocus
              value={holdLabelInput}
              onChange={(e) => setHoldLabelInput(e.target.value)}
              placeholder='Optional label (e.g. "Blue Shirt - 8 items")'
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleHoldCart()}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm cursor-pointer"
              >
                Park Cart
              </button>
              <button
                type="button"
                onClick={() => setShowHoldPrompt(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Held Carts & Queue-Buster Resume Modal (F5) */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-5 h-5 text-blue-600" />
                Held Carts & Queue-Buster Tickets ({heldCarts.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowHeldModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {heldCarts.length === 0 ? (
              <div className="text-center py-8 text-sm text-slate-500">
                No parked carts at this branch. Press F4 during checkout to hold a basket.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {heldCarts.map((h) => {
                  const estTotal = h.items.reduce((s, i) => s + i.lineTotalCents, 0);
                  return (
                    <div
                      key={h.id}
                      className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">
                            {h.label}
                          </span>
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                            {h.ticketCode}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                          <Clock className="w-3 h-3" />
                          {new Date(h.createdAt).toLocaleTimeString()} · {h.items.length} lines ·{' '}
                          <strong className="tabular-nums">{formatMoney(estTotal, sym)}</strong>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleResumeHeldCart(h)}
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Resume
                        </button>
                        <button
                          type="button"
                          onClick={() => void db.heldCarts.delete(h.id)}
                          className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 cursor-pointer"
                        >
                          <Delete className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Instant Price Check Mode Modal (F7, C-17) */}
      {showPriceCheckModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Barcode className="w-5 h-5 text-emerald-600" />
                Instant Price Check Mode (Non-Selling)
              </h3>
              <button
                type="button"
                onClick={() => setShowPriceCheckModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              autoFocus
              value={priceCheckQuery}
              onChange={(e) => setPriceCheckQuery(e.target.value)}
              placeholder="Scan barcode or type product name / PLU..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {priceCheckMatches.map((p) => {
                const branchStocks = branches.map((b) => ({
                  branchName: b.name,
                  stock: summarizeProductStock(batches, p.id, b.id).totalStock,
                }));
                const activeP = promotions.filter((pr) => pr.active && pr.productIds?.includes(p.id));
                return (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {p.emoji} {p.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        SKU: {p.sku} · Barcodes: {p.barcodes.join(', ') || 'PLU ' + (p.plu ?? '-')}
                      </div>
                      <div className="flex flex-wrap gap-2 mt-1.5">
                        {branchStocks.map((bs) => (
                          <span
                            key={bs.branchName}
                            className="text-[10.5px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800"
                          >
                            {bs.branchName.replace('FreshMart - ', '')}: {bs.stock} {p.unit}
                          </span>
                        ))}
                      </div>
                      {activeP.map((pr) => (
                        <div key={pr.id} className="text-[11px] font-bold text-emerald-600 mt-1">
                          🎉 {pr.name}
                        </div>
                      ))}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatMoney(p.sellingPriceCents, sym)}
                      </div>
                      <div className="text-[10px] text-slate-400">per {p.unit}</div>
                      {priceCheckScaleParsed.isWeightBarcode && priceCheckScaleParsed.weightKg ? (
                        <div className="mt-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[11px] font-extrabold tabular-nums">
                          {priceCheckScaleParsed.weightKg.toFixed(3)} kg ={' '}
                          {formatMoney(
                            multiplyPriceByQty(p.sellingPriceCents, priceCheckScaleParsed.weightKg),
                            sym
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Bill Discount Modal (F8) */}
      {showDiscountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-sm w-full p-5 space-y-4">
            <h3 className="font-extrabold text-slate-900 dark:text-white">Apply Bill Discount</h3>
            <div className="text-xs text-slate-500">
              Your Role Max Cap: <strong>{activeUser?.permissions.maxDiscountPercent ?? 0}%</strong> (Higher discounts require Manager PIN).
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Percentage Discount (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={discInputPct}
                  onChange={(e) => setDiscInputPct(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Fixed Amount Discount ({sym})
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={discInputFixed}
                  onChange={(e) => setDiscInputFixed(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={applyBillDiscount}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                Apply Discount
              </button>
              <button
                type="button"
                onClick={() => setShowDiscountModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Omni-Payment & Split Payment Modal (F10) */}
      {showPaymentModal && settings && activeBranch && (
        <PaymentModal
          totalCents={evaluated.grandTotalCents}
          items={evaluated.items}
          customer={activeCustomer}
          settings={settings}
          branchName={activeBranch.name}
          onBroadcastQr={(qrPayload, qrLabel, amountCents) => {
            broadcastToCfd({
              type: 'payment_qr',
              branchName: activeBranch.name,
              currencySymbol: sym,
              items: evaluated.items.map((it) => ({
                name: getLocalizedProductName(it, language),
                qty: it.qty,
                unit: it.unit,
                unitPriceCents: it.unitPriceCents,
                lineTotalCents: it.lineTotalCents,
                promoLabel: it.promoLabel,
                promoDiscountCents: it.promoDiscountCents,
              })),
              subtotalCents: evaluated.subtotalCents,
              savingsCents: totalSavingsCents,
              taxCents: evaluated.taxTotalCents,
              grandTotalCents: amountCents,
              loyaltyPointsEarned: Math.floor(
                evaluated.grandTotalCents / Math.max(1, settings.loyaltyEarnPerCents)
              ),
              customerName: activeCustomer?.name,
              qrPayload,
              qrLabel,
              timestamp: new Date().toISOString(),
            });
          }}
          onComplete={finalizeSale}
          onClose={() => setShowPaymentModal(false)}
        />
      )}

      {/* Thermal & Digital Receipt Modal (C-12) */}
      {receiptSale && settings && (
        <ThermalReceiptModal
          sale={receiptSale}
          settings={settings}
          branch={activeBranch}
          language={language}
          onClose={() => setReceiptSale(null)}
          onSentNotification={(msg) => pushToast({ type: 'success', message: msg })}
        />
      )}

      {/* Manager Override / Remote Approval Modal */}
      {managerPrompt && activeUser && (
        <ManagerPinModal
          title={managerPrompt.title}
          description={managerPrompt.description}
          actionType={managerPrompt.actionType}
          branchId={branchId}
          currentUser={activeUser}
          users={users}
          onApproved={managerPrompt.onApprove}
          onCancel={() => setManagerPrompt(null)}
        />
      )}
    </div>
  );
};
