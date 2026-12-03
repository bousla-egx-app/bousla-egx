import { useMemo, type ReactNode } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, Flame, Gauge, Globe2, Newspaper, TrendingUp } from 'lucide-react';
import { useApp } from '../store';
import { Badge, Card } from './ui';
import MarketIndexChart from './MarketIndexChart';
import IntradayChart from './IntradayChart';
import { fmt, fmtPct, signClass } from '../utils/format';
import type { Mover } from '../types';

const tileClass = (v: number) => {
  if (v >= 3) return 'bg-emerald-600/80 text-white';
  if (v >= 1.5) return 'bg-emerald-600/55 text-emerald-50';
  if (v > 0.4) return 'bg-emerald-600/30 text-emerald-100';
  if (v > -0.4) return 'bg-ink-700/70 text-slate-200';
  if (v > -1.5) return 'bg-rose-600/30 text-rose-100';
  if (v > -3) return 'bg-rose-600/55 text-rose-50';
  return 'bg-rose-600/80 text-white';
};

function Movers({ title, rows, icon, openStock }: { title: string; rows: Mover[]; icon: ReactNode; openStock: (t: string) => void }) {
  return (
    <Card title={<span className="flex items-center gap-1.5">{icon}{title}</span>} className="!p-3">
      <div className="tbl-wrap"><table className="w-full">
        <tbody>
          {rows.map((m) => (
            <tr key={m.ticker} className="cursor-pointer border-b border-ink-700/50 last:border-0 hover:bg-ink-700/40" onClick={() => openStock(m.ticker)}>
              <td className="!px-1 !py-1.5">
                <div className="num text-sm font-bold text-sky-300">{m.ticker}</div>
                <div className="max-w-[120px] truncate text-[10px] text-slate-500">{m.nameAr}</div>
              </td>
              <td className="!px-1 !py-1.5 text-end"><span className="num text-sm">{fmt(m.price)}</span></td>
              <td className={`!px-1 !py-1.5 text-end text-sm font-bold ${signClass(m.changePct)}`}><span className="num">{fmtPct(m.changePct)}</span></td>
              <td className="!px-1 !py-1.5 text-end"><span className="text-[10px] text-slate-500">{m.signal ?? ''}</span></td>
            </tr>
          ))}
          {!rows.length && <tr><td className="py-3 text-center text-xs text-slate-500">لا توجد بيانات</td></tr>}
        </tbody>
      </table></div>
    </Card>
  );
}

