import type { Bar } from '../types';

export const RET_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;
export const EXT_RATIOS = [1.272, 1.618] as const;

export interface FibLevel { ratio: number; price: number; label: string; kind: 'ret' | 'ext' }
export interface FibSwing { i: number; price: number; date: string }
export interface Reaction { touches: number; held: number; broke: number }
export interface Fib {
  dir: 'up' | 'down';          // up = last big move was a rally (levels are pullback zones)
  high: FibSwing;
  low: FibSwing;
  range: number;
  levels: FibLevel[];
  price: number;
}

const pct = (r: number) => `${(r * 100).toFixed(r === 0.5 || r === 0 || r === 1 ? 0 : 1)}%`;

/** Swing high and low of the window and the Fibonacci levels between them. Returns null when there is no usable range. */
export function computeFib(bars: Bar[], lookback = 126): Fib | null {
  const w = bars.slice(-Math.max(10, lookback));
  if (w.length < 10) return null;
  let hi = 0, lo = 0;
  w.forEach((b, i) => { if (b.high > w[hi].high) hi = i; if (b.low < w[lo].low) lo = i; });
  const high = { i: hi, price: w[hi].high, date: w[hi].date };
  const low = { i: lo, price: w[lo].low, date: w[lo].date };
  const range = high.price - low.price;
  if (!(range > 0) || range / high.price < 0.03) return null;
  const dir: 'up' | 'down' = hi > lo ? 'up' : 'down';
  const at = (r: number) => (dir === 'up' ? high.price - r * range : low.price + r * range);
  const levels: FibLevel[] = RET_RATIOS.map((r) => ({ ratio: r, price: at(r), label: pct(r), kind: 'ret' as const }));
  for (const r of EXT_RATIOS) {
    const price = dir === 'up' ? low.price + r * range : high.price - r * range;
    levels.push({ ratio: r, price, label: pct(r), kind: 'ext' });
  }
  return { dir, high, low, range, levels, price: w[w.length - 1].close };
}

/** How price behaved around a level in this stock's own history: touches, and what happened 5 sessions later. */
export function levelReaction(bars: Bar[], level: number, tolPct = 0.7, horizon = 5, movePct = 1): Reaction {
  const r: Reaction = { touches: 0, held: 0, broke: 0 };
  const tol = level * tolPct / 100;
  let skipUntil = 0;
  for (let i = 1; i < bars.length - horizon; i++) {
    if (i < skipUntil) continue;
    const b = bars[i];
    if (b.low > level + tol || b.high < level - tol) continue;
    const fromAbove = bars[i - 1].close > level;
    const after = bars[i + horizon].close;
    r.touches += 1;
    skipUntil = i + horizon;
    const up = after >= level * (1 + movePct / 100);
    const down = after <= level * (1 - movePct / 100);
    if (fromAbove) { if (up) r.held += 1; else if (down) r.broke += 1; }
    else { if (down) r.held += 1; else if (up) r.broke += 1; }
  }
  return r;
}

export interface FibReading {
  zone: string;                 // where the price sits
  support: FibLevel | null;
  resistance: FibLevel | null;
  inGolden: boolean;            // between 38.2% and 61.8%
  notes: string[];
}

export function readFib(f: Fib): FibReading {
  const sorted = [...f.levels].sort((a, b) => a.price - b.price);
  const support = [...sorted].reverse().find((l) => l.price < f.price) ?? null;
  const resistance = sorted.find((l) => l.price > f.price) ?? null;
  const ret = f.levels.filter((l) => l.kind === 'ret');
  const g1 = ret.find((l) => l.ratio === 0.382)!.price, g2 = ret.find((l) => l.ratio === 0.618)!.price;
  const inGolden = f.price >= Math.min(g1, g2) && f.price <= Math.max(g1, g2);
  const depth = f.dir === 'up' ? (f.high.price - f.price) / f.range : (f.price - f.low.price) / f.range; // retracement depth 0..1+
  const notes: string[] = [];
  let zone: string;
  if (depth < 0) zone = f.dir === 'up' ? 'فوق القمة السابقة (منطقة امتدادات)' : 'تحت القاع السابق (منطقة امتدادات)';
  else if (depth > 1) zone = f.dir === 'up' ? 'تحت قاع الموجة (كسر كامل للتصحيح)' : 'فوق قمة الموجة (كسر كامل للارتداد)';
  else zone = `عند تصحيح ${(depth * 100).toFixed(0)}% من الموجة`;
  if (f.dir === 'up') {
    if (depth >= 0 && depth < 0.236) notes.push('التصحيح ضحل: الاتجاه الصاعد قوي، وأول دعم عند 23.6%.');
    else if (inGolden) notes.push('داخل المنطقة الذهبية (38.2% إلى 61.8%): منطقة ارتداد شائعة للاتجاه الصاعد. الثبات فوق 61.8% يبقي الاتجاه سليم.');
    else if (depth > 0.618 && depth <= 1) notes.push('التصحيح عميق (بعد 61.8%): الاتجاه الصاعد ضعيف، وكسر 78.6% يهدد القاع.');
    else if (depth > 1) notes.push('كُسر قاع الموجة: لم يعد الاتجاه الصاعد صالحا.');
    else if (depth < 0) notes.push('تجاوز القمة: الأهداف عند امتدادات 127.2% و161.8%.');
  } else {
    if (depth >= 0 && depth < 0.236) notes.push('الارتداد ضحل: الاتجاه الهابط قوي، وأول مقاومة عند 23.6%.');
    else if (inGolden) notes.push('داخل المنطقة الذهبية (38.2% إلى 61.8%): منطقة مقاومة شائعة للاتجاه الهابط.');
    else if (depth > 0.618 && depth <= 1) notes.push('الارتداد عميق (بعد 61.8%): الاتجاه الهابط ضعيف، واختراق 78.6% يهدد القمة.');
    else if (depth > 1) notes.push('اخترقت القمة: لم يعد الاتجاه الهابط صالحا.');
    else if (depth < 0) notes.push('كسر القاع: الأهداف الهابطة عند امتدادات 127.2% و161.8%.');
  }
  return { zone, support, resistance, inGolden, notes };
}
