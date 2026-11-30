import { describe, expect, it } from 'vitest';
import { runScenario, DEFAULT_SCENARIO } from '../engine/scenario';
import { parseRows } from '../utils/importer';
import { applyQuote } from '../engine/market';
import { buildStocks } from './fixtures/stocks';
import { buildNews } from './fixtures/news';
import { MACRO } from './fixtures/macro';
import { defaultPortfolio } from './fixtures/portfolio';
import { localAnswer } from '../services/chatEngine';
import { scoreStock } from '../engine/scoring';

describe('scenario simulator', () => {
  it('zero shocks give zero impact; oil shock helps energy', () => {
    const stocks = buildStocks();
    const z = runScenario(DEFAULT_SCENARIO, stocks, []);
    expect(z.stocks.every((s) => s.impact === 0)).toBe(true);
    const o = runScenario({ ...DEFAULT_SCENARIO, oil: 30 }, stocks, [{ ticker: 'AMOC', shares: 100 }]);
    expect(o.portfolioImpactEgp).toBeGreaterThan(0);
  });
});

describe('import', () => {
  it('parses rows and reports bad ones', () => {
    const r = parseRows([{ ticker: 'comi', price: '95.5', changePercent: '1.2%', volume: '1,000' }, { ticker: '', price: 1 }, { ticker: 'X', price: 'abc' }]);
    expect(r.quotes).toEqual([{ ticker: 'COMI', price: 95.5, changePercent: 1.2, volume: 1000 }]);
    expect(r.errors).toHaveLength(2);
  });
});

describe('market', () => {
  it('applyQuote updates price and history', () => {
    const s = buildStocks()[0];
    const u = applyQuote(s, s.price * 1.05, 5, 123);
    expect(u.price).toBeCloseTo(s.price * 1.05, 2);
    expect(u.history[29]).toBeCloseTo(s.price * 1.05, 2);
    expect(u.volume).toBe(123);
  });
});

describe('chat engine (local)', () => {
  const stocks = buildStocks();
  const news = buildNews();
  const newsByTicker = new Map<string, typeof news>();
  for (const n of news) newsByTicker.set(n.ticker, [...(newsByTicker.get(n.ticker) ?? []), n]);
  const scores = new Map(stocks.map((s) => [s.ticker, scoreStock(s, newsByTicker.get(s.ticker) ?? [])]));
  const ctx = { stocks, scores, newsByTicker, macro: MACRO, portfolio: defaultPortfolio() };
  it('answers the quick prompts with tickers', () => {
    for (const q of ['إيه أفضل 3 فرص في EGX 100 دلوقتي؟', 'حلل مخاطر محفظتي', 'إيه الأسهم المستفيدة من ارتفاع النفط؟', 'قارن بين COMI و TMGH']) {
      const r = localAnswer(q, ctx);
      expect(r.text.length).toBeGreaterThan(30);
      expect(r.mode).toBe('local');
    }
    expect(localAnswer('قارن بين COMI و TMGH', ctx).tickers).toEqual(['COMI', 'TMGH']);
    expect(localAnswer('إيه الأسهم المستفيدة من ارتفاع النفط؟', ctx).tickers.length).toBeGreaterThan(0);
    expect(localAnswer('إيه أفضل 3 فرص في EGX 100 دلوقتي؟', ctx).tickers.length).toBe(3);
  });
});