export default function MarketOverview() {
  const { overview, stocks, news, macro, openStock, backend, asOf, syncNow } = useApp();
  const egx = overview?.indices.find((i) => i.key === 'egx30');
  const b = overview?.breadth;
  const advPct = b && b.total ? (b.advancers / b.total) * 100 : 50;

  type Headline = { id: string; title: string; source: string; date: string; ticker?: string; impact?: number; tag?: string; url?: string };
  const headlines = useMemo<Headline[]>(() => {
    const seen = new Set<string>();
    const out: Headline[] = [];
    const push = (h: Headline) => {
      const key = h.title.slice(0, 60);
      if (seen.has(key)) return;
      seen.add(key);
      out.push(h);
    };
    [...news].sort((x, y) => (y.date || '').localeCompare(x.date || '')).forEach((n) => push({ id: n.id, title: n.title, source: n.source, date: n.date, ticker: n.ticker, impact: n.impact, url: n.url }));
    macro.forEach((m) => push({ id: m.id, title: m.title, source: m.source ?? 'أخبار عالمية', date: (m.timestamp || '').slice(0, 10), ticker: m.tickers?.[0], tag: m.category, url: m.url }));
    return out.slice(0, 8);
  }, [news, macro]);

  if (!overview || !b || !b.total) {
    return (
      <Card>
        <p className="text-center font-bold">{backend.checking ? 'جاري تحميل نظرة السوق...' : 'لا توجد بيانات سوق بعد'}</p>
        <p className="mt-1 text-center text-xs text-slate-400">نظرة السوق تُحسب من أسعار حقيقية فقط. اضغط "تحديث السوق الآن" بعد لحظات.</p>
        {backend.online && <div className="mt-3 text-center"><button className="btn btn-primary" onClick={() => void syncNow()}>تحديث السوق الآن</button></div>}
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <IntradayChart />
      <MarketIndexChart />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-3">
          <div className="flex items-center justify-between text-xs text-slate-400"><span>مؤشر EGX 30</span><Gauge size={14} /></div>
          <div className="mt-1 num text-2xl font-extrabold">{egx ? fmt(egx.price, 0) : '—'}</div>
          <div className={`num text-sm font-bold ${signClass(egx?.changePct ?? 0)}`}>{egx?.changePct == null ? 'التغير غير متاح' : fmtPct(egx.changePct)}</div>
          <div className="mt-1 text-[10px] text-slate-500">مستوى رسمي من Yahoo · {egx?.asOf ?? '—'}</div>
        </div>
        <div className="card p-3">
          <div className="flex items-center justify-between text-xs text-slate-400"><span>متوسط أداء السوق</span><Activity size={14} /></div>
          <div className={`mt-1 num text-2xl font-extrabold ${signClass(overview.equalWeightChangePct ?? 0)}`}>{overview.equalWeightChangePct == null ? '—' : fmtPct(overview.equalWeightChangePct)}</div>
          <div className="text-[11px] text-slate-500">متوسط تغير {overview.coverage} سهما بالتساوي</div>
        </div>
        <div className="card p-3">
          <div className="flex items-center justify-between text-xs text-slate-400"><span>قيمة التداول</span><Flame size={14} /></div>
          <div className="mt-1 num text-2xl font-extrabold">{overview.totalTurnover ? `${fmt(overview.totalTurnover / 1e6, 1)}م` : '—'}</div>
          <div className="text-[11px] text-slate-500">جنيه · مجموع السعر × الحجم</div>
        </div>
        <div className="card p-3">
          <div className="flex items-center justify-between text-xs text-slate-400"><span>السوق الآن</span><TrendingUp size={14} /></div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="num text-2xl font-extrabold text-emerald-400">{b.advancers}</span>
            <span className="text-xs text-slate-500">صاعد</span>
            <span className="num text-2xl font-extrabold text-rose-400">{b.decliners}</span>
            <span className="text-xs text-slate-500">هابط</span>
          </div>
          <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-rose-500/70">
            <div className="h-2 bg-emerald-500" style={{ width: `${advPct}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-500"><span>صاعد <span className="num">{b.advancers}</span></span><span>ثابت <span className="num">{b.flat}</span></span><span>هابط <span className="num">{b.decliners}</span></span></div>
        </div>
      </div>

      <Card title={<span className="flex items-center gap-1.5"><Activity size={16} /> خريطة القطاعات (متوسط التغير اليومي)</span>} right={<span className="text-[11px] text-slate-500">{overview.sectors.length} قطاعا · {overview.coverage} سهما</span>}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {overview.sectors.map((s) => (
            <div key={s.sector} className={`rounded-lg p-2.5 ${tileClass(s.avgChangePct)}`}>
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-xs font-bold">{s.sector}</span>
                <span className="num shrink-0 text-sm font-extrabold">{fmtPct(s.avgChangePct)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] opacity-80">
                <span><span className="num">{s.count}</span> سهم</span>
                <span>أفضل: <b className="num">{s.best}</b></span>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-3">
        <Movers title="أكبر الرابحين" rows={overview.movers.gainers} icon={<ArrowUpRight size={15} className="text-emerald-400" />} openStock={openStock} />
        <Movers title="أكبر الخاسرين" rows={overview.movers.losers} icon={<ArrowDownRight size={15} className="text-rose-400" />} openStock={openStock} />
        <Movers title="الأكثر نشاطا" rows={overview.movers.active} icon={<Flame size={15} className="text-amber-400" />} openStock={openStock} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-1.5"><Newspaper size={16} /> أهم الأخبار</span>} right={<span className="text-[11px] text-slate-500"><span className="num">{headlines.length}</span> عنوانا</span>}>
          <ul className="space-y-2">
            {headlines.map((n) => (
              <li key={n.id} className="flex items-start gap-2 border-b border-ink-700/50 pb-2 last:border-0">
                {n.impact != null
                  ? <Badge color={n.impact > 0 ? 'emerald' : n.impact < 0 ? 'rose' : 'slate'}><span className="num">{n.impact > 0 ? '+' : ''}{n.impact}</span></Badge>
                  : <Badge color="sky">{n.tag ?? 'عالمي'}</Badge>}
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-5 text-slate-200">{n.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                    <span>{n.source}</span><span className="num">{n.date}</span>
                    {n.ticker && <button className="num text-sky-300 hover:underline" onClick={() => openStock(n.ticker!)}>{n.ticker}</button>}
                    {n.url && <a className="text-sky-300 hover:underline" href={n.url} target="_blank" rel="noreferrer">المصدر</a>}
                  </div>
                </div>
              </li>
            ))}
            {!headlines.length && <li className="py-3 text-center text-xs text-slate-500">لا توجد أخبار محفوظة بعد</li>}
          </ul>
        </Card>
        <Card title={<span className="flex items-center gap-1.5"><Globe2 size={16} /> أفضل 5 أسهم حسب التقييم الفني</span>}>
          <div className="tbl-wrap"><table className="w-full">
            <thead><tr className="border-b border-ink-600/60"><th>السهم</th><th>السعر</th><th>التغير</th><th>RSI</th><th>التقييم الفني</th></tr></thead>
            <tbody>
              {[...stocks].sort((x, y) => (y.technical?.score ?? 0) - (x.technical?.score ?? 0)).slice(0, 5).map((s) => (
                <tr key={s.ticker} className="cursor-pointer border-b border-ink-700/50 last:border-0 hover:bg-ink-700/40" onClick={() => openStock(s.ticker)}>
                  <td className="!px-2"><span className="num font-bold text-sky-300">{s.ticker}</span><div className="max-w-[140px] truncate text-[10px] text-slate-500">{s.nameAr}</div></td>
                  <td className="!px-2 text-end"><span className="num">{fmt(s.price)}</span></td>
                  <td className={`!px-2 text-end font-semibold ${signClass(s.changePct)}`}><span className="num">{fmtPct(s.changePct)}</span></td>
                  <td className="!px-2 text-end"><span className="num">{fmt(s.rsi, 0)}</span></td>
                  <td className="!px-2 text-end text-xs font-semibold">{s.technical?.label ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <p className="mt-2 text-[10px] text-slate-500">آخر تحديث للسوق: <span className="num">{asOf ? new Date(asOf).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }) : '—'}</span> · أسعار متأخرة نحو 15 دقيقة</p>
        </Card>
      </div>
      <p className="text-[11px] text-slate-500">قيمة التداول محسوبة من السعر × الحجم لكل سهم، وليست القيمة الرسمية المتداولة. خريطة القطاعات متوسط تغير أسهم القطاع في آخر جلسة، والتصنيف القطاعي يدوي.</p>
    </div>
  );
}
