import { useMemo } from 'react';
import { CalendarDays, Coins } from 'lucide-react';
import { useApp } from '../store';
import { Card, Disclaimer } from './ui';
import { fmt } from '../utils/format';

type Ev = { ticker: string; name: string; date: Date; kind: 'earnings' | 'exdiv' };
const parse = (s?: string | null) => { if (!s) return null; const d = new Date(s); return Number.isNaN(d.getTime()) ? null : d; };
const dayLabel = (d: Date) => d.toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' });

export default function Calendar() {
  const { stocks, openStock } = useApp();
  const { upcoming, recent, yieldTop } = useMemo(() => {
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const evs: Ev[] = [];
    for (const s of stocks) {
      const name = s.nameAr ?? s.ticker;
      const e = parse(s.earningsDate); if (e) evs.push({ ticker: s.ticker, name, date: e, kind: 'earnings' });
      const x = parse(s.dividends?.nextExDate) ?? parse(s.exDividendDate); if (x) evs.push({ ticker: s.ticker, name, date: x, kind: 'exdiv' });
    }
    const up = evs.filter((e) => e.date >= now).sort((a, b) => +a.date - +b.date);
    const rec = evs.filter((e) => e.date < now && +now - +e.date < 90 * 864e5).sort((a, b) => +b.date - +a.date);
    const y = stocks.filter((s) => (s.dividendYield ?? 0) > 0).sort((a, b) => (b.dividendYield ?? 0) - (a.dividendYield ?? 0)).slice(0, 12);
    return { upcoming: up, recent: rec, yieldTop: y };
  }, [stocks]);
  const row = (e: Ev) => (
    <button key={e.ticker + e.kind + +e.date} onClick={() => openStock(e.ticker)} className="flex w-full items-center justify-between gap-2 border-t border-ink-700/60 py-2 text-start text-sm first:border-t-0 hover:bg-ink-800/60">
      <span><b className="text-slate-100">{e.ticker}</b> <span className="text-[11px] text-slate-400">{e.name}</span></span>
      <span className="flex items-center gap-2 text-xs">
        <span className={e.kind === 'earnings' ? 'text-sky-300' : 'text-amber-300'}>{e.kind === 'earnings' ? 'نتائج أعمال' : 'استحقاق توزيعات'}</span>
        <span className="text-slate-400">{dayLabel(e.date)}</span>
      </span>
    </button>
  );
  return (
    <div className="space-y-4">
      <Card>
        <h2 className="mb-1 flex items-center gap-2 text-base font-bold"><CalendarDays size={16} /> تقويم الأحداث</h2>
        <p className="mb-3 text-[11px] text-slate-400">مواعيد من بيانات الشركات المتاحة مجانًا (StockAnalysis/Yahoo). المواعيد قد تتغير، وتأكد من إعلان الشركة الرسمي.</p>
        {upcoming.length ? upcoming.map(row) : <p className="text-sm text-slate-400">لا توجد مواعيد قادمة في البيانات المتاحة.</p>}
      </Card>
      {recent.length > 0 && (
        <Card>
          <h3 className="mb-2 text-sm font-bold text-slate-300">آخر 90 يومًا</h3>
          {recent.map(row)}
        </Card>
      )}
      <Card>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-bold"><Coins size={14} /> أعلى عائد توزيعات (من الأسهم المتابَعة)</h3>
        {yieldTop.length ? yieldTop.map((s) => (
          <button key={s.ticker} onClick={() => openStock(s.ticker)} className="flex w-full items-center justify-between border-t border-ink-700/60 py-2 text-sm first:border-t-0 hover:bg-ink-800/60">
            <span><b>{s.ticker}</b> <span className="text-[11px] text-slate-400">{s.nameAr}</span></span>
            <span className="text-emerald-300"><span className="num">{fmt(s.dividendYield ?? 0, 2)}%</span></span>
          </button>
        )) : <p className="text-sm text-slate-400">لا توجد بيانات توزيعات.</p>}
      </Card>
      <Disclaimer />
    </div>
  );
}
