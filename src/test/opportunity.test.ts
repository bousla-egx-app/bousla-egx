import { describe, expect, it } from 'vitest';
import { buildTradeCard } from '../engine/tradeCard';
import { opportunityScore } from '../engine/opportunity';
import { buildStocks } from './fixtures/stocks';
const STOCKS = buildStocks();

describe('trade card and opportunity score', () => {
  const s = { ...STOCKS[0], atr14: 3, price: 100, support: 96, resistance: 110 } as any;
  it('orders stop < entry < targets and computes R:R', () => {
    const t = buildTradeCard(s)!;
    expect(t.stop).toBeLessThan(t.entry.low);
    expect(t.targets[0]).toBeGreaterThan(t.entry.high);
    expect(t.targets[1]).toBeGreaterThan(t.targets[0]);
    expect(t.rr).toBeGreaterThan(0);
  });
  it('returns null without ATR rather than inventing levels', () => {
    expect(buildTradeCard({ ...s, atr14: null })).toBeNull();
  });
  it('drops components with no data and renormalises', () => {
    const o = opportunityScore({ ...s, pe: null, pb: null, roe: null, profitMargin: null, debtToEquity: null });
    expect(o.components.find((c) => c.key === 'valuation')!.score).toBeNull();
    expect(o.components.find((c) => c.key === 'quality')!.score).toBeNull();
    expect(o.coverage).toBeLessThan(100);
    expect(o.total).toBeGreaterThanOrEqual(0);
  });
});
