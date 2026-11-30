import { describe, expect, it } from 'vitest';
import { adxSeries, ichimoku, stochSeries, heikinAshi, macdSeries, resample, rsiSeries, supportResistance } from '../engine/ta';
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
  it('stochastic, adx and ichimoku behave on a steady uptrend', () => {
    const bars = Array.from({ length: 80 }, (_, i) => bar(`d${i}`, 100 + i, 102 + i, 99 + i, 101.5 + i));
    const st = stochSeries(bars);
    expect(st.k[79]).toBeGreaterThan(80);
    const a = adxSeries(bars);
    expect(a.adx[79]).toBeGreaterThan(40);
    expect((a.pdi[79] as number) > (a.mdi[79] as number)).toBe(true);
    const ic = ichimoku(bars);
    expect(ic.tenkan[79]).toBeGreaterThan(ic.kijun[79] as number);
    expect(ic.spanB[50]).toBeNull();
    expect(ic.spanB[60]).not.toBeNull();
  });
});

import { computeBreadth, corrPairs, sectorRotation } from '../engine/breadth';
const mk = (o: Record<string, unknown>) => ({ ticker: 'X', sector: 'بنوك', price: 10, changePct: 1, ma20: 9, ma50: 9, ma200: 8, rsi: 50, volume: 1, avgVolume20: 1, rangePos52: 50, r1w: 1, r1m: 2, r3m: 5, ...o }) as never;
describe('breadth', () => {
  it('counts breadth and rotates sectors', () => {
    const st = [mk({}), mk({ ticker: 'Y', changePct: -2, price: 7, rsi: 25, rangePos52: 2 }), mk({ ticker: 'Z', sector: 'عقارات', r3m: -4, r1m: 3 })];
    const b = computeBreadth(st);
    expect(b.up).toBe(2); expect(b.down).toBe(1); expect(b.lows52).toBe(1); expect(b.oversold).toBe(1); expect(b.aboveMa50).toBe(2);
    const r = sectorRotation(st);
    expect(r.rows.find((x) => x.sector === 'عقارات')?.quadrant).toBe('تحسن');
    expect(r.rows.find((x) => x.sector === 'بنوك')?.n).toBe(2);
  });
  it('ranks correlation pairs', () => {
    const p = corrPairs(['A', 'B', 'C'], [[1, 0.9, -0.2], [0.9, 1, 0.1], [-0.2, 0.1, 1]]);
    expect(p.highest[0]).toMatchObject({ a: 'A', b: 'B' });
    expect(p.lowest[0]).toMatchObject({ a: 'A', b: 'C' });
  });
});

import { EMPTY_ADV, passAdv } from '../engine/screen';
describe('advanced screen', () => {
  it('excludes stocks missing the data and applies thresholds', () => {
    const s = mk({ pe: 6, pb: 1, ma200: 8, macd: { macd: 1, signal: 0, hist: 1, prevHist: 0.5 } });
    expect(passAdv(s, { ...EMPTY_ADV, peMax: '8', aboveMa200: true, macdUp: true })).toBe(true);
    expect(passAdv(s, { ...EMPTY_ADV, peMax: '5' })).toBe(false);
    expect(passAdv(mk({ pe: null }), { ...EMPTY_ADV, peMax: '8' })).toBe(false);
    expect(passAdv(mk({}), { ...EMPTY_ADV, adxMin: '20' })).toBe(false);
  });
});

import { stockReportHtml } from '../utils/report';
describe('report', () => {
  it('omits missing fields and escapes text', () => {
    const h = stockReportHtml(mk({ ticker: 'A<B', nameAr: 'x', index: 'EGX30', pe: null, pb: 1.5, eps: null }));
    expect(h).toContain('A&lt;B');
    expect(h).not.toContain('P/E');
    expect(h).toContain('P/B');
  });
});
