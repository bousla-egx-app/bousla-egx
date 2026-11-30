import type { Scenario, Stock } from '../types';
import { clamp } from '../utils/format';

/** Sensitivity of each sector: % price impact per +1 pp rate, +1% USD/EGP, +1% oil, +10 liquidity points.
 *  ASSUMED coefficients (not market data); calibrate with real regressions before relying on them. */
export const SENS: Record<string, { rate: number; fx: number; oil: number; liq: number }> = {
  'بنوك': { rate: 0.6, fx: 0.05, oil: 0, liq: 0.4 },
  'عقارات': { rate: -1.2, fx: 0.1, oil: -0.02, liq: 0.6 },
  'خدمات مالية': { rate: -0.6, fx: 0, oil: 0, liq: 0.9 },
  'اتصالات وتقنية': { rate: -0.5, fx: -0.1, oil: 0, liq: 0.4 },
  'أسمدة وكيماويات': { rate: -0.2, fx: 0.25, oil: 0.12, liq: 0.2 },
  'طاقة وبتروكيماويات': { rate: -0.2, fx: 0.15, oil: 0.35, liq: 0.2 },
  'أغذية ومشروبات': { rate: -0.4, fx: -0.2, oil: -0.05, liq: 0.3 },
  'رعاية صحية': { rate: -0.4, fx: -0.15, oil: 0, liq: 0.3 },
  'صناعات وكهرباء': { rate: -0.7, fx: 0.05, oil: -0.03, liq: 0.4 },
  'حديد ومواد بناء': { rate: -0.8, fx: -0.1, oil: -0.06, liq: 0.4 },
  'تعليم وخدمات': { rate: -0.5, fx: -0.02, oil: -0.02, liq: 0.3 },
  'سلع استهلاكية ونسيج': { rate: -0.5, fx: 0.1, oil: -0.05, liq: 0.3 },
};

export const DEFAULT_SCENARIO: Scenario = { rate: 0, fx: 0, oil: 0, liquidity: 0, applied: false };

export function sectorImpact(sector: string, sc: Pick<Scenario, 'rate' | 'fx' | 'oil' | 'liquidity'>): number {
  const k = SENS[sector] ?? { rate: -0.3, fx: 0, oil: 0, liq: 0.3 };
  return sc.rate * k.rate + sc.fx * k.fx + sc.oil * k.oil + (sc.liquidity / 10) * k.liq;
}

/** Points added to the news/catalyst component (clamped to +-20) when the scenario is applied. */
export function macroAdjust(sector: string, sc: Scenario): number {
  if (!sc.applied) return 0;
  return clamp(sectorImpact(sector, sc) * 2, -20, 20);
}

export interface ScenarioResult {
  sectors: { sector: string; impact: number }[];
  stocks: { ticker: string; nameAr: string; impact: number }[];
  portfolioImpactEgp: number;
  portfolioImpactPct: number;
}

export function runScenario(sc: Scenario, stocks: Stock[], positions: { ticker: string; shares: number }[]): ScenarioResult {
  const sectors = [...new Set(stocks.map((s) => s.sector))].map((sector) => ({ sector, impact: sectorImpact(sector, sc) }));
  const stockImpacts = stocks.map((s) => ({ ticker: s.ticker, nameAr: s.nameAr, impact: sectorImpact(s.sector, sc) }));
  const map = new Map(stocks.map((s) => [s.ticker, s]));
  let base = 0;
  let delta = 0;
  for (const p of positions) {
    const s = map.get(p.ticker);
    if (!s) continue;
    const v = p.shares * s.price;
    base += v;
    delta += v * (sectorImpact(s.sector, sc) / 100);
  }
  return {
    sectors: sectors.sort((a, b) => b.impact - a.impact),
    stocks: stockImpacts.sort((a, b) => b.impact - a.impact),
    portfolioImpactEgp: delta,
    portfolioImpactPct: base > 0 ? (delta / base) * 100 : 0,
  };
}
