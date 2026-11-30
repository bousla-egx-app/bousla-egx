import type { Stock } from '../types';

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export interface Breadth {
  total: number; up: number; down: number; flat: number;
  aboveMa20: number; aboveMa50: number; aboveMa200: number; n200: number;
  highs52: number; lows52: number; overbought: number; oversold: number; volSpikes: number;
  avgChange: number | null; mood: string;
}

/** Market breadth from the stocks that have real data. Counts only; nothing is estimated. */
export function computeBreadth(stocks: Stock[]): Breadth {
  const b: Breadth = { total: stocks.length, up: 0, down: 0, flat: 0, aboveMa20: 0, aboveMa50: 0, aboveMa200: 0, n200: 0, highs52: 0, lows52: 0, overbought: 0, oversold: 0, volSpikes: 0, avgChange: null, mood: '' };
  for (const s of stocks) {
    if (s.changePct > 0.05) b.up++; else if (s.changePct < -0.05) b.down++; else b.flat++;
    if (s.price > s.ma20) b.aboveMa20++;
    if (s.price > s.ma50) b.aboveMa50++;
    if (s.ma200 != null) { b.n200++; if (s.price > s.ma200) b.aboveMa200++; }
    if (s.rangePos52 != null && s.rangePos52 >= 95) b.highs52++;
    if (s.rangePos52 != null && s.rangePos52 <= 5) b.lows52++;
    if (s.rsi > 70) b.overbought++;
    if (s.rsi < 30) b.oversold++;
    if (s.avgVolume20 > 0 && s.volume / s.avgVolume20 >= 2) b.volSpikes++;
  }
  b.avgChange = avg(stocks.map((s) => s.changePct));
  const pct50 = b.total ? b.aboveMa50 / b.total : 0;
  b.mood = !b.total ? '' : pct50 >= 0.65 ? 'سوق قوي: أغلب الأسهم فوق متوسط 50' : pct50 <= 0.35 ? 'سوق ضعيف: أغلب الأسهم تحت متوسط 50' : 'سوق متردد: الأسهم موزعة حول المتوسطات';
  return b;
}

export type Quadrant = 'قيادة' | 'تحسن' | 'ضعف' | 'تأخر';
export interface SectorRow { sector: string; n: number; r1w: number | null; r1m: number | null; r3m: number | null; rs: number | null; mom: number | null; quadrant: Quadrant | null }

/** Equal-weight sector returns. RS = sector 3M return minus market 3M average; momentum = sector 1M minus market 1M average. */
export function sectorRotation(stocks: Stock[]): { rows: SectorRow[]; market: { r1w: number | null; r1m: number | null; r3m: number | null } } {
  const pick = (xs: Stock[], k: 'r1w' | 'r1m' | 'r3m') => avg(xs.map((s) => s[k]).filter((v): v is number => v != null));
  const market = { r1w: pick(stocks, 'r1w'), r1m: pick(stocks, 'r1m'), r3m: pick(stocks, 'r3m') };
  const by = new Map<string, Stock[]>();
  for (const s of stocks) if (s.sector !== 'غير مصنف') by.set(s.sector, [...(by.get(s.sector) ?? []), s]);
  const rows: SectorRow[] = [...by.entries()].map(([sector, xs]) => {
    const r1w = pick(xs, 'r1w'), r1m = pick(xs, 'r1m'), r3m = pick(xs, 'r3m');
    const rs = r3m != null && market.r3m != null ? r3m - market.r3m : null;
    const mom = r1m != null && market.r1m != null ? r1m - market.r1m : null;
    const quadrant: Quadrant | null = rs == null || mom == null ? null : rs >= 0 && mom >= 0 ? 'قيادة' : rs < 0 && mom >= 0 ? 'تحسن' : rs >= 0 ? 'ضعف' : 'تأخر';
    return { sector, n: xs.length, r1w, r1m, r3m, rs, mom, quadrant };
  });
  rows.sort((a, b) => (b.rs ?? -999) - (a.rs ?? -999));
  return { rows, market };
}

export function corrPairs(tickers: string[], m: (number | null)[][]) {
  const out: { a: string; b: string; c: number }[] = [];
  for (let i = 0; i < tickers.length; i++) for (let j = i + 1; j < tickers.length; j++) { const c = m[i]?.[j]; if (c != null) out.push({ a: tickers[i], b: tickers[j], c }); }
  out.sort((x, y) => y.c - x.c);
  return { highest: out.slice(0, 6), lowest: out.slice(-6).reverse() };
}
