import type { Bar, Stock } from '../types';
import { buildTradeCard, type Zone } from './tradeCard';
import { computeFib } from './fibonacci';
import { macdSeries, rsiSeries, supportResistance } from './ta';

export interface PlanLevel { key: 'entry' | 'stop' | 't1' | 't2' | 't3'; label: string; price: number; pct: number; rr: number | null }
export interface Filter { key: string; label: string; pass: boolean | null; value: string; rule: string }
export interface Plan {
  asOf: string;            // date of the last confirmed daily bar the plan was computed from
  close: number;
  levels: PlanLevel[];
  rr: number | null;       // risk/reward of target 1 against the stop
  fib618: number | null;
  support: number | null;
  resistance: number | null;
  ma: { ma9: number | null; ma21: number | null; ma50: number | null };
  demand: Zone | null;
  supply: Zone | null;
  filters: Filter[];
  passed: number;
  counted: number;
  notes: string[];
}
export type Overrides = Partial<Record<PlanLevel['key'], number>>;
export interface FilterCfg { rsiLo: number; rsiHi: number; maOrder: 'bull' | 'bear' }
export const DEFAULT_FILTER_CFG: FilterCfg = { rsiLo: 40, rsiHi: 70, maOrder: 'bear' };

const lastOf = (a: (number | null)[]) => (a.length ? a[a.length - 1] : null);
const smaLast = (c: number[], n: number) => (c.length >= n ? c.slice(-n).reduce((a, b) => a + b, 0) / n : null);

function atrOf(bars: Bar[], n = 14): number | null {
  if (bars.length < n + 1) return null;
  let a = 0;
  for (let i = 1; i <= n; i++) a += Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - bars[i - 1].close), Math.abs(bars[i].low - bars[i - 1].close));
  a /= n;
  for (let i = n + 1; i < bars.length; i++) {
    const tr = Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - bars[i - 1].close), Math.abs(bars[i].low - bars[i - 1].close));
    a = (a * (n - 1) + tr) / n;
  }
  return a;
}

/** Everything is computed from daily bars only, so it can change only when a new confirmed bar arrives. */
/** Drop a last bar that is not a confirmed close: today's bar before the EGX close (about 14:30 Cairo, we wait until 15:00),
 *  or an empty placeholder (no volume and no range). */
export function confirmedBars(bars: Bar[], now: Date = new Date()): Bar[] {
  const last = bars[bars.length - 1];
  if (!last) return bars;
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(now);
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? '';
  const today = `${g('year')}-${g('month')}-${g('day')}`;
  const hour = Number(g('hour')) % 24;
  const placeholder = !last.volume && last.open === last.high && last.low === last.close;
  if (placeholder || (last.date === today && hour < 15)) return bars.slice(0, -1);
  return bars;
}

