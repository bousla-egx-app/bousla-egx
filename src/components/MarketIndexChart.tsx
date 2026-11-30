import { useEffect, useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import { api, type MarketSeries } from '../services/apiService';
import { Card } from './ui';
import { fmt, fmtPct, signClass } from '../utils/format';

const RANGES = [
  { days: 22, label: 'شهر' },
  { days: 66, label: '3 شهور' },
  { days: 132, label: '6 شهور' },
  { days: 252, label: 'سنة' },
];

/** The computed equal-weighted market index: real closes from every stock in the scanner, no invented history. */
export default function MarketIndexChart() {
  const [days, setDays] = useState(132);
  const [data, setData] = useState<MarketSeries | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    api.marketSeries(days)
      .then((d) => { if (alive) { setData(d); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [days]);

  const chart = useMemo(() => {
    const pts = data?.points ?? [];
    if (pts.length < 2) return null;
    const vals = pts.map((p) => p.value);
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const span = hi - lo || 1;
    const W = 1000, H = 120, pad = 6;
    const x = (i: number) => (i / (pts.length - 1)) * (W - pad * 2) + pad;
    const y = (v: number) => pad + (1 - (v - lo) / span) * (H - pad * 2);
    const line = pts.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');
    const area = `${pad},${H - pad} ${line} ${W - pad},${H - pad}`;
    const up = (data?.changePct ?? 0) >= 0;
    return { line, area, up, first: pts[0].date, last: pts[pts.length - 1].date, lastValue: vals[vals.length - 1] };
  }, [data]);

  if (failed || !data) return null;

  return (
    <Card className="!p-3">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Activity size={15} className="text-emerald-400" />
          <b className="text-sm">مؤشر السوق المحسوب</b>
          <span className={`num text-sm font-bold ${signClass(data.changePct ?? 0)}`}>{data.changePct == null ? '' : fmtPct(data.changePct)}</span>
          <span className="text-[10px] text-slate-500">({data.coverage} سهما)</span>
        </div>
        <div className="flex items-center gap-1">
          {RANGES.map((r) => (
            <button key={r.days} onClick={() => setDays(r.days)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${days === r.days ? 'bg-emerald-600/20 text-emerald-300 ring-1 ring-emerald-500/40' : 'text-slate-400 hover:bg-ink-700'}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>
      {chart && (
        <>
          <div dir="ltr">
            <svg viewBox="0 0 1000 120" className="h-[90px] w-full sm:h-[120px]" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="mi" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={chart.up ? '#34d399' : '#fb7185'} stopOpacity="0.35" />
                  <stop offset="100%" stopColor={chart.up ? '#34d399' : '#fb7185'} stopOpacity="0" />
                </linearGradient>
              </defs>
              <polygon points={chart.area} fill="url(#mi)" />
              <polyline points={chart.line} fill="none" stroke={chart.up ? '#34d399' : '#fb7185'} strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span className="num">{chart.first}</span>
            <span className="num">آخر قيمة {fmt(chart.lastValue, 1)}</span>
            <span className="num">{chart.last}</span>
          </div>
        </>
      )}
      <p className="mt-1 text-[10px] leading-4 text-slate-500">محسوب من إغلاقات الأسهم الـ{data.coverage} الحقيقية (متوسط متساوي الأوزان)، وليس مؤشر EGX 30 الرسمي.</p>
    </Card>
  );
}
