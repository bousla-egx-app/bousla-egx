import { describe, expect, it } from 'vitest';
import { financialScore, newsScore, scoreStock, signalFor, technicalScore, isFomo, WEIGHTS } from '../engine/scoring';
import { buildStocks } from './fixtures/stocks';
import { buildNews } from './fixtures/news';

describe('scoring engine', () => {
  it('weights sum to 1 (35/35/30)', () => {
    expect(WEIGHTS.financial + WEIGHTS.technical + WEIGHTS.news).toBeCloseTo(1);
    expect(WEIGHTS).toEqual({ financial: 0.35, technical: 0.35, news: 0.3 });
  });
  it('signal thresholds at boundaries', () => {
    expect(signalFor(100)).toBe('فرصة قوية');
    expect(signalFor(75)).toBe('فرصة قوية');
    expect(signalFor(74.9)).toBe('مراقبة');
    expect(signalFor(55)).toBe('مراقبة');
    expect(signalFor(54.9)).toBe('حذر');
    expect(signalFor(40)).toBe('حذر');
    expect(signalFor(39.9)).toBe('خروج / تجنب');
    expect(signalFor(0)).toBe('خروج / تجنب');
  });
  it('news score is neutral at 50 and moves 2.5 per impact point, clamped', () => {
    expect(newsScore([])).toBe(50);
    expect(newsScore([{ impact: 8 }])).toBe(70);
    expect(newsScore([{ impact: -8 }, { impact: -5 }])).toBe(17.5);
    expect(newsScore([{ impact: 15 }, { impact: 15 }, { impact: 15 }])).toBe(100);
    expect(newsScore([], -80)).toBe(0);
  });
  it('financial score rewards quality and punishes leverage / losses', () => {
    const good = financialScore({ pe: 6, revenueGrowth: 35, debtToEquity: 0.2, roe: 30 });
    const bad = financialScore({ pe: -1, revenueGrowth: -3, debtToEquity: 3, roe: -2 });
    expect(good).toBeGreaterThan(85);
    expect(bad).toBeLessThan(15);
  });
  it('technical score penalises overbought RSI', () => {
    const base = { price: 100, ma20: 98, ma50: 96, volume: 1_500_000, avgVolume20: 1_000_000, support: 90, resistance: 115 };
    expect(technicalScore({ ...base, rsi: 60 })).toBeGreaterThan(technicalScore({ ...base, rsi: 80 }));
  });
  it('total = weighted sum and recalculates when news changes', () => {
    const s = buildStocks()[0];
    const base = scoreStock(s, []);
    expect(base.total).toBeCloseTo(base.financial! * 0.35 + base.technical * 0.35 + base.news * 0.3, 0);
    const up = scoreStock(s, [{ impact: 15 } as never]);
    const down = scoreStock(s, [{ impact: -15 } as never]);
    expect(up.total).toBeGreaterThan(base.total);
    expect(down.total).toBeLessThan(base.total);
  });
  it('dataset has 35+ stocks across three indices with valid scores', () => {
    const stocks = buildStocks();
    const news = buildNews();
    expect(stocks.length).toBeGreaterThanOrEqual(35);
    expect(new Set(stocks.map((s) => s.index))).toEqual(new Set(['EGX30', 'EGX70', 'EGX100']));
    for (const s of stocks) {
      const r = scoreStock(s, news.filter((n) => n.ticker === s.ticker));
      expect(r.total).toBeGreaterThanOrEqual(0);
      expect(r.total).toBeLessThanOrEqual(100);
      expect(s.history).toHaveLength(30);
      expect(s.history[29]).toBeCloseTo(s.price, 2);
      expect(s.stopLoss).toBeLessThan(s.price);
    }
  });
  it('anti-FOMO triggers on >9% gain or RSI > 72', () => {
    expect(isFomo({ changePct: 9.5, rsi: 50 })).toBe(true);
    expect(isFomo({ changePct: 2, rsi: 73 })).toBe(true);
    expect(isFomo({ changePct: 9, rsi: 72 })).toBe(false);
  });
});

describe('missing fundamentals are never invented', () => {
  const s = { ...buildStocks()[0], pe: null, revenueGrowth: null, debtToEquity: null, roe: null };
  it('no inputs: financial is null and the total uses technical and news only', () => {
    const r = scoreStock(s, []);
    expect(r.financial).toBeNull();
    expect(r.total).toBeCloseTo((r.technical * 0.35 + r.news * 0.3) / 0.65, 0);
  });
  it('P/E only: financial weight is reduced to 0.35 * 0.2', () => {
    const r = scoreStock({ ...s, pe: 6 }, []);
    expect(r.financial).toBe(100);
    const fw = 0.35 * 0.2;
    expect(r.total).toBeCloseTo((100 * fw + r.technical * 0.35 + r.news * 0.3) / (fw + 0.65), 0);
  });
});
