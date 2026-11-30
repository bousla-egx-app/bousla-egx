import type { NewsItem, ScoreBreakdown, Signal, Stock } from '../types';
import { clamp } from '../utils/format';

export const WEIGHTS = { financial: 0.35, technical: 0.35, news: 0.3 } as const;

/** Linear interpolation of x in [a,b] to [0,100], clamped. a may be > b (reverse scale). */
export function scale(x: number, a: number, b: number) {
  if (a === b) return 50;
  return clamp(((x - a) / (b - a)) * 100, 0, 100);
}

const FIN_PARTS = { pe: 0.2, growth: 0.3, debt: 0.2, roe: 0.3 } as const;

/** Financial strength 0-100 from whichever of valuation (P/E), growth, leverage, profitability are really available.
 *  Missing inputs (null) are skipped and the remaining weights are renormalised. Returns null when nothing is available. */
export function financialDetail(s: Pick<Stock, 'pe' | 'revenueGrowth' | 'debtToEquity' | 'roe'>): { score: number; weight: number } | null {
  const parts: [number, number][] = [];
  if (s.pe != null) parts.push([s.pe <= 0 ? 10 : scale(s.pe, 30, 6), FIN_PARTS.pe]); // cheaper = better
  if (s.revenueGrowth != null) parts.push([scale(s.revenueGrowth, -5, 40), FIN_PARTS.growth]);
  if (s.debtToEquity != null) parts.push([scale(s.debtToEquity, 3, 0), FIN_PARTS.debt]);
  if (s.roe != null) parts.push([scale(s.roe, 2, 30), FIN_PARTS.roe]);
  const w = parts.reduce((a, p) => a + p[1], 0);
  if (!w) return null;
  return { score: clamp(parts.reduce((a, p) => a + p[0] * p[1], 0) / w, 0, 100), weight: w };
}

export function financialScore(s: Pick<Stock, 'pe' | 'revenueGrowth' | 'debtToEquity' | 'roe'>) {
  return financialDetail(s)?.score ?? null;
}

/** Technical momentum + liquidity 0-100. */
export function technicalScore(s: Pick<Stock, 'price' | 'rsi' | 'ma20' | 'ma50' | 'volume' | 'avgVolume20' | 'support' | 'resistance'>) {
  // RSI: sweet spot 50-65; overbought penalised
  let rsi: number;
  if (s.rsi < 30) rsi = 35;
  else if (s.rsi < 50) rsi = 35 + ((s.rsi - 30) / 20) * 30;
  else if (s.rsi <= 65) rsi = 65 + ((s.rsi - 50) / 15) * 35;
  else if (s.rsi <= 75) rsi = 100 - ((s.rsi - 65) / 10) * 45;
  else rsi = 30;
  const vsMa20 = scale((s.price / s.ma20 - 1) * 100, -6, 6);
  const vsMa50 = scale((s.price / s.ma50 - 1) * 100, -10, 10);
  const volRatio = s.avgVolume20 > 0 ? s.volume / s.avgVolume20 : 1;
  const liquidity = scale(volRatio, 0.4, 1.8);
  const range = s.resistance - s.support;
  const pos = range > 0 ? (s.price - s.support) / range : 0.5; // 0 near support, 1 near resistance
  const room = scale(pos, 1, 0.1); // more room up = better
  return clamp(rsi * 0.25 + vsMa20 * 0.2 + vsMa50 * 0.2 + liquidity * 0.2 + room * 0.15, 0, 100);
}

/** News & catalyst 0-100: 50 is neutral. Each impact point moves the score 2.5 pts. */
export function newsScore(items: Pick<NewsItem, 'impact'>[], macroAdjust = 0) {
  const sum = items.reduce((a, n) => a + n.impact, 0);
  return clamp(50 + sum * 2.5 + macroAdjust, 0, 100);
}

export function signalFor(total: number): Signal {
  if (total >= 75) return 'فرصة قوية';
  if (total >= 55) return 'مراقبة';
  if (total >= 40) return 'حذر';
  return 'خروج / تجنب';
}

export function scoreStock(s: Stock, news: NewsItem[], macroAdjust = 0): ScoreBreakdown {
  const fin = financialDetail(s);
  const technical = technicalScore(s);
  const nws = newsScore(news, macroAdjust);
  // The financial weight shrinks with the number of real inputs (only P/E exists for EGX on the free feed).
  const fw = fin ? WEIGHTS.financial * fin.weight : 0;
  const total = ((fin ? fin.score * fw : 0) + technical * WEIGHTS.technical + nws * WEIGHTS.news) / (fw + WEIGHTS.technical + WEIGHTS.news);
  const r = (n: number) => Math.round(n * 10) / 10;
  return { financial: fin ? r(fin.score) : null, technical: r(technical), news: r(nws), total: r(total), signal: signalFor(total) };
}

export function isFomo(s: Pick<Stock, 'changePct' | 'rsi'>) {
  return s.changePct > 9 || s.rsi > 72;
}

export function isVolumeSpike(s: Pick<Stock, 'volume' | 'avgVolume20'>) {
  return s.avgVolume20 > 0 && s.volume / s.avgVolume20 >= 2;
}

export function signalColor(sig: Signal) {
  switch (sig) {
    case 'فرصة قوية': return 'emerald';
    case 'مراقبة': return 'amber';
    case 'حذر': return 'orange';
    default: return 'rose';
  }
}
