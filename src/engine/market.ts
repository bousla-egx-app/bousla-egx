import type { Stock } from '../types';
import { clamp } from '../utils/format';

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Apply an absolute quote (price, % change, volume) to a stock and refresh derived technicals. */
export function applyQuote(s: Stock, price: number, changePct: number | undefined, volume: number | undefined): Stock {
  if (!(price > 0)) return s;
  const prevClose = changePct !== undefined && Number.isFinite(changePct) ? price / (1 + changePct / 100) : s.prevClose;
  const chg = changePct !== undefined && Number.isFinite(changePct) ? changePct : (price / s.prevClose - 1) * 100;
  const history = [...s.history.slice(0, -1), price];
  const last20 = history.slice(-20);
  const ma20 = last20.reduce((a, b) => a + b, 0) / last20.length;
  const rsi = clamp(s.rsi + (price / s.price - 1) * 100 * 1.8, 5, 95);
  return {
    ...s, price: round(price, 3), prevClose: round(prevClose, 3), changePct: round(chg, 2),
    volume: volume !== undefined && Number.isFinite(volume) && volume >= 0 ? volume : s.volume,
    history, ma20: round(ma20), rsi: round(rsi, 1),
    resistance: Math.max(s.resistance, round(price * 1.01)),
    support: Math.min(s.support, round(price * 0.99)),
  };
}
