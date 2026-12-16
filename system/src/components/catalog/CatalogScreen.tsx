import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FolderPlus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import {
  generateInternalEan13,
  generateTenDigitScaleBarcode,
  normalizePlu,
  parseScaleBarcode,
} from '../../lib/barcode';
import {
  exportRowsToExcel,
  parseProductImportFile,
  type ImportedProductRow,
} from '../../lib/exportUtils';
import { formatMoney, toCents, todayIsoDate, uid } from '../../lib/money';
import { summarizeProductStock } from '../../services/posEngine';
import type { Category, NegativeStockPolicy, Product, TaxClass } from '../../types/pos';
import { BarcodeSvg } from '../common/CodeRenderers';

const EMPTY_FORM = {
  sku: '',
  plu: '',
  name: '',
  nameSi: '',
  nameTa: '',
  categoryId: 'cat_veg',
  brand: '',
  barcodesText: '',
  unit: 'pcs' as Product['unit'],
  purchaseUnit: '',
  purchaseToBaseFactor: '1',
  isService: false,
  isWeighted: false,
  tareWeightKg: '0',
  variantGroup: '',
  variantLabel: '',
  cost: '0',
  sellingPrice: '0',
  mrp: '0',
  wholesalePrice: '',
  minAllowedPrice: '0',
  taxClass: 'inclusive' as TaxClass,
  taxRate: '18',
  reorderLevel: '10',
  negativeStockPolicy: 'inherit' as NegativeStockPolicy,
  trackExpiry: true,
  ageRestricted: false,
  bottleDeposit: '0',
  isFavorite: false,
  emoji: '🛒',
  initialStock: '0',
};

