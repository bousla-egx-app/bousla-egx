import * as XLSX from 'xlsx';

export interface ImportedQuote { ticker: string; price: number; changePercent?: number; volume?: number }
export interface ImportResult { quotes: ImportedQuote[]; errors: string[] }

export const CSV_COLUMNS = ['ticker', 'price', 'changePercent', 'volume'] as const;

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,%\s]/g, ''));
  return Number.isFinite(n) ? n : undefined;
};

export function parseRows(rows: Record<string, unknown>[]): ImportResult {
  const quotes: ImportedQuote[] = [];
  const errors: string[] = [];
  rows.forEach((raw, i) => {
    const r: Record<string, unknown> = {};
    for (const k of Object.keys(raw)) r[k.trim().toLowerCase()] = raw[k];
    const ticker = String(r['ticker'] ?? '').trim().toUpperCase();
    const price = num(r['price']);
    if (!ticker) { errors.push(`سطر ${i + 2}: لا يوجد ticker`); return; }
    if (price === undefined || price <= 0) { errors.push(`سطر ${i + 2} (${ticker}): السعر غير صالح`); return; }
    quotes.push({ ticker, price, changePercent: num(r['changepercent']), volume: num(r['volume']) });
  });
  return { quotes, errors };
}

export async function parseQuoteFile(file: File): Promise<ImportResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return { quotes: [], errors: ['الملف فارغ'] };
  return parseRows(XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' }));
}

export function downloadTemplate() {
  const csv = 'ticker,price,changePercent,volume\nCOMI,93.10,0.76,3100000\nTMGH,65.40,0.93,5200000\nSWDY,68.00,1.19,6000000\n';
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'egx_quotes_template.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

export function exportRows(rows: Record<string, unknown>[], name: string, fmt: 'xlsx' | 'csv', sheetName = 'Sheet1') {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  if (fmt === 'xlsx') {
    XLSX.writeFile(wb, `${name}.xlsx`);
  } else {
    const csv = '\ufeff' + XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
