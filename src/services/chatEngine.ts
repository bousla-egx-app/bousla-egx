import type { LlmSettings, MacroEvent, NewsItem, Portfolio, ScoreBreakdown, Stock } from '../types';
import { concentration, portfolioStats, sizePosition } from '../engine/risk';
import { sectorImpact } from '../engine/scenario';
import { isFomo } from '../engine/scoring';
import { fmt, fmtEgp, fmtPct } from '../utils/format';
import { askLlm } from './llmService';
import { api } from './apiService';

export interface ChatContext {
  stocks: Stock[];
  scores: Map<string, ScoreBreakdown>;
  newsByTicker: Map<string, NewsItem[]>;
  macro: MacroEvent[];
  portfolio: Portfolio;
}

export interface ChatReply { text: string; tickers: string[]; mode: 'local' | 'llm' }

const norm = (s: string) =>
  s.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[؟?!.,،]/g, ' ');

function detectTickers(q: string, stocks: Stock[]): string[] {
  const n = norm(q);
  const found: { t: string; i: number }[] = [];
  for (const s of stocks) {
    const re = new RegExp(`(^|[^a-z])${s.ticker.toLowerCase()}($|[^a-z])`);
    const m = re.exec(n);
    let idx = m ? m.index : -1;
    if (idx < 0) {
      const firstWords = norm(s.nameAr).split(' ').slice(0, 2).join(' ');
      if (firstWords.length > 5 && n.includes(firstWords)) idx = n.indexOf(firstWords);
    }
    if (idx >= 0) found.push({ t: s.ticker, i: idx });
  }
  return found.sort((a, b) => a.i - b.i).map((f) => f.t);
}

const has = (n: string, ...words: string[]) => words.some((w) => n.includes(norm(w)));

function line(s: Stock, sc?: ScoreBreakdown) {
  return `${s.ticker} (${s.nameAr}): الدرجة ${sc?.total ?? '—'} - ${sc?.signal ?? ''} | السعر ${fmt(s.price)} (${fmtPct(s.changePct)})`;
}

