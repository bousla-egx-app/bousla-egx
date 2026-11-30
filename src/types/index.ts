export type IndexName = 'EGX30' | 'EGX70' | 'EGX100';
export type Signal = 'فرصة قوية' | 'مراقبة' | 'حذر' | 'خروج / تجنب';

export interface TechnicalRow { name: string; value: number; action: string }
export interface TechnicalSummary {
  score: number; label: string; buy: number; sell: number; neutral: number; counted: number;
  oscillators: TechnicalRow[]; movingAverages: TechnicalRow[];
}

export interface Bar { date: string; open: number; high: number; low: number; close: number; volume: number }

export interface Stock {
  ticker: string;
  nameAr: string;
  index: IndexName;
  sector: string;
  price: number;
  prevClose: number;
  changePct: number;
  volume: number;
  avgVolume20: number;
  pe: number | null;
  revenueGrowth: number | null;
  debtToEquity: number | null;
  roe: number | null;
  rsi: number;
  ma20: number;
  ma50: number;
  support: number;
  resistance: number;
  target: number;
  stopLoss: number;
  eventLabel?: string | null;
  eventDate?: string | null;
  marketCap?: number | null;
  history: number[]; // 30 daily closes, last = current price
  /** Phase 2: where this row came from. Absent = Phase 1 local sample data. */
  dataSource?: 'live' | 'cached';
  volumeSpikeRatio?: number | null;
  lastBarDate?: string;
  // Phase 3 analytics (all computed from real bars by the backend)
  pb?: number | null;
  eps?: number | null;
  /** Where the EPS / book value came from (live Yahoo, TradingView, or the dated snapshot). */
  fundamentalsSource?: string;
  fundamentalsAsOf?: string | null;
  roa?: number | null; profitMargin?: number | null; operatingMargin?: number | null; payoutRatio?: number | null;
  priceTarget?: number | null; priceTargetUpside?: number | null; analystConsensus?: string | null; analystCount?: number | null;
  beta?: number | null; epsGrowthForecast?: number | null; forwardPe?: number | null; earningsDate?: string | null; exDividendDate?: string | null;
  financials?: { years: string[]; periodEnding?: string[]; revenue?: (number|null)[]; revenueGrowth?: (number|null)[]; netIncome?: (number|null)[]; eps?: (number|null)[]; asOf?: string } | null;
  dividends?: { yield?: number; annual?: number; frequency?: string; payoutRatio?: number; nextExDate?: string; history?: { exDate: string; amount: number; payDate?: string | null }[] } | null;
  verification?: {
    sources: { name: string; price: number; date: string; ok?: boolean }[];
    verified: boolean; maxDeviation: number | null; yahooCheck: string; historyFrom: string; notes: string[]; sessionDate: string;
  } | null;
  dividendYield?: number | null;
  ma100?: number | null;
  ma200?: number | null;
  ema20?: number | null;
  high52?: number | null;
  low52?: number | null;
  rangePos52?: number | null;
  atr14?: number | null;
  volatility20?: number | null;
  r1w?: number | null;
  r1m?: number | null;
  r3m?: number | null;
  r6m?: number | null;
  r1y?: number | null;
  macd?: { macd: number; signal: number; hist: number; prevHist: number } | null;
  bollinger?: { upper: number; mid: number; lower: number; bandwidth: number | null; percentB: number } | null;
  stochastic?: { k: number; d: number } | null;
  adx14?: { adx: number; plusDI: number; minusDI: number } | null;
  williamsR?: number | null;
  cci20?: number | null;
  technical?: TechnicalSummary | null;
  barCount?: number | null;
  fetchedAt?: string | null;
}

export interface StockDetail extends Stock { bars: Bar[]; news: NewsItem[] }

export interface MarketIndex { key: string; nameAr: string; price: number; changePct: number | null; prevClose?: number | null; asOf?: string }

export interface Mover { ticker: string; nameAr: string; price: number; changePct: number; volume: number; turnover: number; rsi: number; signal?: string }

export interface SectorPerf {
  sector: string; count: number; avgChangePct: number; best: string; bestChangePct: number;
  worst: string; worstChangePct: number; avgRsi: number; turnover: number;
}

export interface MarketOverview {
  indices: MarketIndex[];
  breadth: { advancers: number; decliners: number; flat: number; total: number };
  movers: { gainers: Mover[]; losers: Mover[]; active: Mover[] };
  sectors: SectorPerf[];
  equalWeightChangePct: number | null;
  totalTurnover: number;
  coverage: number;
}

export interface WatchItem { ticker: string; above?: number | null; below?: number | null; note?: string; addedAt: number }

export interface NewsItem {
  id: string;
  ticker: string;
  title: string;
  date: string;
  source: string;
  kind: 'خبر' | 'إفصاح';
  impact: number; // -15..+15
  points: { direction: string; keyFigure: string; valuation: string };
  url?: string;
  origin?: string;
}

export interface Scenario3 {
  name: 'السيناريو الأساسي' | 'السيناريو المتفائل' | 'السيناريو الحذر';
  probability: number;
  egxImpact: string;
}

export interface MacroEvent {
  id: string;
  category: string;
  title: string;
  timestamp: string;
  direction: 'positive' | 'negative' | 'mixed';
  summary: string;
  sectors: string[];
  tickers: string[];
  scenarios: Scenario3[]; // empty for live (RSS) events: no invented probabilities
  origin?: 'live' | 'manual';
  source?: string;
  url?: string;
}

export interface Benchmark {
  key: string;
  symbol: string;
  nameAr: string;
  price: number;
  changePct: number;
  asOf: string;
}

export interface Position {
  id: string;
  ticker: string;
  shares: number;
  entry: number;
  target: number;
  stop: number;
  thesis: string;
  date: string;
  entryFees: number;
}

export type Reflection = 'التزام بالخطة' | 'بيع مبكر' | 'صبر على الخسارة' | 'دخول عاطفي FOMO';

export interface ClosedTrade extends Position {
  exit: number;
  exitDate: string;
  exitFees: number;
  reflection: Reflection;
  netPnl: number;
}

export interface Portfolio {
  startCapital: number;
  cash: number;
  positions: Position[];
  closed: ClosedTrade[];
  riskFreeRate: number; // annual %
  feePct: number; // round trip %
}

export interface Scenario {
  rate: number; // % points
  fx: number; // %
  oil: number; // %
  liquidity: number; // -100..100
  applied: boolean;
}

export interface Alert {
  id: string;
  ts: number;
  level: 'good' | 'warn' | 'risk';
  text: string;
  ticker?: string;
}

export interface LlmSettings {
  provider: 'none' | 'openai' | 'gemini';
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface ScoreBreakdown {
  financial: number | null;
  technical: number;
  news: number;
  total: number;
  signal: Signal;
}

export interface TradeDraft {
  ticker: string;
  shares: number;
  entry: number;
  target: number;
  stop: number;
}
