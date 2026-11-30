import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { Alert, Benchmark, ClosedTrade, LlmSettings, MacroEvent, MarketOverview, NewsItem, Portfolio, Position, Reflection, Scenario, ScoreBreakdown, Stock, TradeDraft, WatchItem } from './types';
import { DEFAULT_SCENARIO, macroAdjust } from './engine/scenario';
import { isFomo, isVolumeSpike, scoreStock } from './engine/scoring';
import { applyQuote } from './engine/market';
import { buyCost, closeTrade } from './engine/risk';
import { uid } from './utils/format';
import { api, mergeStocks, type BackendHealth } from './services/apiService';

const KEY = 'bousla-egx-pro-v2'; // v1 held Phase 1 sample data; it is intentionally not read any more

export const emptyPortfolio = (): Portfolio => ({ startCapital: 0, cash: 0, positions: [], closed: [], riskFreeRate: 23.5, feePct: 0.45 });

interface State {
  stocks: Stock[];
  news: NewsItem[];
  macro: MacroEvent[];
  portfolio: Portfolio;
  scenario: Scenario;
  llm: LlmSettings;
  alerts: Alert[];
  benchmarks: Benchmark[];
  /** When the saved real market data was last refreshed from the backend (ISO). */
  asOf: string | null;
  /** Watchlist lives in the browser only, like the portfolio. */
  watchlist: WatchItem[];
  /** Live market breadth / movers / sectors from the backend. */
  overview: MarketOverview | null;
}

const defaults = (): State => ({
  stocks: [], news: [], macro: [], portfolio: emptyPortfolio(), scenario: DEFAULT_SCENARIO, asOf: null,
  llm: { provider: 'none', apiKey: '', baseUrl: 'https://api.openai.com/v1', model: '' }, alerts: [], benchmarks: [],
  watchlist: [], overview: null,
});

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<State>;
      const d = defaults();
      if (p.news && p.macro && p.portfolio && p.scenario) return { ...d, ...p, llm: { ...d.llm, ...(p.llm ?? {}) }, alerts: [], benchmarks: p.benchmarks ?? [] } as State;
    }
  } catch { /* ignore corrupt storage */ }
  return defaults();
}

type Action =
  | { t: 'set'; s: Partial<State> }
  | { t: 'tick'; stocks: Stock[] }
  | { t: 'alerts'; a: Alert[] }
  | { t: 'clearAlerts' }
  | { t: 'reset' };

function reducer(s: State, a: Action): State {
  switch (a.t) {
    case 'set': return { ...s, ...a.s };
    case 'tick': return { ...s, stocks: a.stocks };
    case 'alerts': return { ...s, alerts: [...a.a, ...s.alerts].slice(0, 50) };
    case 'clearAlerts': return { ...s, alerts: [] };
    case 'reset': return { ...defaults(), llm: s.llm };
  }
}

export interface BackendStatus {
  online: boolean;
  checking: boolean;
  syncing: boolean;
  /** A free instance that is asleep takes up to a minute to wake; this is shown while we wait instead of "offline". */
  waking: boolean;
  lastUpdate: string | null;
  health: BackendHealth | null;
}

export interface BuyInput { ticker: string; shares: number; price: number; thesis: string; target: number; stop: number }