export function localAnswer(question: string, ctx: ChatContext): ChatReply {
  const n = norm(question);
  const { stocks, scores, portfolio } = ctx;
  const byT = new Map(stocks.map((s) => [s.ticker, s]));
  const mentioned = detectTickers(question, stocks);
  const reply = (text: string, tickers: string[] = []): ChatReply => ({ text, tickers: [...new Set(tickers)], mode: 'local' });
  const sc = (t: string) => scores.get(t);

  // compare
  if (mentioned.length >= 2 && has(n, 'قارن', 'مقارنه', 'ولا', 'بين', 'vs', 'افضل')) {
    const [a, b] = mentioned.slice(0, 2).map((t) => byT.get(t)!);
    const sa = sc(a.ticker)!;
    const sb = sc(b.ticker)!;
    const win = sa.total === sb.total ? null : sa.total > sb.total ? a : b;
    return reply(
      [`مقارنة ${a.ticker} و ${b.ticker}:`,
        `${a.ticker}: إجمالي ${sa.total} (مالي ${sa.financial ?? 'غير متاح'} / فني ${sa.technical} / أخبار ${sa.news}) - ${sa.signal}`,
        `${b.ticker}: إجمالي ${sb.total} (مالي ${sb.financial ?? 'غير متاح'} / فني ${sb.technical} / أخبار ${sb.news}) - ${sb.signal}`,
        `مضاعف الربحية: ${a.pe ?? 'غير متاح'} مقابل ${b.pe ?? 'غير متاح'} | RSI: ${a.rsi} مقابل ${b.rsi}`,
        win ? `الأعلى درجة حاليا: ${win.ticker}. هذا ترتيب تحليلي وليس توصية.` : 'الدرجتان متساويتان تقريبا.'].join('\n'),
      [a.ticker, b.ticker]);
  }

  // position sizing
  if (has(n, 'حجم الصفقه', 'كام سهم', 'اشتري كام', 'position', 'حاسبه', 'ادخل بكام', 'حجم المركز') && mentioned.length >= 1) {
    const s = byT.get(mentioned[0])!;
    const capMatch = /(\d[\d,]*)\s*(الف|ألف|k)?/.exec(question.replace(/،/g, ','));
    let capital = portfolio.cash;
    if (capMatch) {
      const raw = Number(capMatch[1].replace(/,/g, ''));
      if (raw >= 1000 || capMatch[2]) capital = capMatch[2] ? raw * 1000 : raw;
    }
    const r = sizePosition({ capital, riskPct: 1.5, entry: s.price, stop: s.stopLoss, target: s.target, feesPct: portfolio.feePct });
    return reply(
      [`حجم صفقة ${s.ticker} برأس مال ${fmtEgp(capital)} ومخاطرة 1.5%:`,
        `الدخول ${fmt(s.price)} | وقف الخسارة ${fmt(s.stopLoss)} | الهدف ${fmt(s.target)}`,
        `أقصى عدد أسهم آمن: ${fmt(r.shares, 0)} (تكلفة ${fmtEgp(r.cost)} = ${fmt(r.costPctOfCapital, 1)}% من رأس المال)`,
        `صافي الربح عند الهدف: ${fmtEgp(r.netProfitAtTarget)} | صافي الخسارة عند الوقف: ${fmtEgp(r.netLossAtStop)} | R:R = ${fmt(r.rr, 2)}`,
        ...r.warnings.map((w) => `تنبيه: ${w}`)].join('\n'),
      [s.ticker]);
  }

  // portfolio risk audit
  if (has(n, 'محفظت', 'محفظه') && has(n, 'مخاطر', 'حلل', 'تركز', 'خطر', 'تحليل', 'مراجعه')) {
    const st = portfolioStats(portfolio, stocks);
    const conc = concentration(portfolio.positions, stocks);
    const lines = [
      `تحليل مخاطر محفظتك: القيمة الإجمالية ${fmtEgp(st.totalValue)} (نقد ${fmtEgp(portfolio.cash)} + أسهم ${fmtEgp(st.marketValue)})`,
      `الأرباح غير المحققة بعد الرسوم: ${fmtEgp(st.unrealized)} | المحققة: ${fmtEgp(st.realized)} | العائد الصافي ${fmtPct(st.netReturnPct)}`,
    ];
    if (conc.breaches.length) lines.push(...conc.breaches.map((b) => `تحذير تركز: ${b.kind} ${b.name} يمثل ${fmt(b.pct, 1)}% (الحد 30%)`));
    else lines.push('لا يوجد تركز فوق 30% في سهم أو قطاع.');
    const weak = portfolio.positions.filter((p) => {
      const x = sc(p.ticker);
      return x && (x.signal === 'حذر' || x.signal === 'خروج / تجنب');
    });
    if (weak.length) lines.push(`مراكز بدرجة ضعيفة: ${weak.map((p) => `${p.ticker} (${sc(p.ticker)?.total})`).join('، ')}`);
    const near = portfolio.positions.filter((p) => { const s = byT.get(p.ticker); return s && s.price <= p.stop * 1.03; });
    if (near.length) lines.push(`قريبة من وقف الخسارة: ${near.map((p) => p.ticker).join('، ')}`);
    return reply(lines.join('\n'), [...portfolio.positions.map((p) => p.ticker)]);
  }

  // macro beneficiaries
  const macroKinds: { words: string[]; label: string; sc: { rate: number; fx: number; oil: number; liquidity: number } }[] = [
    { words: ['نفط', 'بترول', 'برنت'], label: 'ارتفاع النفط 10%', sc: { rate: 0, fx: 0, oil: 10, liquidity: 0 } },
    { words: ['فايده', 'الفايده', 'فائده', 'rate'], label: 'خفض الفائدة 2 نقطة', sc: { rate: -2, fx: 0, oil: 0, liquidity: 0 } },
    { words: ['دولار', 'صرف', 'الجنيه'], label: 'ارتفاع الدولار 10%', sc: { rate: 0, fx: 10, oil: 0, liquidity: 0 } },
  ];
  if (has(n, 'مستفيد', 'يستفيد', 'تستفيد', 'ينفع', 'يتاثر', 'تاثير') || has(n, 'ذهب')) {
    if (has(n, 'ذهب')) {
      const ev = ctx.macro.find((m) => m.category.includes('الذهب'));
      const tks = ev?.tickers ?? [];
      return reply(`الذهب: ${ev?.summary ?? 'لا توجد بيانات عن الذهب.'}\nالأسهم المرتبطة بحسب بطاقة الأخبار العالمية: ${tks.join('، ') || '—'}.\nالأثر غير مباشر وغالبا عبر السيولة والملاذ الآمن.`, tks);
    }
    const mk = macroKinds.find((m) => has(n, ...m.words));
    if (mk) {
      const ranked = stocks.map((s) => ({ s, imp: sectorImpact(s.sector, mk.sc) })).sort((a, b) => b.imp - a.imp);
      const top = ranked.filter((r) => r.imp > 0).slice(0, 5);
      const bottom = ranked.slice(-3).reverse().filter((r) => r.imp < 0);
      return reply(
        [`الأسهم المستفيدة من سيناريو "${mk.label}" (حساسية القطاعات افتراضات تقديرية):`,
          ...top.map((r) => `${r.s.ticker} - ${r.s.sector}: ${fmtPct(r.imp, 1)} | درجة ${sc(r.s.ticker)?.total}`),
          bottom.length ? `الأكثر تضررا: ${bottom.map((r) => `${r.s.ticker} (${fmtPct(r.imp, 1)})`).join('، ')}` : ''].filter(Boolean).join('\n'),
        [...top.map((r) => r.s.ticker), ...bottom.map((r) => r.s.ticker)]);
    }
  }

  // news about ticker
  if (has(n, 'خبر', 'اخبار', 'افصاح', 'اعلان') && mentioned.length) {
    const t = mentioned[0];
    const items = ctx.newsByTicker.get(t) ?? [];
    if (!items.length) return reply(`لا توجد أخبار مسجلة لـ ${t}.`, [t]);
    return reply([`أخبار ${t}:`, ...items.map((x) => `${x.impact > 0 ? '+' : ''}${x.impact} | ${x.title} (${x.date})`), `صافي الأثر على الدرجة: ${items.reduce((a, x) => a + x.impact, 0) * 2.5} نقطة على مكون الأخبار.`].join('\n'), [t]);
  }

  // exit signals
  if (has(n, 'خروج', 'اخرج', 'ابيع', 'بيع', 'تجنب', 'اتجنب', 'اهرب', 'ضعيف')) {
    const worst = [...stocks].sort((a, b) => (sc(a.ticker)?.total ?? 0) - (sc(b.ticker)?.total ?? 0)).slice(0, 5);
    const mine = portfolio.positions.filter((p) => ['حذر', 'خروج / تجنب'].includes(sc(p.ticker)?.signal ?? '')).map((p) => p.ticker);
    return reply(
      [`أضعف 5 أسهم حاليا (إشارات خروج أو حذر):`, ...worst.map((s) => line(s, sc(s.ticker))),
        mine.length ? `من محفظتك: ${mine.join('، ')} بدرجة حذر أو خروج - راجع خطة الخروج.` : 'لا توجد مراكز في محفظتك بإشارة خروج حاليا.'].join('\n'),
      [...worst.map((s) => s.ticker), ...mine]);
  }

  // opportunities
  if (has(n, 'فرص', 'افضل', 'اقوي', 'ترشيح', 'اشتري', 'اعلي', 'top')) {
    let pool = stocks;
    let label = 'كل البورصة';
    if (n.includes('100')) { pool = stocks.filter((s) => s.index === 'EGX100'); label = 'EGX 100'; }
    else if (n.includes('70')) { pool = stocks.filter((s) => s.index === 'EGX70'); label = 'EGX 70'; }
    else if (n.includes('30')) { pool = stocks.filter((s) => s.index === 'EGX30'); label = 'EGX 30'; }
    const guard = pool.filter((s) => !isFomo(s));
    const base = guard.length >= 3 ? guard : pool;
    const top = [...base].sort((a, b) => (sc(b.ticker)?.total ?? 0) - (sc(a.ticker)?.total ?? 0)).slice(0, 3);
    return reply(
      [`أفضل 3 فرص (${label}) بحسب نموذج الدرجات، مع استبعاد أسهم الشراء العاطفي:`,
        ...top.map((s, i) => `${i + 1}. ${line(s, sc(s.ticker))}\n   الهدف ${fmt(s.target)} | الوقف ${fmt(s.stopLoss)}`), 'ترتيب تحليلي وليس نصيحة استثمارية.'].join('\n'),
      top.map((s) => s.ticker));
  }

  // single ticker summary
  if (mentioned.length) {
    const s = byT.get(mentioned[0])!;
    const x = sc(s.ticker)!;
    const nw = ctx.newsByTicker.get(s.ticker)?.[0];
    return reply(
      [line(s, x), `المالي ${x.financial ?? 'غير متاح'} | الفني ${x.technical} | الأخبار ${x.news}`, `RSI ${s.rsi} | الدعم ${fmt(s.support)} | المقاومة ${fmt(s.resistance)} | الهدف ${fmt(s.target)} | الوقف ${fmt(s.stopLoss)}`,
        nw ? `آخر خبر: ${nw.title} (${nw.impact > 0 ? '+' : ''}${nw.impact})` : '', isFomo(s) ? 'تنبيه: السهم في منطقة شراء عاطفي محتملة.' : ''].filter(Boolean).join('\n'),
      [s.ticker]);
  }

  return reply('أقدر أساعدك في: أفضل الفرص، المقارنة بين سهمين، إشارات الخروج، أخبار سهم، تحليل مخاطر المحفظة، الأسهم المستفيدة من النفط أو الفائدة أو الذهب أو الدولار، وحجم الصفقة. جرّب سؤالا من الأزرار السريعة أو اذكر رمز السهم.');
}

