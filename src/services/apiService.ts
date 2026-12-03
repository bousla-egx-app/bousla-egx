import type { Benchmark, MacroEvent, MarketOverview, NewsItem, Stock, StockDetail } from '../types';

/** Phase 2: client for the FastAPI backend (backend/). Every call has a timeout and throws on failure; callers fall back to local data. */
const env = import.meta.env as Record<string, string | undefined>;
// Same origin when the backend serves the app (hosted link). Local dev servers (5173 / 4173) talk to the backend on :8000.
const devPort = typeof window !== 'undefined' && ['5173', '4173'].includes(window.location.port);
export const API_BASE = (env.VITE_API_BASE_URL ?? (devPort ? 'http://localhost:8000' : '')).replace(/\/$/, '');

export interface BackendHealth {
  status: string; provider: string; lastPriceSync: string | null; lastNewsSync: string | null; lastSyncAt: string | null;
  syncStatus: string; liveTickers: number; cachedTickers: number; unavailableTickers: number; totalTickers: number; llmEnabled: boolean;
}
export interface BackendStock extends Stock { news?: NewsItem[] }
export interface MacroPayload { benchmarks: Benchmark[]; events: MacroEvent[] }
export interface SeriesPoint { date: string; value: number }
export interface MarketSeries { points: SeriesPoint[]; changePct: number | null; coverage: number; label?: string }
export interface IntradayBar { t: number; open: number; high: number; low: number; close: number; volume: number }
export interface Intraday { symbol: string; interval: string; source: string; bars: IntradayBar[]; hasVolume: boolean; note: string }
export interface CompareSeries { ticker: string; nameAr: string; sector: string; points: SeriesPoint[]; changePct: number }
export interface ComparePayload { series: CompareSeries[]; market: MarketSeries | null; days: number }
export interface MarketRowDto {
  ticker: string; name: string; price: number; changePct: number; marketCap: number | null; revenue: number | null;
  deep: boolean; index: string | null; sector: string | null; nameAr: string | null; verified: boolean | null; asOf: string;
}
export interface CorrelationPayload { tickers: string[]; names: string[]; matrix: (number | null)[][]; days: number; from: string | null; to: string | null }
export interface CoverageRow { ticker: string; name: string; tracked: boolean; barCount: number; asOf: string | null; present: Record<string, boolean>; missing: string[] }
export interface Coverage { count: number; fields: { key: string; label: string }[]; totals: Record<string, number>; rows: CoverageRow[]; lastCoverageSync: string | null }
export interface MarketAll { count: number; rows: MarketRowDto[] }
export interface SourceCheck { name: string; price: number; date: string; ok?: boolean }
export interface DataHealth {
  session: string | null; lastPriceSync: string | null; lastFundamentalsSync: string | null; lastMarketListSync: string | null; lastNewsSync: string | null;
  priceCheck: { session: string; tickers: number; verified: number; unverified: number; historyRebuilt: string[]; tvRows: number; tvError: string } | null;
  marketRows: number; tracked: number; verified: number;
  issues: { ticker: string; price: number; asOf: string; source: string; verified: boolean | null; sources: SourceCheck[]; notes: string[]; error: string | null }[];
  sources: { name: string; kind: string; ok: number; fail: number; lastOkAt: string | null; lastError: string }[];
}

export const ACCESS_KEY = 'bousla-access-code';
export const getAccessCode = () => { try { return localStorage.getItem(ACCESS_KEY) ?? ''; } catch { return ''; } };
export const setAccessCode = (v: string) => { try { if (v) localStorage.setItem(ACCESS_KEY, v); else localStorage.removeItem(ACCESS_KEY); } catch { /* private mode */ } };

async function call<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const ctl = new AbortController();
  const timer = window.setTimeout(() => ctl.abort(), init?.timeoutMs ?? 6000);
  try {
    const res = await fetch(`${API_BASE}${path}`, { ...init, signal: ctl.signal, headers: { 'Content-Type': 'application/json', ...(getAccessCode() ? { 'X-Access-Code': getAccessCode() } : {}), ...(init?.headers ?? {}) } });
    if (res.status === 401) window.dispatchEvent(new Event('bousla-locked'));
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const err = new Error(`HTTP ${res.status}`) as Error & { status?: number; body?: unknown };
      err.status = res.status; err.body = body;
      throw err;
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export const api = {
  // A sleeping free instance can take up to a minute to wake, so the first health check waits far longer
  // than a normal one. Every later call is short: the instance is already awake by then.
  health: (timeoutMs = 4000) => call<BackendHealth>('/api/health', { timeoutMs }),
  stocks: () => call<BackendStock[]>('/api/stocks', { timeoutMs: 20000 }),
  overview: () => call<MarketOverview>('/api/market/overview', { timeoutMs: 15000 }),
  stock: (ticker: string) => call<StockDetail>(`/api/stocks/${encodeURIComponent(ticker)}`, { timeoutMs: 8000 }),
  macro: () => call<MacroPayload>('/api/macro', { timeoutMs: 15000 }),
  intraday: () => call<Intraday>('/api/market/intraday', { timeoutMs: 20000 }),
  marketSeries: (days = 120) => call<MarketSeries>(`/api/market/series?days=${days}`, { timeoutMs: 15000 }),
  compare: (tickers: string[], days = 252) =>
    call<ComparePayload>(`/api/compare?tickers=${encodeURIComponent(tickers.join(','))}&days=${days}`, { timeoutMs: 20000 }),
  marketAll: (search = '', sort = 'market_cap') => call<MarketAll>(`/api/market/all?search=${encodeURIComponent(search)}&sort=${sort}`, { timeoutMs: 20000 }),
  authCheck: () => call<{ required: boolean; ok: boolean }>('/api/auth/check', { timeoutMs: 70000 }),
  correlation: (days = 126) => call<CorrelationPayload>(`/api/analytics/correlation?days=${days}`, { timeoutMs: 20000 }),
  coverage: () => call<Coverage>('/api/coverage', { timeoutMs: 30000 }),
  dataHealth: () => call<DataHealth>('/api/data/health', { timeoutMs: 20000 }),
  syncNow: () => call<Record<string, unknown>>('/api/sync/now', { method: 'POST', timeoutMs: 90000 }),
  analyze: (b: { ticker: string; title: string; rawText: string; source: string }) =>
    call<NewsItem & { analysis: { direction: string; keyMetric: string; valuationImpact: string; impact: number; mode?: string } }>('/api/disclosures/analyze', { method: 'POST', body: JSON.stringify(b), timeoutMs: 45000 }),
  chat: (message: string, contextSnapshot: unknown) =>
    call<{ mode: 'llm' | 'local'; reply: string | null; reason?: string }>('/api/chat', { method: 'POST', body: JSON.stringify({ message, contextSnapshot }), timeoutMs: 45000 }),
};

/** Backend stocks are the only source of market data. Tickers the backend has no real data for are simply absent. */
export function mergeStocks(local: Stock[], remote: BackendStock[]): Stock[] {
  void local;
  return remote.map((r) => {
    const { news: _news, ...rest } = r;
    void _news;
    return rest as Stock;
  });
}
