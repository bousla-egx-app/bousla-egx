import type { Bar, Stock } from '../types';

export interface Zone { low: number; high: number; touches: number }
export interface TradeCardData {
  mode: 'near-support' | 'wait-pullback';
  entry: { low: number; high: number };
  stop: number;
  targets: [number, number];
  rr: number;
  riskPct: number;
  demand: Zone | null;
  supply: Zone | null;
  notes: string[];
}

/** Swing pivots over the last ~120 bars, clustered within 1 ATR into price zones. */
function pivotZones(bars: Bar[], atr: number, price: number): { demand: Zone | null; supply: Zone | null } {
  const rec = bars.slice(-130);
  const k = 4;
  const lows: number[] = [];
  const highs: number[] = [];
  for (let i = k; i < rec.length - k; i++) {
    const w = rec.slice(i - k, i + k + 1);
    if (rec[i].low === Math.min(...w.map((b) => b.low))) lows.push(rec[i].low);
    if (rec[i].high === Math.max(...w.map((b) => b.high))) highs.push(rec[i].high);
  }
  const cluster = (vals: number[]): Zone[] => {
    const sorted = [...vals].sort((a, b) => a - b);
    const zs: Zone[] = [];
    for (const v of sorted) {
      const z = zs[zs.length - 1];
      if (z && v - z.low <= atr) { z.high = v; z.touches += 1; } else zs.push({ low: v, high: v, touches: 1 });
    }
    // give single pivots a little thickness so they read as a zone
    return zs.map((z) => (z.high - z.low < atr * 0.3 ? { ...z, low: z.low - atr * 0.15, high: z.high + atr * 0.15 } : z));
  };
  const below = cluster(lows).filter((z) => z.high <= price).sort((a, b) => b.high - a.high);
  const above = cluster(highs).filter((z) => z.low >= price).sort((a, b) => a.low - b.low);
  return { demand: below[0] ?? null, supply: above[0] ?? null };
}

/** Rule-based levels from real prices. Heuristic planning levels, not a recommendation or a forecast. */
export function buildTradeCard(s: Stock, bars?: Bar[]): TradeCardData | null {
  const price = s.price;
  const atr = s.atr14 ?? null;
  if (!price || !atr || atr <= 0) return null;
  let demand: Zone | null = null;
  let supply: Zone | null = null;
  if (bars && bars.length >= 40) ({ demand, supply } = pivotZones(bars, atr, price));
  if (!demand && s.support && s.support < price) demand = { low: s.support - atr * 0.15, high: s.support + atr * 0.15, touches: 1 };
  if (!supply && s.resistance && s.resistance > price) supply = { low: s.resistance - atr * 0.15, high: s.resistance + atr * 0.15, touches: 1 };

  const supportLevel = demand ? demand.high : s.support ?? price - 2 * atr;
  const near = price - supportLevel <= 1.5 * atr;
  const entry = near
    ? { low: price - 0.25 * atr, high: price + 0.25 * atr }
    : { low: supportLevel, high: supportLevel + 0.5 * atr };
  const mid = (entry.low + entry.high) / 2;
  const stop = Math.min(demand ? demand.low : supportLevel, entry.low) - 0.5 * atr;
  const t1 = supply && supply.low > mid + atr * 0.5 ? supply.low : mid + 1.5 * atr;
  const t2 = Math.max(s.high52 && s.high52 > t1 + atr ? s.high52 : 0, t1 + 1.2 * atr);
  const risk = mid - stop;
  if (risk <= 0) return null;
  const notes: string[] = [];
  if (!near) notes.push('السعر بعيد عن الدعم: منطقة الدخول هي انتظار تراجع، وليست سعرا حاليا.');
  if (!bars || bars.length < 40) notes.push('المناطق محسوبة من الدعم والمقاومة فقط لعدم توفر تاريخ كاف.');
  if (!supply) notes.push('لا توجد منطقة عرض واضحة فوق السعر: الأهداف من ATR.');
  return {
    mode: near ? 'near-support' : 'wait-pullback',
    entry, stop, targets: [t1, t2], rr: (t1 - mid) / risk, riskPct: (risk / mid) * 100, demand, supply, notes,
  };
}
