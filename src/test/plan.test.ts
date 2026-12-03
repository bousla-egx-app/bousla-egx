import { describe, expect, it } from 'vitest';
import { buildPlan, confirmedBars } from '../engine/plan';
import { buildStocks } from './fixtures/stocks';
import type { Bar } from '../types';

const mkBars = (n: number): Bar[] => Array.from({ length: n }, (_, i) => {
  const c = 100 + Math.sin(i / 6) * 6 + i * 0.1;
  return { date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}-${i}`, open: c - 0.5, high: c + 1.5, low: c - 1.5, close: c, volume: 1000 + (i % 5) * 100 };
});
describe('trade plan', () => {
  const s = buildStocks()[0];
  const bars = mkBars(160);
  it('has ordered levels, filters and no dependence on the live price', () => {
    const p = buildPlan(s, bars)!;
    expect(p.levels.map((l) => l.key)).toEqual(['entry', 'stop', 't1', 't2', 't3']);
    expect(p.levels[1].price).toBeLessThan(p.levels[0].price);
    expect(p.levels[4].price).toBeGreaterThan(p.levels[3].price);
    expect(p.filters).toHaveLength(4);
    const p2 = buildPlan({ ...s, price: s.price * 1.2 }, bars)!;
    expect(p2.levels.map((l) => l.price)).toEqual(p.levels.map((l) => l.price));
  });
  it('manual override recomputes distance and R:R', () => {
    const p = buildPlan(s, bars, undefined, { stop: buildPlan(s, bars)!.levels[0].price - 1 })!;
    expect(p.levels[1].price).toBeCloseTo(p.levels[0].price - 1, 5);
    expect(p.levels[2].rr).toBeGreaterThan(0);
  });
  it('ignores today bar before the close and empty placeholder bars', () => {
    const b: Bar[] = [...mkBars(50)];
    const ph = { date: '2026-12-03', open: 1, high: 1, low: 1, close: 1, volume: 0 };
    expect(confirmedBars([...b, ph], new Date('2026-12-03T12:00:00Z'))).toHaveLength(50);
    const real = { date: '2026-12-03', open: 1, high: 2, low: 1, close: 2, volume: 10 };
    expect(confirmedBars([...b, real], new Date('2026-12-03T08:00:00Z'))).toHaveLength(50);
    expect(confirmedBars([...b, real], new Date('2026-12-03T14:00:00Z'))).toHaveLength(51);
  });
  it('returns null with too little history', () => { expect(buildPlan(s, mkBars(20))).toBeNull(); });
});
