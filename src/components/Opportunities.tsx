import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { Card } from './ui';
import { opportunityScore } from '../engine/opportunity';
import { buildTradeCard } from '../engine/tradeCard';
import { fmt, fmtPct, signClass } from '../utils/format';

/** Ranks every stock we hold full data for by the transparent opportunity score. Click a row for its components. */
export default function Opportunities() {
  const { stocks, openStock } = useApp();
  const [sector, setSector] = useState('الكل');
  const rows = useMemo(() => stocks.map((s) => ({ s, o: opportunityScore(s), t: buildTradeCard(s) }))
    .filter((r) => r.o.label !== 'غير متاح').sort((a, b) => b.o.total - a.o.total), [stocks]);
  const sectors = useMemo(() => ['الكل', ...Array.from(new Set(rows.map((r) => r.s.sector))).sort()], [rows]);
  const shown = rows.filter((r) => sector === 'الكل' || r.s.sector === sector).slice(0, 60);
  return (
    <Card title="ترتيب الفرص (درجة شفافة بأوزان معلنة)" right={
      <select className="input !py-1 text-sm" value={sector} onChange={(e) => setSector(e.target.value)} aria-label="القطاع">{sectors.map((x) => <option key={x}>{x}</option>)}</select>}>
      <div className="tbl-wrap"><table className="w-full text-sm">
        <thead><tr className="text-slate-400"><th className="text-start">السهم</th><th>القطاع</th><th>السعر</th><th>التغير</th><th>الدرجة</th><th>R:R</th><th>أقوى مكوّن</th></tr></thead>
        <tbody>{shown.map(({ s, o, t }) => {
          const best = [...o.components].filter((c) => c.score != null).sort((a, b) => (b.score as number) - (a.score as number))[0];
          return (
            <tr key={s.ticker} className="cursor-pointer border-b border-ink-700/50 hover:bg-ink-700/40" onClick={() => openStock(s.ticker)}>
              <td><div className="num font-bold text-sky-300">{s.ticker}</div><div className="max-w-[140px] truncate text-[10px] text-slate-500">{s.nameAr}</div></td>
              <td className="text-xs text-slate-400">{s.sector}</td>
              <td><span className="num">{fmt(s.price)}</span></td>
              <td className={signClass(s.changePct)}><span className="num">{fmtPct(s.changePct)}</span></td>
              <td><span className="num font-bold">{o.total}</span> <span className="text-[11px] text-slate-400">{o.label}</span></td>
              <td><span className="num">{t ? t.rr.toFixed(1) : '—'}</span></td>
              <td className="text-xs text-slate-300">{best ? `${best.label} ${best.score}` : '—'}</td>
            </tr>);
        })}</tbody>
      </table></div>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">الدرجة تجمع الاتجاه والزخم والسيولة والتقييم والجودة والمخاطرة/العائد. المكوّنات بلا بيانات حقيقية تُستبعد. ليست توصية استثمار.</p>
    </Card>
  );
}
