import type { Bar } from '../types';

export type Tf = 'D' | 'W' | 'M';

/** Daily bars -> weekly or monthly bars. EGX weeks run Sunday to Thursday, so the week key is the Sunday on or before the date. */
export function resample(bars: Bar[], tf: Tf): Bar[] {
  if (tf === 'D') return bars;
  const keyOf = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    if (tf === 'M') return iso.slice(0, 7);
    const back = d.getUTCDay(); // Sunday = 0 -> start of EGX week
    d.setUTCDate(d.getUTCDate() - back);
    return d.toISOString().slice(0, 10);
  };
  const out: Bar[] = [];
  let curKey = '';
  for (const b of bars) {
    const k = keyOf(b.date);
    if (k !== curKey) { out.push({ ...b }); curKey = k; continue; }
    const c = out[out.length - 1];
    c.high = Math.max(c.high, b.high);
    c.low = Math.min(c.low, b.low);
    c.close = b.close;
    c.volume += b.volume;
    c.date = b.date;
  }
  return out;
}

export function heikinAshi(bars: Bar[]): Bar[] {
  const out: Bar[] = [];
  bars.forEach((b, i) => {
    const close = (b.open + b.high + b.low + b.close) / 4;
    const open = i === 0 ? (b.open + b.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    out.push({ ...b, open, close, high: Math.max(b.high, open, close), low: Math.min(b.low, open, close) });
  });
  return out;
}

export function emaSeries(vals: number[], period: number): (number | null)[] {
  const k = 2 / (period + 1);
  const out: (number | null)[] = [];
  let prev: number | null = null;
  vals.forEach((v, i) => {
    if (i < period - 1) { out.push(null); return; }
    if (prev == null) { prev = vals.slice(0, period).reduce((a, b) => a + b, 0) / period; out.push(prev); return; }
    prev = v * k + prev * (1 - k);
    out.push(prev);
  });
  return out;
}

/** Wilder RSI. */
export function rsiSeries(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = closes.map(() => null);
  if (closes.length <= period) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  const rs = () => (loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  out[period] = rs();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = rs();
  }
  return out;
}

export function macdSeries(closes: number[], fast = 12, slow = 26, sig = 9) {
  const ef = emaSeries(closes, fast), es = emaSeries(closes, slow);
  const macd = closes.map((_, i) => (ef[i] != null && es[i] != null ? (ef[i] as number) - (es[i] as number) : null));
  const firstIdx = macd.findIndex((v) => v != null);
  const signal: (number | null)[] = macd.map(() => null);
  if (firstIdx >= 0) {
    const sub = macd.slice(firstIdx) as number[];
    emaSeries(sub, sig).forEach((v, j) => { signal[firstIdx + j] = v; });
  }
  const hist = macd.map((m, i) => (m != null && signal[i] != null ? m - (signal[i] as number) : null));
  return { macd, signal, hist };
}

export interface Level { price: number; kind: 'support' | 'resistance'; touches: number }

/** Support and resistance from swing pivots, clustered within 1%, nearest few to the last close. */
export function supportResistance(bars: Bar[], wing = 3, maxEach = 3): Level[] {
  if (bars.length < wing * 2 + 3) return [];
  const piv: { price: number; hi: boolean }[] = [];
  for (let i = wing; i < bars.length - wing; i++) {
    const w = bars.slice(i - wing, i + wing + 1);
    if (bars[i].high === Math.max(...w.map((b) => b.high))) piv.push({ price: bars[i].high, hi: true });
    if (bars[i].low === Math.min(...w.map((b) => b.low))) piv.push({ price: bars[i].low, hi: false });
  }
  const clusters: { sum: number; n: number }[] = [];
  for (const p of piv.sort((a, b) => a.price - b.price)) {
    const c = clusters[clusters.length - 1];
    if (c && Math.abs(p.price / (c.sum / c.n) - 1) < 0.01) { c.sum += p.price; c.n += 1; } else clusters.push({ sum: p.price, n: 1 });
  }
  const last = bars[bars.length - 1].close;
  const lv = clusters.filter((c) => c.n >= 2).map((c) => ({ price: c.sum / c.n, touches: c.n }));
  const below = lv.filter((l) => l.price < last).sort((a, b) => b.price - a.price).slice(0, maxEach).map((l) => ({ ...l, kind: 'support' as const }));
  const above = lv.filter((l) => l.price > last).sort((a, b) => a.price - b.price).slice(0, maxEach).map((l) => ({ ...l, kind: 'resistance' as const }));
  return [...below, ...above];
}

/** Slow stochastic (14,3,3). */
export function stochSeries(bars: Bar[], kp = 14, ks = 3, dp = 3) {
  const raw: (number | null)[] = bars.map((_, i) => {
    if (i < kp - 1) return null;
    const w = bars.slice(i - kp + 1, i + 1);
    const hh = Math.max(...w.map((b) => b.high)), ll = Math.min(...w.map((b) => b.low));
    return hh === ll ? 50 : ((bars[i].close - ll) / (hh - ll)) * 100;
  });
  const sma = (arr: (number | null)[], n: number) => arr.map((_, i) => {
    const w = arr.slice(Math.max(0, i - n + 1), i + 1);
    return i >= n - 1 && w.every((v) => v != null) ? (w as number[]).reduce((a, b) => a + b, 0) / n : null;
  });
  const k = sma(raw, ks);
  return { k, d: sma(k, dp) };
}

/** Wilder ADX with +DI and -DI. */
export function adxSeries(bars: Bar[], period = 14) {
  const n = bars.length;
  const adx: (number | null)[] = Array(n).fill(null), pdi: (number | null)[] = Array(n).fill(null), mdi: (number | null)[] = Array(n).fill(null);
  if (n <= period * 2) return { adx, pdi, mdi };
  const tr: number[] = [0], pdm: number[] = [0], mdm: number[] = [0];
  for (let i = 1; i < n; i++) {
    const up = bars[i].high - bars[i - 1].high, dn = bars[i - 1].low - bars[i].low;
    pdm.push(up > dn && up > 0 ? up : 0);
    mdm.push(dn > up && dn > 0 ? dn : 0);
    tr.push(Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - bars[i - 1].close), Math.abs(bars[i].low - bars[i - 1].close)));
  }
  let sTr = tr.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let sP = pdm.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let sM = mdm.slice(1, period + 1).reduce((a, b) => a + b, 0);
  const dx: number[] = [];
  for (let i = period; i < n; i++) {
    if (i > period) { sTr = sTr - sTr / period + tr[i]; sP = sP - sP / period + pdm[i]; sM = sM - sM / period + mdm[i]; }
    const p = sTr ? (100 * sP) / sTr : 0, m = sTr ? (100 * sM) / sTr : 0;
    pdi[i] = p; mdi[i] = m;
    dx.push(p + m ? (100 * Math.abs(p - m)) / (p + m) : 0);
    if (dx.length === period) adx[i] = dx.reduce((a, b) => a + b, 0) / period;
    else if (dx.length > period) adx[i] = ((adx[i - 1] as number) * (period - 1) + dx[dx.length - 1]) / period;
  }
  return { adx, pdi, mdi };
}

/** Ichimoku (9,26,52). Senkou spans are returned aligned to the bar they are calculated on; the chart shifts them 26 bars ahead. */
export function ichimoku(bars: Bar[]) {
  const mid = (i: number, p: number) => {
    if (i < p - 1) return null;
    const w = bars.slice(i - p + 1, i + 1);
    return (Math.max(...w.map((b) => b.high)) + Math.min(...w.map((b) => b.low))) / 2;
  };
  const tenkan = bars.map((_, i) => mid(i, 9));
  const kijun = bars.map((_, i) => mid(i, 26));
  const spanA = bars.map((_, i) => (tenkan[i] != null && kijun[i] != null ? ((tenkan[i] as number) + (kijun[i] as number)) / 2 : null));
  const spanB = bars.map((_, i) => mid(i, 52));
  return { tenkan, kijun, spanA, spanB };
}
