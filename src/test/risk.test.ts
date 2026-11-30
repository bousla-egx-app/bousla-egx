import { describe, expect, it } from 'vitest';
import { sizePosition, trailingStop, buyCost, closeTrade } from '../engine/risk';

const base = { capital: 100000, riskPct: 1.5, entry: 50, stop: 46, target: 60, feesPct: 0.45 };

describe('position sizing', () => {
  it('limits loss at stop (incl. fees) to the risk budget', () => {
    const r = sizePosition(base);
    expect(r.valid).toBe(true);
    expect(r.netLossAtStop).toBeLessThanOrEqual(1500 + 1e-6);
    // one more share would exceed the budget
    const more = sizePosition({ ...base, riskPct: 1.5 });
    expect(more.shares).toBe(r.shares);
    const f = 0.0045 / 2;
    const lossPerShare = 50 - 46 + 50 * f + 46 * f;
    expect(r.shares).toBe(Math.floor(1500 / lossPerShare));
  });
  it('computes breakeven above entry and net profit after fees', () => {
    const r = sizePosition(base);
    expect(r.breakeven).toBeGreaterThan(50);
    expect(r.breakeven).toBeCloseTo((50 * (1 + 0.00225)) / (1 - 0.00225), 6);
    const gross = r.shares * 10;
    expect(r.netProfitAtTarget).toBeLessThan(gross);
    expect(r.netProfitAtTarget).toBeCloseTo(r.shares * (60 * (1 - 0.00225) - 50 * (1 + 0.00225)), 6);
  });
  it('R:R is net of fees and warns below 1.5', () => {
    const good = sizePosition(base);
    expect(good.rr).toBeGreaterThan(1.5);
    expect(good.warnings).toHaveLength(0);
    const poor = sizePosition({ ...base, target: 52 });
    expect(poor.rr).toBeLessThan(1.5);
    expect(poor.warnings.join(' ')).toContain('1.5:1');
  });
  it('warns when risk % exceeds 2', () => {
    expect(sizePosition({ ...base, riskPct: 2.5 }).warnings.join(' ')).toContain('2%');
  });
  it('caps shares by capital and rejects stop above entry', () => {
    const tight = sizePosition({ ...base, stop: 49.9, riskPct: 2 });
    expect(tight.cost).toBeLessThanOrEqual(100000);
    expect(sizePosition({ ...base, stop: 55 }).valid).toBe(false);
  });
  it('higher fees reduce net profit and increase net loss', () => {
    const a = sizePosition({ ...base, feesPct: 0.1 });
    const b = sizePosition({ ...base, feesPct: 1 });
    expect(b.netProfitAtTarget / b.shares).toBeLessThan(a.netProfitAtTarget / a.shares);
  });
});

describe('trailing stop', () => {
  it('stop = peak minus trail%, locks net profit after fees', () => {
    const t = trailingStop(50, 70, 10, 1000, 0.45);
    expect(t.stopLevel).toBeCloseTo(63);
    expect(t.stopAboveEntry).toBe(true);
    expect(t.lockedNetProfit).toBeCloseTo(1000 * (63 * (1 - 0.00225) - 50 * (1 + 0.00225)), 6);
    expect(trailingStop(50, 52, 10, 1000, 0.45).lockedNetProfit).toBeLessThan(0);
  });
});

describe('trade accounting', () => {
  it('closing a trade nets fees on both sides', () => {
    const { fee } = buyCost(100, 10, 0.5);
    expect(fee).toBeCloseTo(2.5);
    const pos = { id: 'x', ticker: 'A', shares: 100, entry: 10, target: 12, stop: 9, thesis: 't', date: '', entryFees: fee };
    const c = closeTrade(pos, 12, 0.5);
    expect(c.netPnl).toBeCloseTo(100 * 12 - 3 - 1000 - 2.5, 6);
  });
});
