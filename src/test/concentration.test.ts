import { describe, expect, it } from 'vitest';
import { concentration, portfolioStats } from '../engine/risk';
import { defaultPortfolio } from './fixtures/portfolio';

const stocks = [
  { ticker: 'A', sector: 'بنوك', price: 10 },
  { ticker: 'B', sector: 'بنوك', price: 10 },
  { ticker: 'C', sector: 'عقارات', price: 10 },
  { ticker: 'D', sector: 'اتصالات وتقنية', price: 10 },
];

describe('concentration guardrail', () => {
  it('flags a single stock above 30%', () => {
    const c = concentration([{ ticker: 'A', shares: 50 }, { ticker: 'C', shares: 25 }, { ticker: 'D', shares: 25 }], stocks);
    expect(c.breaches.some((b) => b.kind === 'سهم' && b.name === 'A' && b.pct === 50)).toBe(true);
  });
  it('flags a sector above 30% even if each stock is below', () => {
    const c = concentration([{ ticker: 'A', shares: 20 }, { ticker: 'B', shares: 20 }, { ticker: 'C', shares: 30 }, { ticker: 'D', shares: 30 }], stocks);
    expect(c.breaches.filter((b) => b.kind === 'سهم')).toHaveLength(0);
    expect(c.breaches.find((b) => b.kind === 'قطاع')?.name).toBe('بنوك');
  });
  it('exactly 30% does not breach', () => {
    const c = concentration([{ ticker: 'A', shares: 30 }, { ticker: 'C', shares: 30 }, { ticker: 'D', shares: 40 }], stocks);
    expect(c.breaches.filter((b) => b.name === 'A')).toHaveLength(0);
  });
  it('empty portfolio has no breaches', () => {
    expect(concentration([], stocks).breaches).toHaveLength(0);
  });
  it('default portfolio stats are consistent', () => {
    const p = defaultPortfolio();
    const px = p.positions.map((x) => ({ ticker: x.ticker, price: x.entry }));
    const s = portfolioStats(p, px);
    expect(s.totalValue).toBeCloseTo(p.cash + s.marketValue);
    expect(s.unrealized).toBeLessThan(0); // at entry price, fees make unrealized slightly negative
    expect(p.cash).toBeGreaterThan(0);
  });
});
