import { describe, expect, it } from 'vitest';
import { computeFib, levelReaction, readFib } from '../engine/fibonacci';
import type { Bar } from '../types';

const mk = (closes: number[]): Bar[] => closes.map((c, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, open: c, high: c + 1, low: c - 1, close: c, volume: 1000 }));

describe('fibonacci', () => {
  it('builds pullback levels after a rally', () => {
    const closes = [...Array(10).fill(0).map((_, i) => 100 + i * 2), ...Array(5).fill(0).map((_, i) => 118 - i * 2)]; // 100..118 then down to 110
    const f = computeFib(mk(closes), 126)!;
    expect(f.dir).toBe('up');
    const l = (r: number) => f.levels.find((x) => x.ratio === r)!.price;
    expect(l(0)).toBeCloseTo(f.high.price);
    expect(l(1)).toBeCloseTo(f.low.price);
    expect(l(0.5)).toBeCloseTo((f.high.price + f.low.price) / 2);
    expect(l(0.618)).toBeCloseTo(f.high.price - 0.618 * f.range);
    expect(l(1.618)).toBeGreaterThan(f.high.price);
  });
  it('returns null for a flat range', () => {
    expect(computeFib(mk(Array(30).fill(100)))).toBeNull();
  });
  it('reads the zone and counts reactions', () => {
    const closes = [...Array(10).fill(0).map((_, i) => 100 + i * 2), ...Array(5).fill(0).map((_, i) => 118 - i * 2)];
    const f = computeFib(mk(closes))!;
    const r = readFib(f);
    expect(r.zone).toContain('%');
    expect(r.support || r.resistance).toBeTruthy();
    const rx = levelReaction(mk(closes), 110);
    expect(rx.touches).toBeGreaterThanOrEqual(0);
  });
});
