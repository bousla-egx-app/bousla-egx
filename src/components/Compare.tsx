import { useEffect, useMemo, useRef, useState } from 'react';
import { GitCompare, Plus, Search, X } from 'lucide-react';
import { api, type ComparePayload, type CompareSeries, type MarketSeries } from '../services/apiService';
import { useApp } from '../store';
import { Card } from './ui';
import { fmt, fmtPct, signClass } from '../utils/format';

type Range = '1M' | '3M' | '6M' | '1Y';
const DAYS: Record<Range, number> = { '1M': 22, '3M': 66, '6M': 132, '1Y': 252 };
const LABEL: Record<Range, string> = { '1M': 'شهر', '3M': '3 شهور', '6M': '6 شهور', '1Y': 'سنة' };
const COLORS = ['#34d399', '#38bdf8', '#fbbf24', '#f472b6', '#a78bfa', '#fb7185'];
const MAX = 4;

export function MultiLine({ series, market, height = 300 }: { series: CompareSeries[]; market: MarketSeries | null; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? el.clientWidth;
      if (w > 0) setWidth(Math.round(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // One shared date axis, so every line sits on the same day even if a stock skipped a session.
  const axis = useMemo(() => {
    const set = new Set<string>();
    series.forEach((s) => s.points.forEach((p) => set.add(p.date)));
    market?.points.forEach((p) => set.add(p.date));
    return [...set].sort();
  }, [series, market]);

  const lines = useMemo(() => {
    const build = (points: { date: string; value: number }[]) => {
      const byDate = new Map(points.map((p) => [p.date, p.value]));
      const vals: (number | null)[] = [];
      let last: number | null = null;
      for (const d of axis) {
        const v = byDate.get(d);
        if (v != null) last = v;
        vals.push(last);
      }
      return vals;
    };
    const out = series.map((s, i) => ({ key: s.ticker, color: COLORS[i % COLORS.length], vals: build(s.points) }));
    if (market?.points?.length) out.push({ key: 'السوق', color: '#94a3b8', vals: build(market.points) });
    return out;
  }, [series, market, axis]);

  if (!lines.length || axis.length < 2) return <p className="py-10 text-center text-sm text-slate-400">لا توجد بيانات كافية للمقارنة</p>;

  const all = lines.flatMap((l) => l.vals.filter((v): v is number => v != null));
  const min = Math.min(...all, 100);
  const max = Math.max(...all, 100);
  const pad = (max - min) * 0.08 || 2;
  const lo = min - pad, hi = max + pad;
  const W = Math.max(280, width), H = height, padR = 40, padT = 12, padB = 22;
  const x = (i: number) => (i / (axis.length - 1)) * (W - padR * 2) + padR;
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const ticks = [lo + (hi - lo) * 0.15, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.85];
  const idx = hover != null ? Math.min(hover, axis.length - 1) : null;
  const labels = [0, Math.floor(axis.length / 3), Math.floor((axis.length * 2) / 3), axis.length - 1];

  const path = (vals: (number | null)[]) => {
    let d = '';
    let started = false;
    vals.forEach((v, i) => {
      if (v == null) return;
      d += `${started ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      started = true;
    });
    return d.trim();
  };

  return (
    <div>
      <div className="relative" dir="ltr" ref={wrap}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} preserveAspectRatio="none"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - r.left) / r.width;
            setHover(Math.round(ratio * (axis.length - 1)));
          }}>
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={padR} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#26345a" strokeDasharray="3 4" strokeWidth="1" />
              <text x={W - padR + 4} y={y(t) + 3} fill="#64748b" fontSize="10" textAnchor="start">{fmt(t, 0)}</text>
            </g>
          ))}
          <line x1={padR} x2={W - padR} y1={y(100)} y2={y(100)} stroke="#475569" strokeWidth="1" />
          {lines.map((l) => (
            <path key={l.key} d={path(l.vals)} fill="none" stroke={l.color} strokeWidth="1.8" strokeLinejoin="round"
              strokeDasharray={l.key === 'السوق' ? '5 4' : undefined} />
          ))}
          {idx != null && <line x1={x(idx)} x2={x(idx)} y1={padT} y2={H - padB} stroke="#64748b" strokeWidth="1" />}
          {labels.map((i) => (
            <text key={i} x={x(i)} y={H - 6} fill="#64748b" fontSize="10" textAnchor={i === 0 ? 'start' : i === axis.length - 1 ? 'end' : 'middle'}>
              {new Date(`${axis[i]}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
            </text>
          ))}
        </svg>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {lines.map((l) => (
          <span key={l.key} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-sm" style={{ background: l.color }} />
            <span className="font-semibold text-slate-200">{l.key}</span>
            {idx != null && <span className="num text-slate-400">{fmt(l.vals[idx] ?? 0, 1)}</span>}
          </span>
        ))}
        <span className="text-[11px] text-slate-500">الأرقام كلها على أساس 100 من أول الفترة</span>
      </div>
    </div>
  );
}

export default function Compare() {
  const app = useApp();
  const [picked, setPicked] = useState<string[]>(['COMI', 'HRHO', 'ETEL']);
  const [range, setRange] = useState<Range>('6M');
  const [data, setData] = useState<ComparePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr(null);
    api.compare(picked, DAYS[range])
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) { setData(null); setErr('تعذر جلب بيانات المقارنة من الخادم'); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [picked, range]);

  const matches = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return [];
    return app.stocks.filter((s) => !picked.includes(s.ticker) &&
      (s.ticker.toLowerCase().includes(term) || s.nameAr.includes(term))).slice(0, 6);
  }, [q, app.stocks, picked]);

  const add = (t: string) => {
    if (picked.length >= MAX || picked.includes(t)) return;
    setPicked([...picked, t]);
    setQ('');
    setAdding(false);
  };

  return (
    <div className="space-y-3">
      <Card>
        <div className="mb-3 flex items-start gap-2">
          <GitCompare size={18} className="mt-0.5 shrink-0 text-emerald-400" />
          <div>
            <h2 className="text-sm font-bold text-slate-100">مقارنة الأسهم بأداء السوق</h2>
            <p className="text-[11px] text-slate-500">حتى {MAX} أسهم مع مؤشر السوق المحسوب، كلها على أساس 100 من أول الفترة</p>
          </div>
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {picked.map((t, i) => (
            <span key={t} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2 py-1 text-xs">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
              <b className="num">{t}</b>
              <button onClick={() => setPicked(picked.filter((x) => x !== t))} aria-label={`إزالة ${t}`} className="text-slate-400 hover:text-white"><X size={12} /></button>
            </span>
          ))}
          {picked.length < MAX && (
            <button className="btn" onClick={() => setAdding((a) => !a)}><Plus size={14} /> أضف سهما</button>
          )}
          <div className="ms-auto flex items-center gap-1">
            {(Object.keys(LABEL) as Range[]).map((r) => (
              <button key={r} onClick={() => setRange(r)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${range === r ? 'bg-emerald-600/20 text-emerald-300 ring-1 ring-emerald-500/40' : 'text-slate-300 hover:bg-ink-700'}`}>
                {LABEL[r]}
              </button>
            ))}
          </div>
        </div>
        {adding && (
          <div className="mb-3">
            <div className="flex items-center gap-2 rounded-lg border border-ink-600 bg-ink-900 px-2">
              <Search size={14} className="text-slate-400" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="اكتب كود السهم أو اسمه" className="w-full bg-transparent py-2 text-sm outline-none placeholder:text-slate-500" />
            </div>
            {matches.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {matches.map((s) => (
                  <button key={s.ticker} onClick={() => add(s.ticker)} className="rounded-lg border border-ink-600 bg-ink-800 px-2 py-1 text-xs hover:bg-ink-700">
                    <b className="num">{s.ticker}</b> <span className="text-slate-400">{s.nameAr}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {err && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-200">{err}</p>}
        {loading && !data && <p className="py-10 text-center text-sm text-slate-400">جارٍ تحميل البيانات…</p>}
        {data && <MultiLine series={data.series} market={data.market} />}
      </Card>

      {data && (
        <Card title="ملخص المقارنة">
          {/* phone: one row per stock, nothing clipped */}
          <div className="space-y-1.5 sm:hidden">
            {data.series.map((s, i) => {
              const live = app.stocks.find((x) => x.ticker === s.ticker);
              return (
                <button key={s.ticker} onClick={() => app.openStock(s.ticker)} className="w-full rounded-lg border border-ink-700/70 bg-ink-900/50 p-2 text-start">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                      <b className="num text-sm text-sky-300">{s.ticker}</b>
                      <span className="max-w-[120px] truncate text-[10px] text-slate-500">{s.nameAr}</span>
                    </span>
                    <span className="num text-sm font-bold">{live ? fmt(live.price) : '—'}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">أداء الفترة <b className={`num ${signClass(s.changePct)}`}>{fmtPct(s.changePct)}</b></span>
                    <span className="text-slate-400">اليوم <b className={`num ${signClass(live?.changePct ?? 0)}`}>{live ? fmtPct(live.changePct) : '—'}</b></span>
                    <span className="text-slate-400">P/E <b className="num">{live?.pe != null ? fmt(live.pe, 1) : '—'}</b></span>
                  </div>
                </button>
              );
            })}
            {data.market && (
              <div className="flex items-center justify-between rounded-lg bg-ink-900/70 p-2 text-[11px]">
                <b>السوق (محسوب)</b>
                <b className={`num ${signClass(data.market.changePct ?? 0)}`}>{data.market.changePct == null ? '—' : fmtPct(data.market.changePct)}</b>
              </div>
            )}
          </div>
          <div className="tbl-wrap hidden sm:block">
            <table className="w-full">
              <thead><tr className="border-b border-ink-600/60"><th>السهم</th><th>السعر</th><th>التغير اليوم</th><th>أداء الفترة</th><th>P/E</th><th>التقييم الفني</th></tr></thead>
              <tbody>
                {data.series.map((s, i) => {
                  const live = app.stocks.find((x) => x.ticker === s.ticker);
                  return (
                    <tr key={s.ticker} className="cursor-pointer border-b border-ink-700/50 last:border-0 hover:bg-ink-700/40" onClick={() => app.openStock(s.ticker)}>
                      <td className="!px-2">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="inline-block h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                          <b className="num text-sky-300">{s.ticker}</b>
                        </span>
                        <div className="max-w-[160px] truncate text-[10px] text-slate-500">{s.nameAr}</div>
                      </td>
                      <td className="!px-2 text-end"><span className="num">{live ? fmt(live.price) : '—'}</span></td>
                      <td className={`!px-2 text-end font-semibold ${signClass(live?.changePct ?? 0)}`}><span className="num">{live ? fmtPct(live.changePct) : '—'}</span></td>
                      <td className={`!px-2 text-end font-semibold ${signClass(s.changePct)}`}><span className="num">{fmtPct(s.changePct)}</span></td>
                      <td className="!px-2 text-end"><span className="num">{live?.pe != null ? fmt(live.pe, 1) : 'غير متاح'}</span></td>
                      <td className="!px-2 text-end text-xs font-semibold">{live?.technical?.label ?? '—'}</td>
                    </tr>
                  );
                })}
                {data.market && (
                  <tr className="bg-ink-900/60">
                    <td className="!px-2 font-semibold">السوق (محسوب)</td>
                    <td className="!px-2 text-end text-slate-500">—</td>
                    <td className="!px-2 text-end text-slate-500">—</td>
                    <td className={`!px-2 text-end font-semibold ${signClass(data.market.changePct ?? 0)}`}><span className="num">{data.market.changePct == null ? '—' : fmtPct(data.market.changePct)}</span></td>
                    <td className="!px-2 text-end text-slate-500">—</td>
                    <td className="!px-2 text-end text-slate-500">—</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-slate-500">المؤشر المحسوب هو متوسط متساوي الأوزان لإغلاقات الأسهم الـ32 في الماسح، وليس مؤشر EGX 30 الرسمي (Yahoo لا ينشر تاريخ المؤشر). الأداء محسوب من الإغلاقات الحقيقية بدون تعديل التوزيعات.</p>
        </Card>
      )}
    </div>
  );
}
