import { useEffect, useMemo, useRef, useState } from 'react';
import type { Bar } from '../types';
import { fmt, fmtInt, fmtPct } from '../utils/format';
import { computeFib } from '../engine/fibonacci';
import { adxSeries, ichimoku, stochSeries, heikinAshi, macdSeries, resample, rsiSeries, supportResistance, type Tf } from '../engine/ta';
import { detectPatterns } from '../engine/patterns';
import type { Plan } from '../engine/plan';

type Range = '1M' | '3M' | '6M' | '1Y';
const RANGE_DAYS: Record<Range, number> = { '1M': 22, '3M': 66, '6M': 132, '1Y': 252 };
const RANGE_LABEL: Record<Range, string> = { '1M': 'شهر', '3M': '3 شهور', '6M': '6 شهور', '1Y': 'سنة' };

function smaSeries(closes: number[], period: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i];
    if (i >= period) sum -= closes[i - period];
    out.push(i >= period - 1 ? sum / period : null);
  }
  return out;
}

function bollingerSeries(closes: number[], period = 20, mult = 2) {
  const mid = smaSeries(closes, period);
  const upper: (number | null)[] = [];
  const lower: (number | null)[] = [];
  for (let i = 0; i < closes.length; i++) {
    const m = mid[i];
    if (m == null) { upper.push(null); lower.push(null); continue; }
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) sq += (closes[j] - m) ** 2;
    const sd = Math.sqrt(sq / period);
    upper.push(m + mult * sd);
    lower.push(m - mult * sd);
  }
  return { mid, upper, lower };
}

const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
};