export function buildPlan(s: Stock, allBars: Bar[], cfg: FilterCfg = DEFAULT_FILTER_CFG, ov: Overrides = {}): Plan | null {
  const bars = confirmedBars(allBars);
  if (bars.length < 40) return null;
  const last = bars[bars.length - 1];
  const closes = bars.map((b) => b.close);
  const atr = atrOf(bars);
  if (!atr) return null;
  const base = { ...s, price: last.close, atr14: atr, support: undefined as unknown as number, resistance: undefined as unknown as number };
  const sr = supportResistance(bars.slice(-130));
  const supports = sr.filter((l) => l.kind === 'support' && l.price < last.close).sort((a, b) => b.price - a.price);
  const resists = sr.filter((l) => l.kind === 'resistance' && l.price > last.close).sort((a, b) => a.price - b.price);
  base.support = supports[0]?.price ?? last.close - 2 * atr;
  base.resistance = resists[0]?.price ?? last.close + 2 * atr;
  const tc = buildTradeCard(base as Stock, bars);
  if (!tc) return null;
  const entry0 = (tc.entry.low + tc.entry.high) / 2;
  const risk0 = entry0 - tc.stop;
  const raw: Record<PlanLevel['key'], number> = {
    entry: entry0, stop: tc.stop, t1: tc.targets[0], t2: tc.targets[1], t3: Math.max(tc.targets[1] + atr, entry0 + 3 * risk0),
  };
  const v = { ...raw, ...ov };
  const risk = v.entry - v.stop;
  const mk = (key: PlanLevel['key'], label: string): PlanLevel => ({
    key, label, price: v[key], pct: (v[key] / v.entry - 1) * 100,
    rr: key === 'entry' || key === 'stop' ? null : risk > 0 ? (v[key] - v.entry) / risk : null,
  });
  const levels = [mk('entry', 'دخول'), mk('stop', 'وقف'), mk('t1', 'هدف 1'), mk('t2', 'هدف 2'), mk('t3', 'هدف 3')];

  const fib = computeFib(bars, 126);
  const f618 = fib?.levels.find((l) => l.kind === 'ret' && l.ratio === 0.618)?.price ?? null;
  const ma9 = smaLast(closes, 9), ma21 = smaLast(closes, 21), ma50 = smaLast(closes, 50);

  const rsi = lastOf(rsiSeries(closes));
  const m = macdSeries(closes);
  const mh = lastOf(m.hist), mm = lastOf(m.macd), ms = lastOf(m.signal);
  const vol20 = bars.slice(-21, -1).reduce((a, b) => a + b.volume, 0) / Math.max(1, bars.slice(-21, -1).length);
  const volRatio = vol20 > 0 ? last.volume / vol20 : null;
  const orderOk = ma9 != null && ma21 != null && ma50 != null ? (cfg.maOrder === 'bear' ? ma50 > ma21 && ma21 > ma9 : ma9 > ma21 && ma21 > ma50) : null;
  const filters: Filter[] = [
    { key: 'rsi', label: 'نطاق RSI', pass: rsi == null ? null : rsi >= cfg.rsiLo && rsi <= cfg.rsiHi, value: rsi == null ? '—' : rsi.toFixed(1), rule: `بين ${cfg.rsiLo} و ${cfg.rsiHi}` },
    { key: 'ma', label: cfg.maOrder === 'bear' ? 'ترتيب المتوسطات 50>21>9' : 'ترتيب المتوسطات 9>21>50', pass: orderOk,
      value: ma9 != null && ma21 != null && ma50 != null ? `9: ${ma9.toFixed(2)} · 21: ${ma21.toFixed(2)} · 50: ${ma50.toFixed(2)}` : '—', rule: 'ترتيب المتوسطات البسيطة على الإغلاق' },
    { key: 'macd', label: 'MACD', pass: mh == null || mm == null || ms == null ? null : mh > 0 && mm > ms, value: mh == null ? '—' : `هيستوجرام ${mh.toFixed(2)}`, rule: 'الهيستوجرام موجب و MACD فوق الإشارة' },
    { key: 'liq', label: 'سيولة الشمعة', pass: volRatio == null ? null : volRatio >= 1, value: volRatio == null ? '—' : `${volRatio.toFixed(2)}× متوسط 20 يوم`, rule: 'حجم آخر شمعة ≥ متوسط حجم 20 يوم' },
  ];
  const counted = filters.filter((f) => f.pass != null).length;
  return {
    asOf: last.date, close: last.close, levels, rr: levels[2].rr, fib618: f618, support: supports[0]?.price ?? null, resistance: resists[0]?.price ?? null,
    ma: { ma9, ma21, ma50 }, demand: tc.demand, supply: tc.supply, filters, passed: filters.filter((f) => f.pass).length, counted,
    notes: [...tc.notes, ...(Object.keys(ov).length ? ['بعض المستويات معدّلة يدويا.'] : []), ...(risk <= 0 ? ['الوقف فوق الدخول: راجع المستويات.'] : [])],
  };
}

export function planText(ticker: string, name: string, p: Plan): string {
  const f = (n: number) => n.toFixed(2);
  const lines = p.levels.map((l) => `${l.label}: ${f(l.price)} (${l.pct >= 0 ? '+' : ''}${l.pct.toFixed(1)}%)${l.rr != null ? ` · R:R ${l.rr.toFixed(1)}` : ''}`);
  const fl = p.filters.map((x) => `${x.pass == null ? '–' : x.pass ? '✓' : '✗'} ${x.label}`).join(' | ');
  return [`${ticker} · ${name}`, `خطة تخطيط على إغلاق ${p.asOf} (${f(p.close)})`, ...lines,
    p.fib618 != null ? `فيبو 0.618: ${f(p.fib618)}` : '', p.support != null ? `أقرب دعم: ${f(p.support)}` : '', p.resistance != null ? `أقرب مقاومة: ${f(p.resistance)}` : '',
    `الفلاتر ${p.passed}/${p.counted}: ${fl}`, 'مستويات تخطيط محسوبة آليا من بيانات الأسعار، وليست توصية.'].filter(Boolean).join('\n');
}