interface Ctx extends State {
  scores: Map<string, ScoreBreakdown>;
  newsByTicker: Map<string, NewsItem[]>;
  importQuotes: (q: { ticker: string; price: number; changePercent?: number; volume?: number }[]) => { updated: number; unknown: string[] };
  addNews: (n: Omit<NewsItem, 'id'>) => void;
  addMacro: (m: Omit<MacroEvent, 'id'>) => void;
  setScenario: (s: Partial<Scenario>) => void;
  buy: (b: BuyInput) => string | null;
  close: (id: string, exit: number, reflection: Reflection) => string | null;
  setRiskFree: (n: number) => void;
  setFee: (n: number) => void;
  setLlm: (l: LlmSettings) => void;
  resetAll: () => void;
  clearAlerts: () => void;
  setStartCapital: (n: number) => string | null;
  drawerTicker: string | null;
  openStock: (t: string | null) => void;
  tradeDraft: TradeDraft | null;
  setTradeDraft: (d: TradeDraft | null) => void;
  toast: string | null;
  notify: (m: string) => void;
  backend: BackendStatus;
  watchlist: WatchItem[];
  isWatched: (ticker: string) => boolean;
  toggleWatch: (ticker: string) => void;
  setWatchLevels: (ticker: string, above: number | null, below: number | null) => void;
  removeWatch: (ticker: string) => void;
  syncNow: () => Promise<void>;
  refreshBackend: () => Promise<boolean>;
  analyzeDisclosure: (b: { ticker: string; title: string; rawText: string; source: string }) => Promise<string | null>;
}

