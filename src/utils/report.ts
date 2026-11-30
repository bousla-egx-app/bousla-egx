import type { Stock } from '../types';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const n = (v: number | null | undefined, d = 2) => (v == null || Number.isNaN(v) ? null : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));

/** Builds a self-contained printable report. Rows with no real data are left out, not filled with placeholders. */
export function stockReportHtml(s: Stock, score?: { total: number; signal: string }): string {
  const rows: [string, string | null][] = [
    ['السعر', n(s.price)], ['التغير اليومي', s.changePct != null ? `${n(s.changePct)}%` : null], ['آخر شمعة', s.lastBarDate ?? null],
    ['أعلى / أدنى 52 أسبوع', s.high52 != null && s.low52 != null ? `${n(s.high52)} / ${n(s.low52)}` : null],
    ['P/E', s.pe != null && s.pe > 0 ? n(s.pe, 1) : null], ['P/B', s.pb != null ? n(s.pb) : null], ['ربحية السهم', s.eps != null ? n(s.eps) : null],
    ['ROE', s.roe != null ? `${n(s.roe, 1)}%` : null], ['القيمة السوقية (مليار)', s.marketCap != null ? n(s.marketCap / 1e9, 1) : null],
    ['عائد التوزيعات', s.dividendYield != null ? `${n(s.dividendYield, 2)}%` : null],
    ['RSI 14', n(s.rsi, 1)], ['MA 20 / 50 / 200', [s.ma20, s.ma50, s.ma200].map((v) => n(v) ?? '—').join(' / ')],
    ['MACD', s.macd ? `${n(s.macd.macd, 3)} (إشارة ${n(s.macd.signal, 3)})` : null],
    ['Stochastic K / D', s.stochastic ? `${n(s.stochastic.k, 1)} / ${n(s.stochastic.d, 1)}` : null],
    ['ADX / +DI / -DI', s.adx14 ? `${n(s.adx14.adx, 1)} / ${n(s.adx14.plusDI, 1)} / ${n(s.adx14.minusDI, 1)}` : null],
    ['الدعم / المقاومة', `${n(s.support)} / ${n(s.resistance)}`],
    ['عائد أسبوع / شهر / 3 شهور / سنة', [s.r1w, s.r1m, s.r3m, s.r1y].map((v) => (v == null ? '—' : `${n(v, 1)}%`)).join(' / ')],
    ['التقييم الفني', s.technical?.label ?? null], ['درجة بوصلة', score ? `${n(score.total, 1)} (${score.signal})` : null],
  ];
  const body = rows.filter(([, v]) => v != null && v !== '').map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(s.ticker)} - تقرير</title>
<style>body{font-family:Tahoma,Arial,sans-serif;margin:28px;color:#111}h1{margin:0 0 4px;font-size:22px}p.sub{margin:0 0 16px;color:#555;font-size:13px}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid #ccc;padding:6px 10px;text-align:start}th{background:#f3f4f6;width:40%}
.note{margin-top:18px;font-size:11px;color:#666;line-height:1.7}@media print{body{margin:12mm}}</style></head><body>
<h1>${esc(s.ticker)} · ${esc(s.nameAr)}</h1><p class="sub">${esc(s.index)} · ${esc(s.sector)} · أُنشئ في ${esc(new Date().toLocaleString('ar-EG'))}</p>
<table>${body}</table>
<p class="note">بيانات غير رسمية من مصادر مجانية، الأسعار متأخرة وقد تختلف عن شاشة البورصة. الأرقام المحسوبة (RSI وMACD والمتوسطات) من إغلاقات حقيقية. هذا التقرير للمعلومات فقط وليس توصية استثمارية مرخصة.</p>
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`;
}

export function openReport(s: Stock, score?: { total: number; signal: string }): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open(); w.document.write(stockReportHtml(s, score)); w.document.close();
  return true;
}
