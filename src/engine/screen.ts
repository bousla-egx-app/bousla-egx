import type { Stock } from '../types';

export type Adv = { priceMin: string; priceMax: string; peMax: string; pbMax: string; rsiMin: string; rsiMax: string; r1mMin: string; yieldMin: string; adxMin: string; capMin: string; aboveMa200: boolean; macdUp: boolean; stochLow: boolean; stochHigh: boolean; goldenCross: boolean };
export const EMPTY_ADV: Adv = { priceMin: '', priceMax: '', peMax: '', pbMax: '', rsiMin: '', rsiMax: '', r1mMin: '', yieldMin: '', adxMin: '', capMin: '', aboveMa200: false, macdUp: false, stochLow: false, stochHigh: false, goldenCross: false };
const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));
/** Every rule needs real data: a stock missing the field is excluded, never guessed. */
export function passAdv(s: Stock, a: Adv): boolean {
  const gte = (val: number | null | undefined, min: string) => { const m = num(min); return m == null || (val != null && val >= m); };
  const lte = (val: number | null | undefined, max: string) => { const m = num(max); return m == null || (val != null && val <= m); };
  if (!gte(s.price, a.priceMin) || !lte(s.price, a.priceMax)) return false;
  if (num(a.peMax) != null && !(s.pe != null && s.pe > 0 && s.pe <= (num(a.peMax) as number))) return false;
  if (num(a.pbMax) != null && !(s.pb != null && s.pb > 0 && s.pb <= (num(a.pbMax) as number))) return false;
  if (!gte(s.rsi, a.rsiMin) || !lte(s.rsi, a.rsiMax) || !gte(s.r1m, a.r1mMin)) return false;
  if (!gte(s.dividendYield ?? s.dividends?.yield ?? null, a.yieldMin) || !gte(s.adx14?.adx, a.adxMin)) return false;
  if (num(a.capMin) != null && !(s.marketCap != null && s.marketCap / 1e9 >= (num(a.capMin) as number))) return false;
  if (a.aboveMa200 && !(s.ma200 != null && s.price > s.ma200)) return false;
  if (a.macdUp && !(s.macd && s.macd.hist > 0 && s.macd.hist > s.macd.prevHist)) return false;
  if (a.stochLow && !(s.stochastic && s.stochastic.k < 20)) return false;
  if (a.stochHigh && !(s.stochastic && s.stochastic.k > 80)) return false;
  if (a.goldenCross && !(s.ma50 > 0 && s.ma200 != null && s.ma50 > s.ma200)) return false;
  return true;
}