export const CatalogScreen: React.FC = () => {
  const { settings, activeBranch, pushToast } = usePos();
  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];

  const [tab, setTab] = useState<'products' | 'categories' | 'labels'>('products');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);

  // Add/Edit Product Modal
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  // Excel Bulk Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importRows, setImportRows] = useState<ImportedProductRow[]>([]);

  // Category Form
  const [catName, setCatName] = useState('');
  const [catSi, setCatSi] = useState('');
  const [catTa, setCatTa] = useState('');
  const [catIcon, setCatIcon] = useState('🥫');

  // Label Printer Studio (B-11, N-07)
  const [labelProductIds, setLabelProductIds] = useState<string[]>([
    'prod_anchor_400',
    'prod_munchee',
    'prod_carrots',
    'prod_egb',
  ]);
  const [labelStyle, setLabelStyle] = useState<'barcode_sticker' | 'shelf_tag'>('barcode_sticker');

  const sym = settings?.currencySymbol ?? 'Rs.';
  const branchId = activeBranch?.id ?? 'br_main';

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!showArchived && p.archived) return false;
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (!q) return true;
      return `${p.name} ${p.nameSi ?? ''} ${p.nameTa ?? ''} ${p.sku} ${p.brand} ${p.plu ?? ''} ${p.barcodes.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [products, search, catFilter, showArchived]);

  const openNewProduct = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      barcodesText: generateInternalEan13(),
      categoryId: categories[0]?.id ?? 'cat_veg',
    });
    setShowProductModal(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingId(p.id);
    setForm({
      sku: p.sku,
      plu: p.plu ?? '',
      name: p.name,
      nameSi: p.nameSi ?? '',
      nameTa: p.nameTa ?? '',
      categoryId: p.categoryId,
      brand: p.brand,
      barcodesText: p.barcodes.join(', '),
      unit: p.unit,
      purchaseUnit: p.purchaseUnit ?? '',
      purchaseToBaseFactor: String(p.purchaseToBaseFactor),
      isService: Boolean(p.isService),
      isWeighted: p.isWeighted,
      tareWeightKg: String(p.tareWeightKg),
      variantGroup: p.variantGroup ?? '',
      variantLabel: p.variantLabel ?? '',
      cost: (p.costCents / 100).toFixed(2),
      sellingPrice: (p.sellingPriceCents / 100).toFixed(2),
      mrp: (p.mrpCents / 100).toFixed(2),
      wholesalePrice: p.wholesalePriceCents ? (p.wholesalePriceCents / 100).toFixed(2) : '',
      minAllowedPrice: (p.minAllowedPriceCents / 100).toFixed(2),
      taxClass: p.taxClass,
      taxRate: String(p.taxRate),
      reorderLevel: String(p.reorderLevel),
      negativeStockPolicy: p.negativeStockPolicy,
      trackExpiry: p.trackExpiry,
      ageRestricted: Boolean(p.ageRestricted),
      bottleDeposit: p.bottleDepositCents ? (p.bottleDepositCents / 100).toFixed(2) : '0',
      isFavorite: p.isFavorite,
      emoji: p.emoji,
      initialStock: '0',
    });
    setShowProductModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const costCents = toCents(form.cost);
    const sellingPriceCents = toCents(form.sellingPrice);
    const minAllowedPriceCents = toCents(form.minAllowedPrice);
    if (sellingPriceCents < minAllowedPriceCents) {
      pushToast({
        type: 'error',
        message: 'Selling price cannot be below Minimum Allowed Price floor!',
      });
      return;
    }

    const barcodes = form.barcodesText
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    // If a 10-digit scale barcode was added to a weighing item without PLU, auto-extract PLU from its first 5 digits
    let resolvedPlu = form.plu.trim();
    const firstTenDigitBc = barcodes.find((bc) => /^\d{10}$/.test(bc));
    if (!resolvedPlu && firstTenDigitBc) {
      const parsed10 = parseScaleBarcode(firstTenDigitBc);
      if (parsed10.isWeightBarcode && parsed10.plu) {
        resolvedPlu = parsed10.plu;
      }
    }

    const normalizedPlu = resolvedPlu ? normalizePlu(resolvedPlu) : undefined;
    if (normalizedPlu) {
      const duplicatePluItem = products.find(
        (p) => !p.archived && p.id !== editingId && p.plu && normalizePlu(p.plu) === normalizedPlu
      );
      if (duplicatePluItem) {
        pushToast({
          type: 'error',
          message: `PLU #${normalizedPlu} is already assigned to "${duplicatePluItem.name}". Use a unique PLU number for each scale item.`,
        });
        return;
      }
    }

    const isScaleProduct = form.isWeighted || Boolean(normalizedPlu) || Boolean(firstTenDigitBc);
    const prodId = editingId ?? uid('prod');
    const record: Product = {
      id: prodId,
      sku: form.sku.trim(),
      plu: normalizedPlu,
      name: form.name.trim(),
      nameSi: form.nameSi.trim() || undefined,
      nameTa: form.nameTa.trim() || undefined,
      categoryId: form.categoryId,
      brand: form.brand.trim() || 'FreshMart',
      barcodes,
      unit: isScaleProduct && form.unit === 'pcs' ? 'kg' : form.unit,
      purchaseUnit: form.purchaseUnit.trim() || undefined,
      purchaseToBaseFactor: Math.max(1, parseFloat(form.purchaseToBaseFactor) || 1),
      isService: form.isService,
      isWeighted: isScaleProduct,
      tareWeightKg: Math.max(0, parseFloat(form.tareWeightKg) || 0),
      variantGroup: form.variantGroup.trim() || undefined,
      variantLabel: form.variantLabel.trim() || undefined,
      costCents,
      sellingPriceCents,
      mrpCents: toCents(form.mrp) || sellingPriceCents,
      wholesalePriceCents: form.wholesalePrice ? toCents(form.wholesalePrice) : undefined,
      minAllowedPriceCents,
      taxClass: form.taxClass,
      taxRate: form.taxClass === 'exempt' ? 0 : parseFloat(form.taxRate) || 0,
      reorderLevel: Math.max(0, parseFloat(form.reorderLevel) || 0),
      negativeStockPolicy: form.negativeStockPolicy,
      trackExpiry: form.trackExpiry,
      ageRestricted: form.ageRestricted,
      minAge: form.ageRestricted ? 18 : undefined,
      bottleDepositCents: toCents(form.bottleDeposit) || undefined,
      isFavorite: form.isFavorite,
      emoji: form.emoji || '🛒',
      imageColor: '#10b981',
      archived: false,
      createdAt: new Date().toISOString(),
    };

    await db.products.put(record);

    if (!editingId) {
      const initQty = parseFloat(form.initialStock) || 0;
      if (initQty !== 0 && !record.isService) {
        await db.batches.add({
          id: uid('bat'),
          productId: prodId,
          branchId,
          batchNumber: `INIT-${todayIsoDate()}`,
          costCents,
          mrpCents: record.mrpCents,
          sellingPriceCents,
          qtyOnHand: initQty,
          receivedAt: new Date().toISOString(),
        });
      }
    }

    setShowProductModal(false);
    pushToast({
      type: 'success',
      message: editingId ? `Updated "${record.name}".` : `Created product "${record.name}".`,
    });
  };

  const handleDuplicate = async (p: Product) => {
    const copy: Product = {
      ...p,
      id: uid('prod'),
      sku: `${p.sku}-COPY`,
      name: `${p.name} (Copy)`,
      barcodes: [generateInternalEan13()],
      createdAt: new Date().toISOString(),
    };
    await db.products.add(copy);
    pushToast({ type: 'info', message: `Duplicated "${p.name}".` });
  };

  const handleToggleArchive = async (p: Product) => {
    await db.products.update(p.id, { archived: !p.archived });
    pushToast({
      type: 'info',
      message: p.archived ? `Restored "${p.name}".` : `Archived "${p.name}" (history preserved).`,
    });
  };

  const handleExportCatalog = () => {
    exportRowsToExcel(
      `freshmart-catalog-${todayIsoDate()}.xlsx`,
      'Products',
      ['SKU', 'PLU', 'Name', 'Brand', 'Barcode', 'Unit', 'Cost', 'Price', 'MRP', 'Tax', 'Stock'],
      filteredProducts.map((p) => [
        p.sku,
        p.plu ?? '',
        p.name,
        p.brand,
        p.barcodes[0] ?? '',
        p.unit,
        (p.costCents / 100).toFixed(2),
        (p.sellingPriceCents / 100).toFixed(2),
        (p.mrpCents / 100).toFixed(2),
        p.taxClass,
        summarizeProductStock(batches, p.id, branchId).totalStock,
      ])
    );
    pushToast({ type: 'success', message: 'Exported product catalog to Excel (.xlsx).' });
  };

  const handleDownloadImportTemplate = () => {
    exportRowsToExcel(
      'freshmart-product-import-template.xlsx',
      'ImportTemplate',
      ['SKU', 'Name', 'Brand', 'Barcode', 'Unit', 'Cost', 'Price', 'MRP', 'Stock'],
      [
        ['IMP-901', 'Maliban Gold Marie 100g', 'Maliban', '4791009001001', 'pack', 120, 160, 160, 40],
        ['IMP-902', 'MD Tomato Sauce 350g', 'MD', '4791021003509', 'pcs', 310, 410, 410, 25],
      ]
    );
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = await parseProductImportFile(file);
    setImportRows(parsed);
  };

  const handleCommitImport = async () => {
    const valid = importRows.filter((r) => r.errors.length === 0);
    if (valid.length === 0) return;
    for (const r of valid) {
      const pid = uid('prod');
      await db.products.add({
        id: pid,
        sku: r.sku,
        name: r.name,
        categoryId: categories[0]?.id ?? 'cat_snacks',
        brand: r.brand,
        barcodes: [r.barcode || generateInternalEan13()],
        unit: r.unit as Product['unit'],
        purchaseToBaseFactor: 1,
        isWeighted: r.unit === 'kg',
        tareWeightKg: 0,
        costCents: toCents(r.cost),
        sellingPriceCents: toCents(r.price),
        mrpCents: toCents(r.mrp),
        minAllowedPriceCents: toCents(r.cost),
        taxClass: 'inclusive',
        taxRate: 18,
        reorderLevel: 10,
        negativeStockPolicy: 'inherit',
        trackExpiry: true,
        isFavorite: false,
        emoji: '📦',
        imageColor: '#10b981',
        archived: false,
        createdAt: new Date().toISOString(),
      });
      if (r.stock > 0) {
        await db.batches.add({
          id: uid('bat'),
          productId: pid,
          branchId,
          batchNumber: `IMP-${todayIsoDate()}`,
          costCents: toCents(r.cost),
          mrpCents: toCents(r.mrp),
          sellingPriceCents: toCents(r.price),
          qtyOnHand: r.stock,
          receivedAt: new Date().toISOString(),
        });
      }
    }
    setImportRows([]);
    setShowImportModal(false);
    pushToast({ type: 'success', message: `Imported ${valid.length} products cleanly!` });
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const next: Category = {
      id: uid('cat'),
      name: catName.trim(),
      nameSi: catSi.trim() || undefined,
      nameTa: catTa.trim() || undefined,
      icon: catIcon || '📦',
      color: '#10b981',
      showInQuickKeys: true,
      sortOrder: categories.length + 1,
    };
    await db.categories.add(next);
    setCatName('');
    setCatSi('');
    setCatTa('');
    pushToast({ type: 'success', message: `Added category "${next.name}".` });
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            Grocery Catalog, UOMs, Multi-MRP & Labels
          </h1>
          <p className="text-xs text-slate-500">
            Manage packaged & weighted produce, multi-barcodes, bulk-to-retail conversions, and shelf tags.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            <Upload className="w-4 h-4 text-blue-600" />
            Bulk Excel Import
          </button>
          <button
            type="button"
            onClick={handleExportCatalog}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Product / Service
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'products' as const, label: `Products (${products.filter((p) => !p.archived).length})` },
          { id: 'categories' as const, label: `Categories & Quick-Keys (${categories.length})` },
          { id: 'labels' as const, label: 'Barcode & Shelf-Edge Label Studio (B-11)' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
              tab === item.id
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name (EN/සිං/தமி), SKU, PLU, brand, or barcode..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded accent-emerald-600"
              />
              Show Archived
            </label>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3">Product / Local Name</th>
                  <th className="px-4 py-3">SKU / Barcodes</th>
                  <th className="px-4 py-3">UOM & Flags</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                  <th className="px-4 py-3 text-right">Sell / MRP</th>
                  <th className="px-4 py-3 text-right">Branch Stock</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((p) => {
                  const st = summarizeProductStock(batches, p.id, branchId);
                  return (
                    <tr key={p.id} className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${p.archived ? 'opacity-50' : ''}`}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="text-xl">{p.emoji}</span>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              {p.name}
                              {p.variantLabel && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px]">
                                  {p.variantLabel}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {p.brand}
                              {p.nameSi ? ` · ${p.nameSi}` : ''}
                              {p.nameTa ? ` · ${p.nameTa}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div className="font-bold">{p.sku}</div>
                        <div className="text-slate-500">
                          {p.barcodes.length > 0 ? p.barcodes.join(', ') : p.plu ? `PLU #${p.plu}` : '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">
                            {p.unit}
                            {p.purchaseUnit ? ` (${p.purchaseUnit})` : ''}
                          </span>
                          {p.isWeighted && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                              ⚖ Tare {p.tareWeightKg}kg
                            </span>
                          )}
                          {p.ageRestricted && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">
                              18+
                            </span>
                          )}
                          {p.bottleDepositCents ? (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-800 font-semibold">
                              Deposit {formatMoney(p.bottleDepositCents, sym, 0)}
                            </span>
                          ) : null}
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px]">
                            Neg: {p.negativeStockPolicy}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {formatMoney(p.costCents, sym)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <div className="font-black text-slate-900 dark:text-white">
                          {formatMoney(p.sellingPriceCents, sym)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {p.taxClass} {p.taxRate}%
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-lg font-extrabold ${
                            st.totalStock < 0
                              ? 'bg-red-100 text-red-700'
                              : st.totalStock <= p.reorderLevel
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {st.totalStock} {p.unit}
                        </span>
                        {st.distinctPriceBatches.length > 1 && (
                          <div className="text-[10px] text-blue-600 font-bold mt-0.5">
                            {st.distinctPriceBatches.length} Active MRPs
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 cursor-pointer"
                            title="Edit"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDuplicate(p)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                            title="Duplicate"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleArchive(p)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-amber-600 cursor-pointer"
                            title={p.archived ? 'Restore' : 'Soft-Archive'}
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'categories' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
            <h3 className="font-extrabold mb-3 flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-emerald-600" /> Add Grocery Category
            </h3>
            <form onSubmit={handleAddCategory} className="space-y-3 text-sm">
              <input
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Category Name (English)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                value={catSi}
                onChange={(e) => setCatSi(e.target.value)}
                placeholder="Sinhala Name (Optional · සිංහල)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                value={catTa}
                onChange={(e) => setCatTa(e.target.value)}
                placeholder="Tamil Name (Optional · தமிழ்)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                value={catIcon}
                onChange={(e) => setCatIcon(e.target.value)}
                placeholder="Emoji Icon (e.g. 🥩)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
              >
                + Save Category
              </button>
            </form>
          </div>
          <div className="md:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
            <h3 className="font-extrabold mb-3">Active Categories & Checkout Quick-Keys</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl">{c.icon}</span>
                    <div>
                      <div className="font-bold text-sm">{c.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.nameSi ?? ''} {c.nameTa ? `· ${c.nameTa}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void db.categories.update(c.id, { showInQuickKeys: !c.showInQuickKeys })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      c.showInQuickKeys
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {c.showInQuickKeys ? 'Quick-Key ON' : 'Hidden'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'labels' && (
        <div className="space-y-4">
          <div className="no-print bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-emerald-600" />
              <span className="font-bold text-sm">Label Style:</span>
              <button
                type="button"
                onClick={() => setLabelStyle('barcode_sticker')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  labelStyle === 'barcode_sticker'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800'
                }`}
              >
                Sticky Barcode Labels
              </button>
              <button
                type="button"
                onClick={() => setLabelStyle('shelf_tag')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  labelStyle === 'shelf_tag'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800'
                }`}
              >
                Shelf-Edge Price Tags
              </button>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print Selected Labels ({labelProductIds.length})
            </button>
          </div>

          <div className="no-print flex flex-wrap gap-1.5">
            {products.filter((p) => !p.archived).map((p) => {
              const picked = labelProductIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    setLabelProductIds((prev) =>
                      picked ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                    )
                  }
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    picked
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {p.emoji} {p.name}
                </button>
              );
            })}
          </div>

          <div className="print-area grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-white p-6 rounded-2xl border border-slate-200">
            {products
              .filter((p) => labelProductIds.includes(p.id))
              .map((p) => {
                const code =
                  p.barcodes[0] ||
                  (p.isWeighted && p.plu
                    ? generateTenDigitScaleBarcode(p.plu, 1)
                    : generateInternalEan13());
                return labelStyle === 'barcode_sticker' ? (
                  <div
                    key={p.id}
                    className="border-2 border-dashed border-slate-400 rounded-xl p-3 text-center text-slate-900 bg-white"
                  >
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      {settings?.businessName}
                    </div>
                    <div className="font-extrabold text-xs truncate mt-0.5">{p.name}</div>
                    <div className="text-lg font-black text-emerald-700 tabular-nums">
                      {formatMoney(p.sellingPriceCents, sym)} / {p.unit}
                    </div>
                    <div className="flex justify-center my-1">
                      <BarcodeSvg value={code} height={34} width={1.25} />
                    </div>
                    <div className="text-[9px] text-slate-500">
                      PKD: {todayIsoDate()} · SKU: {p.sku}
                    </div>
                  </div>
                ) : (
                  <div
                    key={p.id}
                    className="border-2 border-slate-900 rounded-xl overflow-hidden text-slate-900 bg-white"
                  >
                    <div className="bg-emerald-600 text-white px-3 py-1 text-[10px] font-black uppercase flex justify-between">
                      <span>{p.brand}</span>
                      <span>{p.sku}</span>
                    </div>
                    <div className="p-3">
                      <div className="font-extrabold text-sm leading-tight">{p.name}</div>
                      {p.nameSi && <div className="text-[11px] text-slate-500">{p.nameSi}</div>}
                      <div className="mt-2 flex items-baseline justify-between">
                        <span className="text-xs font-bold text-slate-500">per {p.unit}</span>
                        <span className="text-2xl font-black tabular-nums">
                          {formatMoney(p.sellingPriceCents, sym)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-3xl w-full p-6 space-y-4 my-auto max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-black text-lg">
                {editingId ? 'Edit Grocery Product' : 'Add New Product / Service'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Product Name (English) *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Emoji / Icon</label>
                <input
                  value={form.emoji}
                  onChange={(e) => setForm({ ...form, emoji: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Sinhala Name (සිංහල)</label>
                <input
                  value={form.nameSi}
                  onChange={(e) => setForm({ ...form, nameSi: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Tamil Name (தமிழ்)</label>
                <input
                  value={form.nameTa}
                  onChange={(e) => setForm({ ...form, nameTa: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Category</label>
                <select
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">SKU *</label>
                <input
                  required
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">
                  PLU Code (Scale Weighing Item · 1–99999)
                </label>
                <input
                  value={form.plu}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 5);
                    setForm((prev) => ({
                      ...prev,
                      plu: digits,
                      isWeighted: digits.length > 0 ? true : prev.isWeighted,
                      unit: digits.length > 0 && prev.unit === 'pcs' ? 'kg' : prev.unit,
                    }));
                  }}
                  placeholder="e.g. 12 (White Rice)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                {form.plu.trim() && (
                  <div className="mt-1 text-[10.5px] font-mono text-emerald-700 dark:text-emerald-400">
                    10-digit scale example (2.565kg):{' '}
                    <strong>{generateTenDigitScaleBarcode(form.plu, 2.565)}</strong>
                  </div>
                )}
              </div>
              <div>
                <label className="font-bold block mb-1">Brand</label>
                <input
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">
                  Barcodes (comma-separated · 10-digit scale barcodes auto-link to PLU)
                </label>
                <div className="flex gap-2">
                  <input
                    value={form.barcodesText}
                    onChange={(e) => {
                      const val = e.target.value;
                      const tokens = val.split(/[,\s]+/).map((t) => t.trim()).filter(Boolean);
                      const tenDigit = tokens.find((t) => /^\d{10}$/.test(t));
                      if (tenDigit && !form.plu.trim()) {
                        const parsed = parseScaleBarcode(tenDigit);
                        if (parsed.isWeightBarcode && parsed.plu) {
                          setForm((prev) => ({
                            ...prev,
                            barcodesText: val,
                            plu: parsed.plu,
                            isWeighted: true,
                            unit: prev.unit === 'pcs' ? 'kg' : prev.unit,
                          }));
                          return;
                        }
                      }
                      setForm({ ...form, barcodesText: val });
                    }}
                    placeholder="e.g. 4791000010015 or 10-digit scale code 0001202565"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        barcodesText: f.barcodesText
                          ? `${f.barcodesText}, ${generateInternalEan13()}`
                          : generateInternalEan13(),
                      }))
                    }
                    className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Auto EAN-13
                  </button>
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Variant Label (B-05)</label>
                <input
                  value={form.variantLabel}
                  onChange={(e) => setForm({ ...form, variantLabel: e.target.value })}
                  placeholder="e.g. 400g / Spicy"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Base Selling Unit</label>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value as Product['unit'] })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {['pcs', 'kg', 'g', 'L', 'ml', 'pack', 'box', 'dozen'].map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Purchase Bulk Unit (B-08)</label>
                <input
                  value={form.purchaseUnit}
                  onChange={(e) => setForm({ ...form, purchaseUnit: e.target.value })}
                  placeholder="e.g. Sack (50 kg)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Bulk → Base Factor</label>
                <input
                  type="number"
                  min="1"
                  value={form.purchaseToBaseFactor}
                  onChange={(e) => setForm({ ...form, purchaseToBaseFactor: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Purchase Cost ({sym})</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Selling Price ({sym}) *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={form.sellingPrice}
                  onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Printed MRP ({sym})</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.mrp}
                  onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Min Allowed Price Floor</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.minAllowedPrice}
                  onChange={(e) => setForm({ ...form, minAllowedPrice: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Tax Class & Rate</label>
                <div className="flex gap-1.5">
                  <select
                    value={form.taxClass}
                    onChange={(e) => setForm({ ...form, taxClass: e.target.value as TaxClass })}
                    className="flex-1 px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="inclusive">Inclusive</option>
                    <option value="exclusive">Exclusive</option>
                    <option value="exempt">Exempt (0%)</option>
                  </select>
                  <input
                    type="number"
                    value={form.taxRate}
                    onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                    className="w-16 px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Negative Stock Policy (I-01)</label>
                <select
                  value={form.negativeStockPolicy}
                  onChange={(e) =>
                    setForm({ ...form, negativeStockPolicy: e.target.value as NegativeStockPolicy })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="inherit">Inherit Branch/Business</option>
                  <option value="allow">Always Allow Below Zero</option>
                  <option value="block">Block Negative Sales</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Auto-Tare Weight (kg)</label>
                <input
                  type="number"
                  step="0.005"
                  value={form.tareWeightKg}
                  onChange={(e) => setForm({ ...form, tareWeightKg: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Bottle Deposit ({sym})</label>
                <input
                  type="number"
                  step="1"
                  value={form.bottleDeposit}
                  onChange={(e) => setForm({ ...form, bottleDeposit: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">
                  {editingId ? 'Reorder Threshold' : 'Initial Stock / Reorder'}
                </label>
                <div className="flex gap-1.5">
                  {!editingId && (
                    <input
                      type="number"
                      step="0.1"
                      placeholder="Init Qty"
                      value={form.initialStock}
                      onChange={(e) => setForm({ ...form, initialStock: e.target.value })}
                      className="w-1/2 px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  )}
                  <input
                    type="number"
                    placeholder="Reorder"
                    value={form.reorderLevel}
                    onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })}
                    className="flex-1 px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-semibold">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isWeighted}
                  onChange={(e) => setForm({ ...form, isWeighted: e.target.checked })}
                />
                Sold by Weight (Scale)
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isFavorite}
                  onChange={(e) => setForm({ ...form, isFavorite: e.target.checked })}
                />
                Show in ★ Favorites
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.trackExpiry}
                  onChange={(e) => setForm({ ...form, trackExpiry: e.target.checked })}
                />
                Track Batch Expiry
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.ageRestricted}
                  onChange={(e) => setForm({ ...form, ageRestricted: e.target.checked })}
                />
                18+ Age Verification Prompt
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isService}
                  onChange={(e) => setForm({ ...form, isService: e.target.checked })}
                />
                Service (No Inventory Track)
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Save Product
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Excel/CSV Import Modal (B-01) */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-lg flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                Bulk Product Import (Excel / CSV)
              </h3>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
              <span>Upload `.xlsx` or `.csv` with columns: SKU, Name, Brand, Barcode, Unit, Cost, Price, MRP, Stock.</span>
              <button
                type="button"
                onClick={handleDownloadImportTemplate}
                className="text-blue-600 font-bold hover:underline cursor-pointer"
              >
                Download Sample Template
              </button>
            </div>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => void handleFileImport(e)}
              className="w-full text-xs file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-emerald-600 file:text-white file:font-bold"
            />
            {importRows.length > 0 && (
              <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-950 font-bold">
                    <tr>
                      <th className="p-2">Row</th>
                      <th className="p-2">Name</th>
                      <th className="p-2">Price</th>
                      <th className="p-2">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {importRows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="p-2">{r.rowNumber}</td>
                        <td className="p-2 font-semibold">{r.name || '—'}</td>
                        <td className="p-2">{r.price}</td>
                        <td className="p-2">
                          {r.errors.length === 0 ? (
                            <span className="text-emerald-600 font-bold">✓ Ready</span>
                          ) : (
                            <span className="text-red-600 font-bold">{r.errors.join('; ')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={importRows.filter((r) => r.errors.length === 0).length === 0}
                onClick={() => void handleCommitImport()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-40 cursor-pointer flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                Import {importRows.filter((r) => r.errors.length === 0).length} Valid Products
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