export default function CandleChart({ bars: rawBars, height = 380, plan = null }: { bars: Bar[]; height?: number; plan?: Plan | null }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  const [range, setRange] = useState<Range>('6M');
  const [ma, setMa] = useState({ ma20: true, ma50: true, ma200: false });
  const [bb, setBb] = useState(false);
  const [fibOn, setFibOn] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [planOn, setPlanOn] = useState(true);
  const [tf, setTf] = useState<Tf>('D');
  const [ha, setHa] = useState(false);
  const [sr, setSr] = useState(false);
  const [pat, setPat] = useState(false);
  const [ich, setIch] = useState(false);
  const [sub, setSub] = useState<'none' | 'rsi' | 'macd' | 'stoch' | 'adx'>('none');
  const baseBars = useMemo(() => resample(rawBars, tf), [rawBars, tf]);
  const bars = useMemo(() => (ha ? heikinAshi(baseBars) : baseBars), [baseBars, ha]);

  // The wrapper only exists once bars arrive, so the observer must attach then (not on first mount).
  const hasBars = rawBars.length > 0;
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? el.clientWidth;
      if (width > 0) setW(width);
    });
    ro.observe(el);
    setW(el.clientWidth || 320);
    return () => ro.disconnect();
  }, [hasBars]);

  const n = Math.max(12, Math.round(RANGE_DAYS[range] / (tf === 'W' ? 5 : tf === 'M' ? 21 : 1)));
  const offset = Math.max(0, bars.length - n);
  const data = useMemo(() => bars.slice(offset), [bars, offset]);
  const closesAll = useMemo(() => bars.map((b) => b.close), [bars]);

  const series = useMemo(() => {
    const s20 = smaSeries(closesAll, 20).slice(offset);
    const s50 = smaSeries(closesAll, 50).slice(offset);
    const s200 = smaSeries(closesAll, 200).slice(offset);
    const b = bollingerSeries(closesAll);
    return { ma20: s20, ma50: s50, ma200: s200, bbUpper: b.upper.slice(offset), bbLower: b.lower.slice(offset) };
  }, [closesAll, offset]);

  const levels = useMemo(() => (sr ? supportResistance(data) : []), [sr, data]);
  const patterns = useMemo(() => (pat ? detectPatterns(baseBars.slice(offset)).slice(-12) : []), [pat, baseBars, offset]);
  const subData = useMemo(() => {
    if (sub === 'stoch') { const st = stochSeries(bars); return { k: st.k.slice(offset), d: st.d.slice(offset) }; }
    if (sub === 'adx') { const a = adxSeries(bars); return { adx: a.adx.slice(offset), pdi: a.pdi.slice(offset), mdi: a.mdi.slice(offset) }; }
    if (sub === 'rsi') return { rsi: rsiSeries(closesAll).slice(offset) };
    if (sub === 'macd') { const m = macdSeries(closesAll); return { macd: m.macd.slice(offset), signal: m.signal.slice(offset), hist: m.hist.slice(offset) }; }
    return null;
  }, [sub, closesAll, offset, bars]);
  const ichi = useMemo(() => {
    if (!ich) return null;
    const c = ichimoku(bars);
    const sh = (arr: (number | null)[]) => data.map((_, i) => arr[offset + i - 26] ?? null);
    return { tenkan: c.tenkan.slice(offset), kijun: c.kijun.slice(offset), a: sh(c.spanA), b: sh(c.spanB) };
  }, [ich, bars, data, offset]);
  const showPlan = !!plan && planOn && tf === 'D' && !ha;
  const planMa = useMemo(() => ({ ma9: smaSeries(closesAll, 9).slice(offset), ma21: smaSeries(closesAll, 21).slice(offset), ma50: smaSeries(closesAll, 50).slice(offset) }), [closesAll, offset]);
  const fib = useMemo(() => (fibOn ? computeFib(data, data.length) : null), [fibOn, data]);
  const padL = 6, padR = 62, padT = 10;
  const priceH = Math.max(120, height * 0.76);
  const volH = Math.max(40, height * 0.16);
  const subH = sub === 'none' ? 0 : 84;
  const svgH = height + subH;
  const innerW = Math.max(120, w - padL - padR);
  const step = data.length ? innerW / data.length : innerW;

  const vals: number[] = [];
  for (const b of data) { vals.push(b.low, b.high); }
  const addSeries = (arr: (number | null)[]) => arr.forEach((v) => { if (v != null) vals.push(v); });
  if (ma.ma20) addSeries(series.ma20);
  if (ma.ma50) addSeries(series.ma50);
  if (ma.ma200) addSeries(series.ma200);
  if (ichi) { addSeries(ichi.tenkan); addSeries(ichi.kijun); addSeries(ichi.a); addSeries(ichi.b); }
  if (bb) { addSeries(series.bbUpper); addSeries(series.bbLower); }
  if (showPlan && plan) plan.levels.forEach((l) => vals.push(l.price));
  const lo = vals.length ? Math.min(...vals) : 0;
  const hi = vals.length ? Math.max(...vals) : 1;
  const span = hi - lo || 1;
  const y = (v: number) => padT + (1 - (v - lo) / span) * (priceH - padT);
  const x = (i: number) => padL + (i + 0.5) * step;
  const maxVol = Math.max(1, ...data.map((b) => b.volume));

  const path = (arr: (number | null)[]) => {
    let d = '';
    let open = false;
    arr.forEach((v, i) => {
      if (v == null) { open = false; return; }
      d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      open = true;
    });
    return d.trim();
  };

  const ticks = 5;
  const gridVals = Array.from({ length: ticks }, (_, i) => lo + (span * i) / (ticks - 1));
  const dateTicks = data.length ? [0, Math.floor(data.length * 0.25), Math.floor(data.length * 0.5), Math.floor(data.length * 0.75), data.length - 1] : [];
  const last = data[data.length - 1];
  const hoverBar = hover != null ? data[hover] : null;
  const prevOfHover = hover != null && hover > 0 ? data[hover - 1] : null;

  const onMove = (clientX: number) => {
    const el = wrap.current;
    if (!el || !data.length) return;
    const rect = el.getBoundingClientRect();
    const rel = clientX - rect.left - padL;
    const idx = Math.max(0, Math.min(data.length - 1, Math.floor(rel / step)));
    setHover(idx);
  };

  if (!bars.length) {
    return <div className="grid h-40 place-items-center text-sm text-slate-400">لا يوجد تاريخ أسعار لهذا السهم بعد</div>;
  }

  return (
    <div ref={wrap} className="relative w-full min-w-0 select-none overflow-hidden" dir="ltr" onMouseLeave={() => setHover(null)}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5" dir="rtl">
        <div className="flex overflow-hidden rounded-lg border border-ink-600">
          {(Object.keys(RANGE_DAYS) as Range[]).map((r) => (
            <button key={r} onClick={() => setRange(r)} className={`px-2.5 py-1 text-xs font-semibold ${range === r ? 'bg-emerald-600/30 text-emerald-200' : 'text-slate-300 hover:bg-ink-700'}`}>{RANGE_LABEL[r]}</button>
          ))}
        </div>
        {([['ma20', 'MA 20', '#38bdf8'], ['ma50', 'MA 50', '#f59e0b'], ['ma200', 'MA 200', '#a78bfa']] as const).map(([k, label, color]) => (
          <button key={k} onClick={() => setMa((m) => ({ ...m, [k]: !m[k] }))}
            className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition ${ma[k] ? 'border-transparent text-ink-950' : 'border-ink-600 text-slate-400'}`}
            style={ma[k] ? { background: color } : undefined}>{label}</button>
        ))}
        {plan && <button onClick={() => setPlanOn(!planOn)} className={`rounded-md border px-2 py-1 text-[11px] font-bold ${planOn ? 'border-sky-400/60 bg-sky-500/25 text-sky-100' : 'border-ink-600 text-slate-400'}`}>خطة الصفقة</button>}
        <button onClick={() => setFibOn(!fibOn)} className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${fibOn ? 'border-amber-400/60 bg-amber-500/20 text-amber-200' : 'border-ink-600 text-slate-400'}`}>فيبوناتشي</button>
        <div className="flex overflow-hidden rounded-lg border border-ink-600">
          {([['D', 'يومي'], ['W', 'أسبوعي'], ['M', 'شهري']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTf(k)} className={`px-2 py-1 text-[11px] font-semibold ${tf === k ? 'bg-sky-600/30 text-sky-200' : 'text-slate-300 hover:bg-ink-700'}`}>{l}</button>
          ))}
        </div>
        {([['ha', 'Heikin Ashi', ha, () => setHa(!ha)], ['sr', 'دعم/مقاومة', sr, () => setSr(!sr)], ['pat', 'أنماط الشموع', pat, () => setPat(!pat)], ['ich', 'Ichimoku', ich, () => setIch(!ich)]] as const).map(([k, l, on, fn]) => (
          <button key={k} onClick={fn} className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${on ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200' : 'border-ink-600 text-slate-400'}`}>{l}</button>
        ))}
        {(['rsi', 'macd', 'stoch', 'adx'] as const).map((k) => (
          <button key={k} onClick={() => setSub(sub === k ? 'none' : k)} className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${sub === k ? 'border-violet-400/60 bg-violet-500/20 text-violet-200' : 'border-ink-600 text-slate-400'}`}>{k === 'stoch' ? 'Stoch' : k.toUpperCase()}</button>
        ))}
        <button onClick={() => setBb(!bb)} className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${bb ? 'border-sky-400/60 bg-sky-500/20 text-sky-200' : 'border-ink-600 text-slate-400'}`}>Bollinger</button>
        {last && <span className="ms-auto text-[11px] text-slate-500">آخر شمعة: <span className="num">{last.date}</span></span>}
      </div>

      <svg width={Math.max(240, w)} height={svgH} style={{ maxWidth: '100%', display: 'block' }} onMouseMove={(e) => onMove(e.clientX)} onTouchMove={(e) => onMove(e.touches[0].clientX)} role="img" aria-label="شارت الشموع اليابانية">
        {gridVals.map((v) => (
          <g key={v}>
            <line x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} stroke="#1b2742" strokeDasharray="3 4" />
            <text x={w - padR + 6} y={y(v) + 3.5} fill="#7c8aa5" fontSize={10}>{fmt(v, 2)}</text>
          </g>
        ))}
        {bb && (
          <>
            <path d={`${path(series.bbUpper)} L${x(data.length - 1)},${y(series.bbLower[series.bbLower.length - 1] ?? lo)} ${path([...series.bbLower].reverse()).replace('M', 'L')} Z`} fill="#0ea5e9" opacity={0.06} />
            <path d={path(series.bbUpper)} fill="none" stroke="#38bdf8" strokeWidth={1} strokeDasharray="4 3" opacity={0.7} />
            <path d={path(series.bbLower)} fill="none" stroke="#38bdf8" strokeWidth={1} strokeDasharray="4 3" opacity={0.7} />
          </>
        )}
        {fib && fib.levels.filter((l) => l.price >= lo && l.price <= hi).map((l) => {
          const golden = l.ratio === 0.382 || l.ratio === 0.5 || l.ratio === 0.618;
          const col = l.kind === 'ext' ? '#a78bfa' : golden ? '#fbbf24' : '#94a3b8';
          return (
            <g key={`fib${l.kind}${l.ratio}`} pointerEvents="none">
              <line x1={padL} x2={w - padR} y1={y(l.price)} y2={y(l.price)} stroke={col} strokeWidth={golden ? 1.2 : 0.9} strokeDasharray={golden ? '6 3' : '2 4'} opacity={0.85} />
              <text x={padL + 3} y={y(l.price) - 3} fill={col} fontSize={9.5} fontWeight={600}>{l.label} · {fmt(l.price, 2)}</text>
            </g>
          );
        })}
        {ichi && (() => {
          const cloud: string[] = [];
          for (let i = 0; i < data.length - 1; i++) {
            const a0 = ichi.a[i], b0 = ichi.b[i], a1 = ichi.a[i + 1], b1 = ichi.b[i + 1];
            if (a0 == null || b0 == null || a1 == null || b1 == null) continue;
            cloud.push(`M${x(i)},${y(a0)} L${x(i + 1)},${y(a1)} L${x(i + 1)},${y(b1)} L${x(i)},${y(b0)} Z`);
          }
          const up = (ichi.a[data.length - 1] ?? 0) >= (ichi.b[data.length - 1] ?? 0);
          return (<g pointerEvents="none">
            <path d={cloud.join(' ')} fill={up ? '#22c55e' : '#ef4444'} opacity={0.13} />
            <path d={path(ichi.a)} fill="none" stroke="#22c55e" strokeWidth={0.9} opacity={0.7} />
            <path d={path(ichi.b)} fill="none" stroke="#ef4444" strokeWidth={0.9} opacity={0.7} />
            <path d={path(ichi.tenkan)} fill="none" stroke="#06b6d4" strokeWidth={1.1} />
            <path d={path(ichi.kijun)} fill="none" stroke="#f97316" strokeWidth={1.1} />
          </g>);
        })()}
        {levels.map((l) => (
          <g key={`sr${l.kind}${l.price}`} pointerEvents="none">
            <line x1={padL} x2={w - padR} y1={y(l.price)} y2={y(l.price)} stroke={l.kind === 'support' ? '#22c55e' : '#ef4444'} strokeWidth={1} strokeDasharray="8 4" opacity={0.7} />
            <text x={w - padR - 3} y={y(l.price) - 3} textAnchor="end" fill={l.kind === 'support' ? '#4ade80' : '#f87171'} fontSize={9.5} fontWeight={600}>{l.kind === 'support' ? 'دعم' : 'مقاومة'} {fmt(l.price, 2)} ({l.touches}x)</text>
          </g>
        ))}
        {data.map((b, i) => {
          const up = b.close >= b.open;
          const color = up ? '#10b981' : '#f43f5e';
          const bodyTop = y(Math.max(b.open, b.close));
          const bodyBottom = y(Math.min(b.open, b.close));
          const bw = Math.max(1.2, Math.min(14, step * 0.62));
          return (
            <g key={b.date}>
              <line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke={color} strokeWidth={1} />
              <rect x={x(i) - bw / 2} y={bodyTop} width={bw} height={Math.max(1, bodyBottom - bodyTop)} fill={color} rx={0.5} />
            </g>
          );
        })}
        {showPlan && plan && (() => {
          const col: Record<string, string> = { entry: '#38bdf8', stop: '#f43f5e', t1: '#34d399', t2: '#10b981', t3: '#059669' };
          const items: { y: number; color: string; text: string; dash?: string }[] = plan.levels.map((l) => ({
            y: y(l.price), color: col[l.key], dash: l.key === 'entry' ? undefined : '7 4',
            text: `${{ entry: 'ENTRY', stop: 'STOP', t1: 'TP1', t2: 'TP2', t3: 'TP3' }[l.key]} ${fmt(l.price, 2)} | ${l.key === 'entry' ? 'now' : `${l.pct >= 0 ? '+' : ''}${l.pct.toFixed(1)}%`}${l.rr != null ? ` | R:R ${l.rr.toFixed(1)}` : ''}`,
          }));
          const extra: { price: number | null; color: string; text: string }[] = [
            { price: plan.fib618, color: '#fbbf24', text: 'Fib 0.618' },
            { price: plan.support, color: '#4ade80', text: 'Support' },
            { price: plan.resistance, color: '#f87171', text: 'Resist' },
          ];
          const thin = extra.filter((e) => e.price != null && e.price >= lo && e.price <= hi);
          // push labels apart so they never overlap
          const lab = [...items.map((it, i) => ({ i, y: it.y })), ].sort((a, b) => a.y - b.y);
          const placed = new Map<number, number>();
          let prev = -99;
          for (const l of lab) { const yy = Math.max(l.y, prev + 13); placed.set(l.i, yy); prev = yy; }
          return (<g pointerEvents="none">
            {thin.map((e) => (<g key={e.text}>
              <line x1={padL} x2={w - padR} y1={y(e.price as number)} y2={y(e.price as number)} stroke={e.color} strokeWidth={1} strokeDasharray="2 4" opacity={0.8} />
              <text x={padL + 3} y={y(e.price as number) - 3} fill={e.color} fontSize={9.5} fontWeight={600}>{e.text} {fmt(e.price as number, 2)}</text></g>))}
            {items.map((it, i) => (<g key={it.text}>
              <line x1={padL} x2={w - padR} y1={it.y} y2={it.y} stroke={it.color} strokeWidth={1.3} strokeDasharray={it.dash} opacity={0.95} />
              <rect x={w - padR - 4 - it.text.length * 5.4} y={(placed.get(i) ?? it.y) - 8} width={it.text.length * 5.4 + 4} height={14} rx={3} fill="#0b1220" stroke={it.color} strokeWidth={0.8} opacity={0.94} />
              <text x={w - padR - 4} y={(placed.get(i) ?? it.y) + 3} textAnchor="end" fill={it.color} fontSize={9.5} fontWeight={700}>{it.text}</text></g>))}
            <path d={path(planMa.ma9)} fill="none" stroke="#e879f9" strokeWidth={1} opacity={0.9} />
            <path d={path(planMa.ma21)} fill="none" stroke="#fde047" strokeWidth={1} opacity={0.9} />
            <path d={path(planMa.ma50)} fill="none" stroke="#fb923c" strokeWidth={1.2} opacity={0.9} />
          </g>);
        })()}
        {patterns.map((p) => (
          <g key={`p${p.i}${p.name}`} pointerEvents="none">
            <title>{p.name}: {p.note}</title>
            <circle cx={x(p.i)} cy={p.kind === 'bear' ? y(data[p.i].high) - 8 : y(data[p.i].low) + 8} r={4.5} fill={p.kind === 'bull' ? '#22c55e' : p.kind === 'bear' ? '#ef4444' : '#94a3b8'} stroke="#0b1220" />
          </g>
        ))}
        {ma.ma20 && <path d={path(series.ma20)} fill="none" stroke="#38bdf8" strokeWidth={1.4} />}
        {ma.ma50 && <path d={path(series.ma50)} fill="none" stroke="#f59e0b" strokeWidth={1.4} />}
        {ma.ma200 && <path d={path(series.ma200)} fill="none" stroke="#a78bfa" strokeWidth={1.4} />}

        {data.map((b, i) => (
          <rect key={`v${b.date}`} x={x(i) - Math.max(1, Math.min(12, step * 0.55)) / 2} y={priceH + 8 + (1 - b.volume / maxVol) * volH}
            width={Math.max(1, Math.min(12, step * 0.55))} height={Math.max(0.5, (b.volume / maxVol) * volH)}
            fill={b.close >= b.open ? '#10b98155' : '#f43f5e55'} />
        ))}
        <line x1={padL} x2={w - padR} y1={priceH + 6} y2={priceH + 6} stroke="#1b2742" />

        {last && (
          <g>
            <line x1={padL} x2={w - padR} y1={y(last.close)} y2={y(last.close)} stroke="#34d399" strokeDasharray="2 3" opacity={0.55} />
            <rect x={w - padR + 2} y={y(last.close) - 8} width={padR - 4} height={16} rx={3} fill="#059669" />
            <text x={w - padR + 6} y={y(last.close) + 4} fill="#ecfdf5" fontSize={10} fontWeight={700}>{fmt(last.close, 2)}</text>
          </g>
        )}

        {subData && (() => {
          const top = height + 6, h = subH - 12;
          const line = (arr: (number | null)[], yy: (v: number) => number) => { let d = '', o = false; arr.forEach((v, i) => { if (v == null) { o = false; return; } d += `${o ? 'L' : 'M'}${x(i).toFixed(1)},${yy(v).toFixed(1)} `; o = true; }); return d; };
          if (subData.rsi) {
            const yy = (v: number) => top + (1 - v / 100) * h;
            const lastR = [...subData.rsi].reverse().find((v) => v != null);
            return (<g pointerEvents="none">
              {[30, 70].map((v) => <line key={v} x1={padL} x2={w - padR} y1={yy(v)} y2={yy(v)} stroke="#475569" strokeDasharray="3 4" />)}
              <path d={line(subData.rsi, yy)} fill="none" stroke="#a78bfa" strokeWidth={1.4} />
              <text x={padL + 3} y={top + 10} fill="#a78bfa" fontSize={10} fontWeight={700}>RSI 14 {lastR != null ? fmt(lastR as number, 1) : ''}</text>
              <text x={w - padR + 6} y={yy(70) + 3} fill="#7c8aa5" fontSize={9}>70</text><text x={w - padR + 6} y={yy(30) + 3} fill="#7c8aa5" fontSize={9}>30</text>
            </g>);
          }
          if (subData.k) {
            const yy = (v: number) => top + (1 - v / 100) * h;
            return (<g pointerEvents="none">
              {[20, 80].map((v) => <line key={v} x1={padL} x2={w - padR} y1={yy(v)} y2={yy(v)} stroke="#475569" strokeDasharray="3 4" />)}
              <path d={line(subData.k, yy)} fill="none" stroke="#38bdf8" strokeWidth={1.3} />
              <path d={line(subData.d ?? [], yy)} fill="none" stroke="#f59e0b" strokeWidth={1.3} />
              <text x={padL + 3} y={top + 10} fill="#38bdf8" fontSize={10} fontWeight={700}>Stochastic 14,3,3</text>
              <text x={w - padR + 6} y={yy(80) + 3} fill="#7c8aa5" fontSize={9}>80</text><text x={w - padR + 6} y={yy(20) + 3} fill="#7c8aa5" fontSize={9}>20</text>
            </g>);
          }
          if (subData.adx) {
            const mx = Math.max(50, ...[...subData.adx, ...(subData.pdi ?? []), ...(subData.mdi ?? [])].filter((v): v is number => v != null));
            const yy = (v: number) => top + (1 - v / mx) * h;
            return (<g pointerEvents="none">
              <line x1={padL} x2={w - padR} y1={yy(25)} y2={yy(25)} stroke="#475569" strokeDasharray="3 4" />
              <path d={line(subData.pdi ?? [], yy)} fill="none" stroke="#10b981" strokeWidth={1.1} />
              <path d={line(subData.mdi ?? [], yy)} fill="none" stroke="#f43f5e" strokeWidth={1.1} />
              <path d={line(subData.adx, yy)} fill="none" stroke="#e2e8f0" strokeWidth={1.6} />
              <text x={padL + 3} y={top + 10} fill="#e2e8f0" fontSize={10} fontWeight={700}>ADX 14 (أبيض) +DI أخضر -DI أحمر</text>
              <text x={w - padR + 6} y={yy(25) + 3} fill="#7c8aa5" fontSize={9}>25</text>
            </g>);
          }
          const all = [...(subData.macd ?? []), ...(subData.signal ?? []), ...(subData.hist ?? [])].filter((v): v is number => v != null);
          const m = Math.max(0.0001, ...all.map(Math.abs));
          const yy = (v: number) => top + (1 - (v + m) / (2 * m)) * h;
          const bw = Math.max(1, Math.min(10, step * 0.5));
          return (<g pointerEvents="none">
            <line x1={padL} x2={w - padR} y1={yy(0)} y2={yy(0)} stroke="#475569" strokeDasharray="3 4" />
            {(subData.hist ?? []).map((v, i) => v == null ? null : <rect key={i} x={x(i) - bw / 2} y={Math.min(yy(0), yy(v))} width={bw} height={Math.max(0.5, Math.abs(yy(v) - yy(0)))} fill={v >= 0 ? '#10b98199' : '#f43f5e99'} />)}
            <path d={line(subData.macd ?? [], yy)} fill="none" stroke="#38bdf8" strokeWidth={1.3} />
            <path d={line(subData.signal ?? [], yy)} fill="none" stroke="#f59e0b" strokeWidth={1.3} />
            <text x={padL + 3} y={top + 10} fill="#38bdf8" fontSize={10} fontWeight={700}>MACD 12,26,9</text>
          </g>);
        })()}
        {dateTicks.map((i) => (
          <text key={`d${i}`} x={x(i)} y={height - 6} fill="#7c8aa5" fontSize={10} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}>{dayLabel(data[i].date)}</text>
        ))}

        {hover != null && hoverBar && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={height - 14} stroke="#94a3b8" strokeDasharray="3 3" opacity={0.6} />
            <line x1={padL} x2={w - padR} y1={y(hoverBar.close)} y2={y(hoverBar.close)} stroke="#94a3b8" strokeDasharray="3 3" opacity={0.4} />
            <circle cx={x(hover)} cy={y(hoverBar.close)} r={3} fill="#e2e8f0" />
          </g>
        )}
      </svg>

      {hoverBar && (
        <div className="pointer-events-none absolute top-10 z-10 min-w-[150px] rounded-lg border border-ink-600 bg-ink-950/95 p-2 text-[11px] shadow-xl" dir="rtl"
          style={{ left: Math.min(w - 170, Math.max(0, x(hover ?? 0) - 80)), top: 44 }}>
          <div className="mb-1 font-bold text-slate-200">{hoverBar.date}</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-300">
            <span>افتتاح <b className="num text-slate-100">{fmt(hoverBar.open)}</b></span>
            <span>إغلاق <b className="num text-slate-100">{fmt(hoverBar.close)}</b></span>
            <span>أعلى <b className="num text-emerald-300">{fmt(hoverBar.high)}</b></span>
            <span>أدنى <b className="num text-rose-300">{fmt(hoverBar.low)}</b></span>
            <span className="col-span-2">التغير <b className={`num ${hoverBar.close >= hoverBar.open ? 'text-emerald-300' : 'text-rose-300'}`}>{prevOfHover ? fmtPct((hoverBar.close / prevOfHover.close - 1) * 100) : '—'}</b></span>
            <span className="col-span-2">الحجم <b className="num text-slate-100">{fmtInt(hoverBar.volume)}</b></span>
          </div>
        </div>
      )}
    </div>
  );
}

export function Sparkline({ values, up, width = 84, height = 26 }: { values: number[]; up: boolean; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - ((v - lo) / span) * (height - 2) - 1}`).join(' ');
  return (
    <svg width={width} height={height} style={{ direction: 'ltr' }} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={up ? '#34d399' : '#fb7185'} strokeWidth={1.4} strokeLinejoin="round" />
    </svg>
  );
}
