import type { Position, Portfolio, Stock } from '../types';

export interface SizingInput {
  capital: number;
  riskPct: number;
  entry: number;
  stop: number;
  target: number;
  feesPct: number; // round trip %
}

export interface SizingResult {
  valid: boolean;
  shares: number;
  cost: number;
  costPctOfCapital: number;
  riskAmount: number;
  breakeven: number;
  netProfitAtTarget: number;
  netLossAtStop: number;
  rr: number;
  warnings: string[];
}

/** Fees are split evenly between entry and exit sides: each side costs feesPct/2 of its notional. */
export function sizePosition(i: SizingInput): SizingResult {
  const f = i.feesPct / 100 / 2;
  const warnings: string[] = [];
  const empty: SizingResult = { valid: false, shares: 0, cost: 0, costPctOfCapital: 0, riskAmount: 0, breakeven: 0, netProfitAtTarget: 0, netLossAtStop: 0, rr: 0, warnings };
  if (!(i.capital > 0 && i.entry > 0 && i.stop > 0 && i.target > 0)) return empty;
  if (i.stop >= i.entry) { warnings.push('وقف الخسارة يجب أن يكون أقل من سعر الدخول'); return empty; }
  if (i.target <= i.entry) warnings.push('السعر المستهدف أقل من أو يساوي سعر الدخول');
  const riskAmount = i.capital * (i.riskPct / 100);
  const lossPerShare = i.entry - i.stop + i.entry * f + i.stop * f;
  const costPerShare = i.entry * (1 + f);
  const byRisk = Math.floor(riskAmount / lossPerShare);
  const byCapital = Math.floor(i.capital / costPerShare);
  const shares = Math.max(0, Math.min(byRisk, byCapital));
  if (byCapital < byRisk) warnings.push('عدد الأسهم محدود برأس المال المتاح وليس بنسبة المخاطرة');
  const cost = shares * costPerShare;
  const breakeven = (i.entry * (1 + f)) / (1 - f);
  const netProfitAtTarget = shares * (i.target * (1 - f) - i.entry * (1 + f));
  const netLossAtStop = shares * (i.entry * (1 + f) - i.stop * (1 - f));
  const rr = netLossAtStop > 0 ? netProfitAtTarget / netLossAtStop : 0;
  if (i.riskPct > 2) warnings.push('نسبة المخاطرة أعلى من 2% من رأس المال لكل صفقة');
  if (rr < 1.5) warnings.push('نسبة العائد للمخاطرة الصافية أقل من 1.5:1');
  return { valid: true, shares, cost, costPctOfCapital: (cost / i.capital) * 100, riskAmount, breakeven, netProfitAtTarget, netLossAtStop, rr, warnings };
}

export interface TrailingResult {
  stopLevel: number;
  lockedNetProfit: number;
  lockedNetPct: number;
  stopAboveEntry: boolean;
}

export function trailingStop(entry: number, peak: number, trailPct: number, shares: number, feesPct: number): TrailingResult {
  const f = feesPct / 100 / 2;
  const stopLevel = peak * (1 - trailPct / 100);
  const lockedNetProfit = shares * (stopLevel * (1 - f) - entry * (1 + f));
  const lockedNetPct = entry > 0 ? (lockedNetProfit / (shares * entry * (1 + f) || 1)) * 100 : 0;
  return { stopLevel, lockedNetProfit, lockedNetPct, stopAboveEntry: stopLevel > entry };
}

export interface Concentration {
  bySector: { name: string; value: number; pct: number }[];
  byTicker: { name: string; value: number; pct: number }[];
  breaches: { kind: 'سهم' | 'قطاع'; name: string; pct: number }[];
  invested: number;
}

/** Concentration is measured on invested (market) value of open positions. */
export function concentration(positions: { ticker: string; shares: number }[], stocks: Pick<Stock, 'ticker' | 'sector' | 'price'>[], limitPct = 30): Concentration {
  const map = new Map(stocks.map((s) => [s.ticker, s]));
  const sec = new Map<string, number>();
  const tk = new Map<string, number>();
  let invested = 0;
  for (const p of positions) {
    const s = map.get(p.ticker);
    if (!s) continue;
    const v = p.shares * s.price;
    invested += v;
    sec.set(s.sector, (sec.get(s.sector) ?? 0) + v);
    tk.set(p.ticker, (tk.get(p.ticker) ?? 0) + v);
  }
  const rows = (m: Map<string, number>) =>
    [...m.entries()].map(([name, value]) => ({ name, value, pct: invested > 0 ? (value / invested) * 100 : 0 })).sort((a, b) => b.value - a.value);
  const bySector = rows(sec);
  const byTicker = rows(tk);
  const breaches = [
    ...byTicker.filter((r) => r.pct > limitPct).map((r) => ({ kind: 'سهم' as const, name: r.name, pct: r.pct })),
    ...bySector.filter((r) => r.pct > limitPct).map((r) => ({ kind: 'قطاع' as const, name: r.name, pct: r.pct })),
  ];
  return { bySector, byTicker, breaches, invested };
}

export interface PortfolioStats {
  marketValue: number;
  totalValue: number;
  unrealized: number;
  realized: number;
  netReturnPct: number;
}

export function portfolioStats(p: Portfolio, stocks: Pick<Stock, 'ticker' | 'price'>[]): PortfolioStats {
  const map = new Map(stocks.map((s) => [s.ticker, s.price]));
  const f = p.feePct / 100 / 2;
  let marketValue = 0;
  let unrealized = 0;
  for (const pos of p.positions) {
    const px = map.get(pos.ticker) ?? pos.entry;
    marketValue += pos.shares * px;
    unrealized += pos.shares * px * (1 - f) - pos.shares * pos.entry - pos.entryFees;
  }
  const realized = p.closed.reduce((a, c) => a + c.netPnl, 0);
  const totalValue = p.cash + marketValue;
  const netReturnPct = p.startCapital > 0 ? ((totalValue - p.startCapital) / p.startCapital) * 100 : 0;
  return { marketValue, totalValue, unrealized, realized, netReturnPct };
}

export function buyCost(shares: number, price: number, feePct: number) {
  const fee = shares * price * (feePct / 100 / 2);
  return { fee, total: shares * price + fee };
}

export function closeTrade(pos: Position, exit: number, feePct: number): { exitFees: number; netPnl: number } {
  const exitFees = pos.shares * exit * (feePct / 100 / 2);
  const netPnl = pos.shares * exit - exitFees - pos.shares * pos.entry - pos.entryFees;
  return { exitFees, netPnl };
}
