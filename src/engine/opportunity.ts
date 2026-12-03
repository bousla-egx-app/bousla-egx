import type { Bar, Stock } from '../types';
import { buildTradeCard } from './tradeCard';
import { clamp } from '../utils/format';

export interface OppComponent { key: string; label: string; weight: number; score: number | null; reason: string }
export interface Opportunity { total: number; label: string; components: OppComponent[]; coverage: number }

const sc = (x: number, a: number, b: number) => (a === b ? 50 : clamp(((x - a) / (b - a)) * 100, 0, 100));

/** Our own transparent score: six components with fixed published weights. A component whose inputs are not
 *  really available is shown as "لا توجد بيانات" and the remaining weights are renormalised. Not advice. */
export const OPP_WEIGHTS = { trend: 20, momentum: 15, liquidity: 15, valuation: 15, quality: 15, rr: 20 } as const;

export function opportunityScore(s: Stock, bars?: Bar[]): Opportunity {
  const comps: OppComponent[] = [];
  const add = (key: keyof typeof OPP_WEIGHTS, label: string, score: number | null, reason: string) =>
    comps.push({ key, label, weight: OPP_WEIGHTS[key], score: score == null ? null : Math.round(score), reason });

  // trend: price vs moving averages (+ ADX when present)
  const parts: number[] = [];
  const why: string[] = [];
  if (s.ma20) { parts.push(sc((s.price / s.ma20 - 1) * 100, -5, 5)); why.push(s.price >= s.ma20 ? 'فوق متوسط 20' : 'تحت متوسط 20'); }
  if (s.ma50) { parts.push(sc((s.price / s.ma50 - 1) * 100, -8, 8)); why.push(s.price >= s.ma50 ? 'فوق متوسط 50' : 'تحت متوسط 50'); }
  if (s.ma200) { parts.push(sc((s.price / s.ma200 - 1) * 100, -15, 15)); why.push(s.price >= s.ma200 ? 'فوق متوسط 200' : 'تحت متوسط 200'); }
  add('trend', 'الاتجاه', parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null, why.join(' · ') || 'لا توجد بيانات');

  // momentum: RSI sweet spot + MACD histogram direction
  const mp: number[] = [];
  const mw: string[] = [];
  if (Number.isFinite(s.rsi)) {
    const r = s.rsi;
    mp.push(r < 30 ? 35 : r < 50 ? 35 + ((r - 30) / 20) * 30 : r <= 65 ? 65 + ((r - 50) / 15) * 35 : r <= 75 ? 100 - ((r - 65) / 10) * 45 : 30);
    mw.push(`RSI ${r.toFixed(0)}`);
  }
  if (s.macd) { mp.push(s.macd.hist > 0 ? (s.macd.hist >= s.macd.prevHist ? 85 : 62) : s.macd.hist >= s.macd.prevHist ? 40 : 15); mw.push(s.macd.hist > 0 ? 'MACD إيجابي' : 'MACD سلبي'); }
  add('momentum', 'الزخم', mp.length ? mp.reduce((a, b) => a + b, 0) / mp.length : null, mw.join(' · ') || 'لا توجد بيانات');

  // liquidity: average daily turnover (EGP) on a log scale
  if (s.avgVolume20 && s.price) {
    const turnover = s.avgVolume20 * s.price;
    const spike = s.volumeSpikeRatio ?? (s.avgVolume20 ? s.volume / s.avgVolume20 : null);
    const base = sc(Math.log10(Math.max(turnover, 1)), 5.5, 8);
    add('liquidity', 'السيولة', clamp(base + (spike && spike > 1.5 ? 8 : 0), 0, 100), `قيمة تداول يومية ≈ ${Math.round(turnover / 1e6 * 10) / 10} مليون ج.م`);
  } else add('liquidity', 'السيولة', null, 'لا توجد بيانات');

  // valuation: P/E and P/B when real
  const vp: number[] = [];
  const vw: string[] = [];
  if (s.pe != null) { vp.push(s.pe <= 0 ? 10 : sc(s.pe, 30, 6)); vw.push(`P/E ${s.pe.toFixed(1)}`); }
  if (s.pb != null) { vp.push(sc(s.pb, 5, 0.8)); vw.push(`P/B ${s.pb.toFixed(1)}`); }
  add('valuation', 'التقييم', vp.length ? vp.reduce((a, b) => a + b, 0) / vp.length : null, vw.join(' · ') || 'لا توجد بيانات');

  // quality: ROE, margin, leverage
  const qp: number[] = [];
  const qw: string[] = [];
  if (s.roe != null) { qp.push(sc(s.roe, 2, 30)); qw.push(`ROE ${s.roe.toFixed(0)}%`); }
  if (s.profitMargin != null) { qp.push(sc(s.profitMargin, 0, 30)); qw.push(`هامش ${s.profitMargin.toFixed(0)}%`); }
  if (s.debtToEquity != null) { qp.push(sc(s.debtToEquity, 3, 0)); qw.push(`دين/حقوق ${s.debtToEquity.toFixed(1)}`); }
  add('quality', 'الجودة', qp.length ? qp.reduce((a, b) => a + b, 0) / qp.length : null, qw.join(' · ') || 'لا توجد بيانات');

  // risk/reward from the trade card
  const tc = buildTradeCard(s, bars);
  add('rr', 'المخاطرة/العائد', tc ? sc(tc.rr, 0.5, 3) : null, tc ? `R:R ${tc.rr.toFixed(1)} : 1` : 'لا توجد بيانات');

  const have = comps.filter((c) => c.score != null);
  const w = have.reduce((a, c) => a + c.weight, 0);
  const total = w ? have.reduce((a, c) => a + (c.score as number) * c.weight, 0) / w : 0;
  const label = !w ? 'غير متاح' : total >= 70 ? 'قوية' : total >= 55 ? 'جيدة' : total >= 40 ? 'محايدة' : 'ضعيفة';
  return { total: Math.round(total), label, components: comps, coverage: Math.round((w / 100) * 100) };
}
