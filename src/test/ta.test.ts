import { describe, expect, it } from 'vitest';
import { heikinAshi, macdSeries, resample, rsiSeries, supportResistance } from '../engine/ta';
import { detectPatterns } from '../engine/patterns';
import type { Bar } from '../types';

const bar = (date: string, o: number, h: number, l: number, c: number, v = 100): Bar => ({ date, open: o, high: h, low: l, close: c, volume: v });

describe('ta', () => {
  it('resamples to EGX weeks (Sunday start) and months', () => {
    const bars = [bar('2026-11-22', 10, 11, 9, 10.5), bar('2026-11-23', 10.5, 12, 10, 11), bar('2026-11-29', 11, 13, 10.8, 12.5), bar('2026-11-30', 12.5, 14, 12, 13)];
    const w = resample(bars, 'W');
    expect(w.length).toBe(2);
    expect(w[0].high).toBe(12);
    expect(w[0].close).toBe(11);
    expect(w[1].volume).toBe(200);
    expect(resample(bars, 'M').length).toBe(1);
  });
  it('rsi is 100 on a straight rise and macd lines line up', () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + i);
    const r = rsiSeries(closes);
    expect(r[59]).toBe(100);
    const m = macdSeries(closes);
    expect(m.macd[59]).not.toBeNull();
    expect(m.hist.length).toBe(60);
  });
  it('heikin ashi keeps length', () => {
    expect(heikinAshi([bar('a', 1, 2, 0.5, 1.5), bar('b', 1.5, 2.5, 1, 2)]).length).toBe(2);
  });
  it('finds a bullish engulfing after a decline', () => {
    const bars: Bar[] = [];
    for (let i = 0; i < 8; i++) bars.push(bar(`2026-01-${10 + i}`, 100 - i * 2, 100 - i * 2 + 1, 100 - i * 2 - 3, 100 - i * 2 - 2));
    bars.push(bar('2026-01-18', 84, 90, 83, 89)); // big bull engulfing the last bear (open 86 close 84)
    const names = detectPatterns(bars).map((p) => p.name);
    expect(names).toContain('ابتلاع صاعد');
  });
  it('clusters pivots into levels', () => {
    const bars: Bar[] = [];
    for (let i = 0; i < 60; i++) { const base = 100 + 5 * Math.sin(i / 3); bars.push(bar(`d${i}`, base, base + 1, base - 1, base)); }
    expect(supportResistance(bars).length).toBeGreaterThan(0);
  });
});