export function buildSnapshot(ctx: ChatContext) {
  return {
    stocks: ctx.stocks.map((s) => ({ t: s.ticker, n: s.nameAr, idx: s.index, sec: s.sector, p: s.price, chg: s.changePct, rsi: s.rsi, pe: s.pe, tgt: s.target, stop: s.stopLoss, score: ctx.scores.get(s.ticker)?.total, sig: ctx.scores.get(s.ticker)?.signal })),
    news: [...ctx.newsByTicker.entries()].map(([t, v]) => ({ t, items: v.map((x) => ({ title: x.title, impact: x.impact })) })),
    macro: ctx.macro.map((m) => ({ title: m.title, tickers: m.tickers, sectors: m.sectors })),
    portfolio: { cash: ctx.portfolio.cash, positions: ctx.portfolio.positions.map((p) => ({ t: p.ticker, shares: p.shares, entry: p.entry })), feePct: ctx.portfolio.feePct },
    rules: { maxConcentrationPct: 30, defaultRiskPct: 1.5, minRR: 1.5 },
  };
}

/** Dual-mode: uses the external LLM only when a key is configured; falls back to the local engine on failure. */
export async function answer(question: string, ctx: ChatContext, llm: LlmSettings, backend?: { online: boolean; llmEnabled: boolean }): Promise<ChatReply> {
  // 1) Server-side LLM proxy (key stays on the server). Any problem -> continue to the next option.
  if (backend?.online && backend.llmEnabled) {
    try {
      const r = await api.chat(question, buildSnapshot(ctx));
      if (r.mode === 'llm' && r.reply) return { text: r.reply, tickers: detectTickers(r.reply, ctx.stocks), mode: 'llm' };
    } catch { /* fall through */ }
  }
  if (llm.provider !== 'none' && llm.apiKey.trim()) {
    try {
      const text = await askLlm(llm, question, buildSnapshot(ctx));
      return { text, tickers: detectTickers(text, ctx.stocks), mode: 'llm' };
    } catch (e) {
      const local = localAnswer(question, ctx);
      return { ...local, text: `تعذر الاتصال بالنموذج الخارجي (${(e as Error).message}). تم استخدام المحرك المحلي:\n${local.text}` };
    }
  }
  return localAnswer(question, ctx);
}