const C = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(C);
  if (!c) throw new Error('AppProvider missing');
  return c;
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, load);
  const [drawerTicker, openStock] = useState<string | null>(null);
  const [tradeDraft, setTradeDraft] = useState<TradeDraft | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [backend, setBackend] = useState<BackendStatus>({ online: false, checking: true, syncing: false, waking: false, lastUpdate: null, health: null });
  const inflight = useRef(false);
  const everOnline = useRef(false);
  const ref = useRef(state);
  ref.current = state;
  const lastSignals = useRef<Map<string, string>>(new Map());
  const flagged = useRef<Set<string>>(new Set());

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ ...state, alerts: [] })); } catch { /* quota */ }
  }, [state]);

  const notify = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((cur) => (cur === m ? null : cur)), 3500);
  }, []);

  const newsByTicker = useMemo(() => {
    const m = new Map<string, NewsItem[]>();
    for (const n of state.news) m.set(n.ticker, [...(m.get(n.ticker) ?? []), n]);
    for (const [k, v] of m) m.set(k, v.sort((a, b) => b.date.localeCompare(a.date)));
    return m;
  }, [state.news]);

  const scores = useMemo(() => {
    const m = new Map<string, ScoreBreakdown>();
    for (const s of state.stocks) m.set(s.ticker, scoreStock(s, newsByTicker.get(s.ticker) ?? [], macroAdjust(s.sector, state.scenario)));
    return m;
  }, [state.stocks, newsByTicker, state.scenario]);

  // Alerts generator: runs when live ticks change scores.
  const generateAlerts = useCallback((stocks: Stock[]) => {
    const out: Alert[] = [];
    const now = Date.now();
    const st = ref.current;
    for (const s of stocks) {
      const sc = scoreStock(s, ref.current.news.filter((n) => n.ticker === s.ticker), macroAdjust(s.sector, ref.current.scenario));
      const sig = sc?.signal;
      const prev = lastSignals.current.get(s.ticker);
      if (sig && prev && sig !== prev) {
        if (sig === 'فرصة قوية') out.push({ id: uid(), ts: now, level: 'good', ticker: s.ticker, text: `${s.ticker} أصبح "فرصة قوية" (الدرجة ${sc?.total})` });
        if (sig === 'خروج / تجنب') out.push({ id: uid(), ts: now, level: 'risk', ticker: s.ticker, text: `${s.ticker} انتقل إلى "خروج / تجنب" (الدرجة ${sc?.total})` });
      }
      if (sig) lastSignals.current.set(s.ticker, sig);
      const spikeKey = `v-${s.ticker}`;
      if (isVolumeSpike(s) && !flagged.current.has(spikeKey)) {
        flagged.current.add(spikeKey);
        out.push({ id: uid(), ts: now, level: 'warn', ticker: s.ticker, text: `${s.ticker}: ارتفاع غير عادي في حجم التداول` });
      }
      const fk = `f-${s.ticker}`;
      if (isFomo(s) && !flagged.current.has(fk)) {
        flagged.current.add(fk);
        out.push({ id: uid(), ts: now, level: 'warn', ticker: s.ticker, text: `${s.ticker}: تنبيه ضد الشراء العاطفي (قفزة حادة أو تشبع شرائي)` });
      }
    }
    for (const w of st.watchlist) {
      const s = stocks.find((x) => x.ticker === w.ticker);
      if (!s) continue;
      if (w.above != null && s.price >= w.above && !flagged.current.has(`wa-${w.ticker}`)) {
        flagged.current.add(`wa-${w.ticker}`);
        out.push({ id: uid(), ts: now, level: 'good', ticker: s.ticker, text: `${s.ticker} وصل للحد الأعلى الذي حددته (${w.above})` });
      }
      if (w.below != null && s.price <= w.below && !flagged.current.has(`wb-${w.ticker}`)) {
        flagged.current.add(`wb-${w.ticker}`);
        out.push({ id: uid(), ts: now, level: 'warn', ticker: s.ticker, text: `${s.ticker} نزل للحد الأدنى الذي حددته (${w.below})` });
      }
    }
    for (const p of st.portfolio.positions) {
      const s = stocks.find((x) => x.ticker === p.ticker);
      if (!s) continue;
      if (s.price <= p.stop && !flagged.current.has(`s-${p.id}`)) {
        flagged.current.add(`s-${p.id}`);
        out.push({ id: uid(), ts: now, level: 'risk', ticker: s.ticker, text: `${s.ticker} وصل لوقف الخسارة (${p.stop}) في محفظتك` });
      }
      if (s.price >= p.target && !flagged.current.has(`t-${p.id}`)) {
        flagged.current.add(`t-${p.id}`);
        out.push({ id: uid(), ts: now, level: 'good', ticker: s.ticker, text: `${s.ticker} وصل للسعر المستهدف (${p.target}) في محفظتك` });
      }
    }
    if (out.length) dispatch({ t: 'alerts', a: out.slice(0, 6) });
  }, []);

  const importQuotes: Ctx['importQuotes'] = useCallback((quotes) => {
    const map = new Map(quotes.map((q) => [q.ticker.toUpperCase(), q]));
    let updated = 0;
    const stocks = ref.current.stocks.map((s) => {
      const q = map.get(s.ticker);
      if (!q) return s;
      updated++;
      return applyQuote(s, q.price, q.changePercent, q.volume);
    });
    const known = new Set(stocks.map((s) => s.ticker));
    dispatch({ t: 'tick', stocks });
    generateAlerts(stocks);
    return { updated, unknown: [...map.keys()].filter((k) => !known.has(k)) };
  }, [generateAlerts]);

  const addNews: Ctx['addNews'] = useCallback((n) => dispatch({ t: 'set', s: { news: [{ ...n, id: uid() }, ...ref.current.news] } }), []);
  const addMacro: Ctx['addMacro'] = useCallback((m) => dispatch({ t: 'set', s: { macro: [{ ...m, id: uid(), origin: 'manual' as const }, ...ref.current.macro] } }), []);
  const setScenario = useCallback((s: Partial<Scenario>) => dispatch({ t: 'set', s: { scenario: { ...ref.current.scenario, ...s } } }), []);

  const buy: Ctx['buy'] = useCallback((b) => {
    const pf = ref.current.portfolio;
    if (!b.thesis.trim()) return 'سبب دخول الصفقة مطلوب';
    if (!(b.target > 0)) return 'السعر المستهدف مطلوب';
    if (!(b.stop > 0)) return 'نقطة وقف الخسارة مطلوبة';
    if (!(b.shares > 0) || !Number.isInteger(b.shares)) return 'عدد الأسهم غير صالح';
    if (!(b.price > 0)) return 'سعر الدخول غير صالح';
    if (b.stop >= b.price) return 'وقف الخسارة يجب أن يكون أقل من سعر الدخول';
    if (b.target <= b.price) return 'السعر المستهدف يجب أن يكون أعلى من سعر الدخول';
    const { fee, total } = buyCost(b.shares, b.price, pf.feePct);
    if (total > pf.cash) return 'الرصيد النقدي غير كافٍ لهذه الصفقة';
    const pos: Position = { id: uid(), ticker: b.ticker, shares: b.shares, entry: b.price, target: b.target, stop: b.stop, thesis: b.thesis.trim(), date: new Date().toISOString().slice(0, 10), entryFees: fee };
    dispatch({ t: 'set', s: { portfolio: { ...pf, cash: pf.cash - total, positions: [pos, ...pf.positions] } } });
    return null;
  }, []);

  const close: Ctx['close'] = useCallback((id, exit, reflection) => {
    const pf = ref.current.portfolio;
    const pos = pf.positions.find((p) => p.id === id);
    if (!pos) return 'الصفقة غير موجودة';
    if (!(exit > 0)) return 'سعر الخروج غير صالح';
    const { exitFees, netPnl } = closeTrade(pos, exit, pf.feePct);
    const closed: ClosedTrade = { ...pos, exit, exitDate: new Date().toISOString().slice(0, 10), exitFees, reflection, netPnl };
    dispatch({ t: 'set', s: { portfolio: { ...pf, cash: pf.cash + pos.shares * exit - exitFees, positions: pf.positions.filter((p) => p.id !== id), closed: [closed, ...pf.closed] } } });
    return null;
  }, []);

  const isWatched = useCallback((ticker: string) => ref.current.watchlist.some((w) => w.ticker === ticker), []);
  const toggleWatch = useCallback((ticker: string) => {
    const list = ref.current.watchlist;
    const has = list.some((w) => w.ticker === ticker);
    dispatch({ t: 'set', s: { watchlist: has ? list.filter((w) => w.ticker !== ticker) : [...list, { ticker, addedAt: Date.now() }] } });
    notify(has ? `تم حذف ${ticker} من قائمتك` : `تمت إضافة ${ticker} إلى قائمتك`);
  }, [notify]);
  const setWatchLevels = useCallback((ticker: string, above: number | null, below: number | null) => {
    dispatch({ t: 'set', s: { watchlist: ref.current.watchlist.map((w) => (w.ticker === ticker ? { ...w, above, below } : w)) } });
    flagged.current.delete(`wa-${ticker}`); flagged.current.delete(`wb-${ticker}`);
  }, []);
  const removeWatch = useCallback((ticker: string) => {
    dispatch({ t: 'set', s: { watchlist: ref.current.watchlist.filter((w) => w.ticker !== ticker) } });
  }, []);

  const setRiskFree = useCallback((n: number) => dispatch({ t: 'set', s: { portfolio: { ...ref.current.portfolio, riskFreeRate: n } } }), []);
  const setFee = useCallback((n: number) => dispatch({ t: 'set', s: { portfolio: { ...ref.current.portfolio, feePct: n } } }), []);
  const setLlm = useCallback((l: LlmSettings) => dispatch({ t: 'set', s: { llm: l } }), []);
  const resetAll = useCallback(() => {
    lastSignals.current.clear(); flagged.current.clear();
    dispatch({ t: 'reset' });
  }, []);
  const clearAlerts = useCallback(() => dispatch({ t: 'clearAlerts' }), []);

  const setStartCapital: Ctx['setStartCapital'] = useCallback((n) => {
    if (!Number.isFinite(n) || n < 0) return 'رأس المال غير صالح';
    const pf = ref.current.portfolio;
    dispatch({ t: 'set', s: { portfolio: { ...pf, startCapital: n, cash: pf.cash + (n - pf.startCapital) } } });
    return null;
  }, []);

  /** Phase 2: pull stocks, news and macro from the FastAPI backend.
   *  A failure never means "the data is gone": the last saved real data stays, with its date.
   *  While the free host is still waking we say so and keep retrying, instead of claiming we are offline. */
  const refreshBackend = useCallback(async (): Promise<boolean> => {
    if (inflight.current) return everOnline.current;
    inflight.current = true;
    try {
      // The very first call may hit a sleeping instance; wait long enough for it to wake.
      const health = await api.health(everOnline.current ? 8000 : 75000);
      const [remote, macro, overview] = await Promise.all([api.stocks(), api.macro(), api.overview().catch(() => null)]);
      const cur = ref.current;
      const stocks = remote.length ? mergeStocks(cur.stocks, remote) : cur.stocks;
      const remoteNews = remote.flatMap((r) => r.news ?? []);
      const manualLocal = cur.news.filter((n) => n.source === 'إدخال يدوي');
      const seen = new Set(remoteNews.map((n) => n.id));
      const news = remote.length ? [...remoteNews, ...manualLocal.filter((n) => !seen.has(n.id))] : cur.news;
      const manualMacro = cur.macro.filter((m) => m.origin === 'manual');
      const macroEvents = macro.events.length ? [...macro.events, ...manualMacro] : cur.macro;
      dispatch({ t: 'set', s: { stocks, news, macro: macroEvents, benchmarks: macro.benchmarks.length ? macro.benchmarks : cur.benchmarks, overview: overview ?? cur.overview, asOf: remote.length ? (health.lastPriceSync ?? health.lastSyncAt ?? new Date().toISOString()) : cur.asOf } });
      const last = health.lastPriceSync ?? health.lastSyncAt;
      everOnline.current = true;
      setBackend((b) => ({ ...b, online: true, checking: false, waking: false, health, lastUpdate: last }));
      // Alerts read the fresh rows through ref.current, and a failure here must never look like a connection problem.
      try { if (remote.length) generateAlerts(stocks); } catch (e) { console.warn('alert generation failed', e); }
      return true;
    } catch {
      setBackend((b) => ({ ...b, online: false, checking: false, waking: true }));
      return false;
    } finally {
      inflight.current = false;
    }
  }, [generateAlerts]);

  // Poll while online; retry quickly (5s) while the host is still waking or the phone just came back to the app.
  useEffect(() => {
    let stopped = false;
    let timer = 0;
    const loop = async () => {
      const ok = await refreshBackend();
      if (stopped) return;
      timer = window.setTimeout(loop, ok ? 60000 : 5000);
    };
    void loop();
    const onWake = () => {
      if (document.visibilityState !== 'visible') return;
      window.clearTimeout(timer);
      void loop();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [refreshBackend]);

  const syncNow = useCallback(async () => {
    setBackend((b) => ({ ...b, syncing: true }));
    try {
      await api.syncNow();
      await refreshBackend();
      notify('تم تحديث السوق من المصدر');
    } catch (e) {
      const err = e as Error & { status?: number; body?: { retryAfterSeconds?: number } };
      if (err.status === 429) notify(`انتظر ${err.body?.retryAfterSeconds ?? 60} ثانية قبل التحديث مرة أخرى`);
      else if (err.status === 409) notify('هناك تحديث يعمل الآن، حاول بعد قليل');
      else notify('تعذر الاتصال بالخادم. التطبيق يعمل بالبيانات المحلية');
    } finally {
      setBackend((b) => ({ ...b, syncing: false }));
    }
  }, [notify, refreshBackend]);

  const analyzeDisclosure: Ctx['analyzeDisclosure'] = useCallback(async (b) => {
    try {
      const r = await api.analyze(b);
      const item: NewsItem = { id: r.id, ticker: r.ticker, title: r.title, date: r.date, source: r.source, kind: r.kind, impact: r.impact, points: r.points, origin: r.origin };
      dispatch({ t: 'set', s: { news: [item, ...ref.current.news.filter((n) => n.id !== item.id)] } });
      return null;
    } catch (e) {
      const err = e as Error & { status?: number };
      return err.status === 422 ? 'تأكد من كتابة العنوان أو نص الإفصاح' : 'تعذر الاتصال بالخادم';
    }
  }, []);

  const value: Ctx = {
    backend, syncNow, refreshBackend, analyzeDisclosure, isWatched, toggleWatch, setWatchLevels, removeWatch,
    ...state, scores, newsByTicker, importQuotes, addNews, addMacro, setScenario, buy, close, setRiskFree, setFee, setLlm,
    resetAll, clearAlerts, setStartCapital, drawerTicker, openStock, tradeDraft, setTradeDraft, toast, notify,
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}
