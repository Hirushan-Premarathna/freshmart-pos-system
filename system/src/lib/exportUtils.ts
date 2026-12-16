// Export Utilities: Branded PDF (jsPDF), Formatted Excel (.xlsx), CSV, and Bulk Excel Import Parser (B-01, L-06)

import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportRowsToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number)[][]
) {
  const wsData = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportTableToPdf(options: {
  filename: string;
  businessName: string;
  title: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number)[][];
  footerSummary?: string[];
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 54, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(options.businessName, 36, 28);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Generated: ${new Date().toLocaleString()}`, 36, 44);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(options.title, 36, 82);

  if (options.subtitle) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(options.subtitle, 36, 98);
  }

  autoTable(doc, {
    startY: options.subtitle ? 112 : 96,
    head: [options.headers],
    body: options.rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 36, right: 36 },
  });

  if (options.footerSummary && options.footerSummary.length > 0) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 400;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    let y = finalY + 24;
    for (const line of options.footerSummary) {
      doc.text(line, 36, y);
      y += 16;
    }
  }

  doc.save(options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`);
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ImportedProductRow {
  rowNumber: number;
  sku: string;
  name: string;
  brand: string;
  barcode: string;
  unit: string;
  cost: number;
  price: number;
  mrp: number;
  stock: number;
  errors: string[];
}

export async function parseProductImportFile(file: File): Promise<ImportedProductRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

  return raw.map((row, idx) => {
    const sku = String(row.SKU ?? row.sku ?? `IMP-${idx + 100}`).trim();
    const name = String(row.Name ?? row.name ?? row.Product ?? '').trim();
    const brand = String(row.Brand ?? row.brand ?? 'House Brand').trim();
    const barcode = String(row.Barcode ?? row.barcode ?? '').trim();
    const unit = String(row.Unit ?? row.unit ?? 'pcs').trim().toLowerCase();
    const cost = parseFloat(String(row.Cost ?? row.cost ?? '0'));
    const price = parseFloat(String(row.Price ?? row.price ?? row.SellingPrice ?? '0'));
    const mrp = parseFloat(String(row.MRP ?? row.mrp ?? price));
    const stock = parseFloat(String(row.Stock ?? row.stock ?? '0'));

    const errors: string[] = [];
    if (!name) errors.push('Missing product name');
    if (!Number.isFinite(price) || price <= 0) errors.push('Selling price must be > 0');
    if (!Number.isFinite(cost) || cost < 0) errors.push('Cost cannot be negative');
    if (price < cost) errors.push('Selling price is below purchase cost');

    return {
      rowNumber: idx + 2,
      sku,
      name,
      brand,
      barcode,
      unit: ['pcs', 'kg', 'g', 'l', 'ml', 'pack', 'box', 'dozen'].includes(unit)
        ? (unit === 'l' ? 'L' : unit)
        : 'pcs',
      cost: Number.isFinite(cost) ? cost : 0,
      price: Number.isFinite(price) ? price : 0,
      mrp: Number.isFinite(mrp) && mrp > 0 ? mrp : Number.isFinite(price) ? price : 0,
      stock: Number.isFinite(stock) ? stock : 0,
      errors,
    };
  });
}
