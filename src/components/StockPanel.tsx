import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, BellPlus, BookmarkPlus, BookmarkCheck, FileText, Loader2, Newspaper, PlusCircle, ShieldAlert, Star, X } from 'lucide-react';
import { useApp } from '../store';
import { api, type ComparePayload } from '../services/apiService';
import { Badge, Card, Field, Modal, NumInput, ScoreBar, SignalBadge } from './ui';
import CandleChart from './Chart';
import FibCard from './FibCard';
import TradeCard from './TradeCard';
import PlanPanel, { usePlan } from './PlanPanel';
import { TechnicalGauge, TechnicalTables } from './Technicals';
import { MultiLine } from './Compare';
import { fmt, fmtInt, fmtPct, signClass } from '../utils/format';
import { isFomo } from '../engine/scoring';
import { pointsFor } from '../utils/news';
import { openReport } from '../utils/report';
import type { Stock, StockDetail } from '../types';

type Tab = 'overview' | 'tech' | 'news';

const pctFrom = (a: number, b: number) => (b ? (a / b - 1) * 100 : 0);

export default function StockPanel({ onTrade }: { onTrade: () => void }) {
  const app = useApp();
  const { drawerTicker, openStock, stocks, scores, newsByTicker, addNews, setTradeDraft, notify, backend, analyzeDisclosure, isWatched, toggleWatch, setWatchLevels, watchlist } = app;
  const [detail, setDetail] = useState<StockDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  const [cmp, setCmp] = useState<ComparePayload | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [alertForm, setAlertForm] = useState<{ above: string; below: string }>({ above: '', below: '' });
  const [raw, setRaw] = useState({ title: '', text: '', source: 'إفصاح البورصة' });
  const [analyzing, setAnalyzing] = useState(false);
  const [form, setForm] = useState({ title: '', impact: 5, kind: 'خبر' as 'خبر' | 'إفصاح', key: '' });

  const base: Stock | undefined = stocks.find((x) => x.ticker === drawerTicker) ?? (detail && detail.ticker === drawerTicker ? (detail as unknown as Stock) : undefined);
  const s: Stock | undefined = detail && base && detail.ticker === base.ticker ? { ...base, ...detail } : base;

  // Market comparison for the open stock: real closes for both, rebased to 100 over six months.
  const tickerKey = s?.ticker ?? null;
  useEffect(() => {
    if (!tickerKey) { setCmp(null); return; }
    let alive = true;
    setCmp(null);
    api.compare([tickerKey], 132)
      .then((d) => { if (alive) setCmp(d); })
      .catch(() => { if (alive) setCmp(null); });
    return () => { alive = false; };
  }, [tickerKey]);

  useEffect(() => {
    if (!drawerTicker) { setDetail(null); return; }
    let alive = true;
    setLoading(true);
    api.stock(drawerTicker)
      .then((d) => { if (alive) setDetail(d); })
      .catch(() => { if (alive) setDetail(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [drawerTicker]);

  const planApi = usePlan(s, detail?.bars);
  const items = s ? (detail?.news ?? newsByTicker.get(s.ticker) ?? []) : [];
  const sc = s ? scores.get(s.ticker) : undefined;
  const watched = s ? isWatched(s.ticker) : false;
  const watch = s ? watchlist.find((w) => w.ticker === s.ticker) : undefined;

  const reasons = useMemo(() => {
    if (!s || !sc) return [];
    const finParts = [s.pe != null ? `مضاعف ربحية ${fmt(s.pe, 1)}` : null, s.pb != null ? `مضاعف دفترية ${fmt(s.pb, 2)}` : null].filter(Boolean);
    const fin = sc.financial == null
      ? 'المالي: لا توجد بيانات مالية متاحة من المصدر المجاني لهذا السهم، فلم تدخل في الدرجة.'
      : `المالي (${fmt(sc.financial, 1)}/100): ${finParts.join('، ')}. المصدر المجاني يعطي ربحية السهم والقيمة الدفترية فقط، فوزن الجانب المالي في الدرجة مخفّض.`;
    const vr = s.avgVolume20 > 0 ? s.volume / s.avgVolume20 : 1;
    const tech = `الفني والسيولة (${fmt(sc.technical, 1)}/100): RSI ${fmt(s.rsi, 0)}، السعر ${s.price > s.ma20 ? 'فوق' : 'تحت'} متوسط 20 و${s.price > s.ma50 ? 'فوق' : 'تحت'} متوسط 50، التقييم الفني "${s.technical?.label ?? '—'}"، الحجم ${fmt(vr, 1)}x المتوسط.`;
    const sum = items.reduce((a, n) => a + n.impact, 0);
    const nws = `الأخبار والمحفزات (${fmt(sc.news, 1)}/100): صافي أثر الأخبار ${sum > 0 ? '+' : ''}${sum} نقطة${items[0] ? `، آخرها: ${items[0].title}` : ''}.`;
    return [fin, tech, nws];
  }, [s, sc, items]);

  if (!s) return null;
  const yearPos = s.high52 != null && s.low52 != null ? Math.max(0, Math.min(100, s.rangePos52 ?? 50)) : null;

  const openAlert = () => {
    setAlertForm({ above: watch?.above != null ? String(watch.above) : String(+(s.price * 1.05).toFixed(2)), below: watch?.below != null ? String(watch.below) : String(+(s.price * 0.95).toFixed(2)) });
    setAlertOpen(true);
  };

  const submit = () => {
    if (!form.title.trim()) { notify('اكتب عنوان الخبر أولا'); return; }
    addNews({ ticker: s.ticker, title: form.title.trim(), date: new Date().toISOString().slice(0, 10), source: 'إدخال يدوي', kind: form.kind, impact: Math.max(-15, Math.min(15, form.impact || 0)), points: pointsFor(form.impact || 0, form.key.trim() || 'غير محدد') });
    setForm({ title: '', impact: 5, kind: 'خبر', key: '' });
    notify(`تمت إضافة الخبر وتحديث درجة ${s.ticker}`);
  };

  const runAnalyze = async () => {
    if (!raw.title.trim() && !raw.text.trim()) { notify('الصق نص الإفصاح أو اكتب عنوانا أولا'); return; }
    setAnalyzing(true);
    const err = await analyzeDisclosure({ ticker: s.ticker, title: raw.title.trim(), rawText: raw.text.trim(), source: raw.source.trim() || 'إدخال يدوي' });
    setAnalyzing(false);
    if (err) { notify(err); return; }
    setRaw({ title: '', text: '', source: 'إفصاح البورصة' });
    notify(`تم تحليل الإفصاح وحفظه، وتحديث درجة ${s.ticker}`);
  };

  const stat = (label: string, value: ReactNode, sub?: ReactNode) => (
    <div className="rounded-lg border border-ink-600/50 bg-ink-900/50 px-2.5 py-2">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className="mt-0.5 text-sm font-bold text-slate-100"><span className="num">{value}</span></div>
      {sub && <div className="text-[10px] text-slate-500">{sub}</div>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto overflow-x-hidden bg-ink-950" role="dialog" aria-modal="true">
      <div className="mx-auto max-w-[1280px] p-3 sm:p-4">
        <div className="card mb-3 p-3 sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-extrabold num">{s.ticker}</h2>
                <span className="text-base font-semibold text-slate-300">{s.nameAr}</span>
                <Badge>{s.index.replace('EGX', 'EGX ')}</Badge>
                <Badge color="sky">{s.sector}</Badge>
                {s.dataSource === 'cached' && <Badge color="amber">محفوظ</Badge>}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-3">
                <span className="num text-3xl font-extrabold">{fmt(s.price)}</span>
                <span className={`num text-lg font-bold ${signClass(s.changePct)}`}>{fmtPct(s.changePct)}</span>
                <span className="text-xs text-slate-500">ج.م · آخر شمعة <span className="num">{s.lastBarDate ?? '—'}</span>{loading && <Loader2 size={11} className="ms-1 inline animate-spin" />}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button className={`btn ${watched ? '!border-amber-500/60 !bg-amber-500/15 text-amber-200' : ''}`} onClick={() => toggleWatch(s.ticker)}>
                {watched ? <BookmarkCheck size={14} /> : <BookmarkPlus size={14} />}{watched ? 'في قائمتي' : 'أضف لقائمتي'}
              </button>
              <button className="btn" onClick={openAlert}><BellPlus size={14} /> تنبيه سعري</button>
              <button className="btn" onClick={() => { if (!openReport(s, sc ? { total: sc.total, signal: sc.signal } : undefined)) notify('المتصفح منع نافذة التقرير. اسمح بالنوافذ المنبثقة'); }}><FileText size={14} /> تقرير PDF</button>
              <button className="btn btn-primary" onClick={() => { setTradeDraft({ ticker: s.ticker, shares: 0, entry: s.price, target: s.target, stop: s.stopLoss }); openStock(null); onTrade(); }}><Star size={14} /> صفقة جديدة</button>
              <button className="btn !p-1.5" onClick={() => openStock(null)} aria-label="إغلاق"><X size={18} /></button>
            </div>
          </div>
          <div className="mt-3 flex gap-1 overflow-x-auto">
            {([['overview', 'نظرة عامة', ShieldAlert], ['tech', 'التحليل الفني', Star], ['news', `الأخبار والإفصاحات (${items.length})`, Newspaper]] as const).map(([id, label, Icon]) => (
              <button key={id} onClick={() => setTab(id)} className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === id ? 'bg-emerald-600/20 text-emerald-300 ring-1 ring-emerald-500/40' : 'text-slate-300 hover:bg-ink-700'}`}>
                <Icon size={14} />{label}
              </button>
            ))}
          </div>
        </div>

        {isFomo(s) && (
          <div className="mb-3 flex gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-200">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <span>تنبيه ضد الشراء العاطفي: السهم في منطقة تشبع شرائي أو قفزة حادة. راجع نسبة المخاطرة للعائد قبل الدخول.</span>
          </div>
        )}

        {tab === 'overview' && (
          <div className="grid gap-3 lg:grid-cols-3 [&>*]:min-w-0">
            <div className="space-y-3 lg:col-span-2">
              <Card title="الشارت" className="overflow-hidden" right={<span className="text-[11px] text-slate-500">شموع يابانية + حجم التداول · بيانات يومية</span>}>
                <CandleChart bars={detail?.bars ?? []} height={400} plan={planApi.plan} />
                {!detail?.bars?.length && <p className="mt-2 text-xs text-slate-500">{backend.online ? 'جاري تحميل تاريخ الأسعار...' : 'تاريخ الشارت يحتاج اتصالا بالخادم.'}</p>}
              </Card>
              <PlanPanel s={s} api={planApi} />
              <TradeCard s={s} bars={detail?.bars} />
              <Card title="ليه؟ (ماذا / متى / الخروج)">
                <dl className="mb-2 space-y-1 text-sm">
                  <div><dt className="inline font-bold text-emerald-300">ماذا: </dt><dd className="inline">{sc ? `الإشارة "${sc.signal}" بدرجة ${fmt(sc.total, 1)}.` : '—'}</dd></div>
                  <div><dt className="inline font-bold text-emerald-300">متى: </dt><dd className="inline">الدخول الأفضل قرب الدعم <span className="num">{fmt(s.support)}</span> أو عند اختراق المقاومة <span className="num">{fmt(s.resistance)}</span> بحجم أعلى من المتوسط.</dd></div>
                  <div><dt className="inline font-bold text-rose-300">الخروج: </dt><dd className="inline">وقف <span className="num">{fmt(s.stopLoss)}</span> (<span className="num">{fmtPct(pctFrom(s.stopLoss, s.price), 1)}</span>) وهدف <span className="num">{fmt(s.target)}</span> (<span className="num">{fmtPct(pctFrom(s.target, s.price), 1)}</span>).</dd></div>
                </dl>
                <ol className="list-decimal space-y-1.5 ps-5 text-sm text-slate-200">{reasons.map((r) => <li key={r}>{r}</li>)}</ol>
                <p className="mt-2 text-[11px] text-slate-500">الهدف والوقف مستويات حسابية من الدعم والمقاومة و ATR، وليست توصية أو أهداف محللين.</p>
              </Card>
            </div>
            <div className="space-y-3">
              <Card title="التقييم">
                <div className="grid grid-cols-4 gap-2 text-center">
                  {[['الكلية', sc?.total], ['مالي', sc?.financial], ['فني', sc?.technical], ['أخبار', sc?.news]].map(([l, v]) => (
                    <div key={l as string}><div className="text-[11px] text-slate-400">{l}</div><div className="num text-lg font-extrabold">{v == null ? '—' : fmt(v as number, 1)}</div><ScoreBar value={(v as number) ?? 0} /></div>
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  {sc && <SignalBadge signal={sc.signal} />}
                  {s.technical && <span className="text-xs text-slate-400">فني: <b className="text-slate-200">{s.technical.label}</b></span>}
                </div>
              </Card>
              <Card title="بيانات السهم">
                <div className="grid grid-cols-2 gap-2">
                  {stat('إغلاق سابق', fmt(s.prevClose))}
                  {stat('الحجم', fmtInt(s.volume), `متوسط 20: ${fmtInt(s.avgVolume20)}`)}
                  {stat('أعلى/أدنى 52 أسبوع', `${fmt(s.high52 ?? 0)} / ${fmt(s.low52 ?? 0)}`)}
                  {stat('ربحية السهم', s.eps == null ? 'غير متاح' : fmt(s.eps), 'EPS معلنة')}
                  {stat('P/E', s.pe == null ? 'غير متاح' : fmt(s.pe, 1), 'محسوب على السعر الحالي')}
                  {stat('P/B', s.pb == null ? 'غير متاح' : fmt(s.pb, 2))}
                  {stat('القيمة السوقية', s.marketCap ? `${fmt(s.marketCap / 1e9, 1)} مليار` : 'غير متاح')}
                  {stat('ATR 14', s.atr14 == null ? '—' : fmt(s.atr14), 'تقلب يومي')}
                  {stat('التقلب السنوي', s.volatility20 == null ? '—' : `${fmt(s.volatility20, 0)}%`)}
                  {stat('ROE', s.roe == null ? 'غير متاح' : `${fmt(s.roe, 1)}%`, 'عائد على حقوق الملكية')}
                  {stat('الدين/حقوق الملكية', s.debtToEquity == null ? 'غير متاح' : fmt(s.debtToEquity, 2))}
                  {stat('هامش صافي الربح', s.profitMargin == null ? 'غير متاح' : `${fmt(s.profitMargin, 1)}%`)}
                  {stat('توزيعات / عائد', s.dividendYield == null ? 'غير متاح' : `${fmt(s.dividendYield, 2)}%`, s.payoutRatio != null ? `نسبة التوزيع ${fmt(s.payoutRatio, 0)}%` : undefined)}
                  {stat('بيتا', s.beta == null ? 'غير متاح' : fmt(s.beta, 2))}
                  {stat('هدف المحللين', s.priceTarget == null ? 'غير متاح' : fmt(s.priceTarget), s.priceTargetUpside != null ? `${fmtPct(s.priceTargetUpside, 1)} · ${s.analystConsensus ?? ''} (${s.analystCount ?? '?'})` : undefined)}
                </div>
                {s.verification && (
                  <div className="mt-3 rounded-lg border border-ink-600/50 bg-ink-900/50 p-2 text-[11px] leading-5 text-slate-400">
                    <div className="mb-1 flex items-center gap-1.5 font-bold text-slate-200">
                      <span className={s.verification.verified ? 'text-emerald-400' : 'text-amber-400'}>{s.verification.verified ? '✔ السعر متطابق بين المصادر' : '⚠ السعر من مصدر مرجعي واحد (Yahoo متأخر جلسة)'}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                      {s.verification.sources.map((x) => (
                        <span key={x.name}>{x.name === 'tradingview' ? 'TradingView' : x.name === 'yahoo' ? 'Yahoo' : 'StockAnalysis'}: <b className="num text-slate-200">{fmt(x.price)}</b> <span className="num text-slate-500">{x.date}</span></span>
                      ))}
                    </div>
                    {s.verification.yahooCheck && <div className="mt-1 text-slate-500">{s.verification.yahooCheck}</div>}
                    {s.verification.notes.length > 0 && <div className="mt-1 text-amber-300/80">{s.verification.notes.join(' · ')}</div>}
                  </div>
                )}
                {s.fundamentalsSource && s.fundamentalsSource !== 'none' && (
                  <p className="mt-2 text-[11px] leading-5 text-slate-500">
                    ربحية السهم والقيمة الدفترية من {s.fundamentalsSource}، والمضاعفات محسوبة على سعر اليوم.
                  </p>
                )}
                {yearPos != null && (
                  <div className="mt-3" dir="ltr">
                    <div className="mb-1 flex justify-between text-[11px] text-slate-400"><span>أدنى 52 أسبوع</span><span>أعلى 52 أسبوع</span></div>
                    <div className="relative h-2 rounded-full bg-ink-600">
                      <div className="absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-2 border-emerald-400 bg-ink-950" style={{ left: `calc(${yearPos}% - 7px)` }} />
                    </div>
                    <div className="mt-1 text-center text-[11px] text-slate-500">السهم عند <span className="num">{fmt(yearPos, 0)}%</span> من نطاق السنة</div>
                  </div>
                )}
              </Card>
              {detail?.financials?.years?.length ? (
                <Card title="قائمة الدخل السنوية">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="text-[11px] text-slate-400">
                        <tr><th className="p-1.5 text-start">البند</th>{detail.financials.years.map((y) => <th key={y} className="tabular-nums p-1.5 text-end">{y}</th>)}</tr>
                      </thead>
                      <tbody>
                        {([['الإيرادات', detail.financials.revenue], ['صافي الربح', detail.financials.netIncome], ['ربحية السهم', detail.financials.eps]] as const).map(([label, row]) =>
                          row && row.length ? (
                            <tr key={label} className="border-t border-ink-700/60">
                              <td className="p-1.5 text-slate-300">{label}</td>
                              {row.map((v, i) => (
                                <td key={i} className="tabular-nums p-1.5 text-end text-slate-100">{v == null ? '—' : label === 'ربحية السهم' ? fmt(v) : fmt(v, 0)}</td>
                              ))}
                            </tr>
                          ) : null,
                        )}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500">الإيرادات وصافي الربح بملايين العملة المعلنة للشركة، وربحية السهم بالجنيه. المصدر StockAnalysis، آخر تحديث {detail.financials.asOf ?? '—'}.</p>
                </Card>
              ) : null}
              {detail?.dividends?.history?.length ? (
                <Card title="تاريخ التوزيعات">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {stat('العائد', detail.dividends.yield == null ? '—' : `${fmt(detail.dividends.yield, 2)}%`)}
                    {stat('توزيع السنة', detail.dividends.annual == null ? '—' : `${fmt(detail.dividends.annual)} ج.م`)}
                    {stat('الدورية', detail.dividends.frequency ?? '—')}
                    {stat('نسبة التوزيع', detail.dividends.payoutRatio == null ? '—' : `${fmt(detail.dividends.payoutRatio, 1)}%`)}
                  </div>
                  <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-ink-600/50">
                    <table className="w-full text-xs">
                      <thead className="bg-ink-900/95 text-[11px] text-slate-400"><tr><th className="p-1.5 text-start">تاريخ الاستحقاق</th><th className="p-1.5 text-end">التوزيع (ج.م)</th><th className="p-1.5 text-end">الدفع</th></tr></thead>
                      <tbody>
                        {detail.dividends.history.map((d) => (
                          <tr key={d.exDate} className="border-t border-ink-700/60">
                            <td className="tabular-nums p-1.5 text-slate-300">{d.exDate}</td>
                            <td className="tabular-nums p-1.5 text-end text-slate-100">{fmt(d.amount, 3)}</td>
                            <td className="tabular-nums p-1.5 text-end text-slate-400">{d.payDate ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              ) : null}
              <Card title="أداء الفترات">
                <div className="grid grid-cols-5 gap-1 text-center text-xs">
                  {([['أسبوع', s.r1w], ['شهر', s.r1m], ['3 شهور', s.r3m], ['6 شهور', s.r6m], ['سنة', s.r1y]] as const).map(([l, v]) => (
                    <div key={l}><div className="text-[10px] text-slate-500">{l}</div><div className={`num font-bold ${v == null ? 'text-slate-500' : signClass(v)}`}>{v == null ? '—' : fmtPct(v, 1)}</div></div>
                  ))}
                </div>
              </Card>
              <Card title="مقارنة بالسوق (6 شهور)" className="lg:col-span-3">
                {cmp && cmp.series.length ? (
                  <>
                    <MultiLine series={cmp.series} market={cmp.market} height={180} />
                    <p className="mt-1 text-[11px] leading-5 text-slate-500">
                      {s.ticker} {cmp.series[0].changePct >= 0 ? '+' : ''}{fmt(cmp.series[0].changePct, 2)}% مقابل السوق {cmp.market?.changePct != null ? `${cmp.market.changePct >= 0 ? '+' : ''}${fmt(cmp.market.changePct, 2)}%` : '—'} في نفس الفترة. السوق هنا متوسط متساوي الأوزان محسوب من أسهم الماسح، وليس EGX 30 الرسمي.
                    </p>
                  </>
                ) : <p className="text-sm text-slate-400">تعذر جلب بيانات المقارنة من الخادم.</p>}
              </Card>
            </div>
          </div>
        )}

        {tab === 'tech' && (
          <div className="grid gap-3 lg:grid-cols-3 [&>*]:min-w-0">
            <Card title="الملخص الفني" className="lg:col-span-1">
              {s.technical ? <TechnicalGauge t={s.technical} /> : <p className="text-sm text-slate-400">لا توجد بيانات كافية.</p>}
              <p className="mt-2 text-[11px] leading-5 text-slate-500">قراءة آلية للمؤشرات والمتوسطات، مثل مقياس TradingView. ليست توصية.</p>
            </Card>
            <Card title="فيبوناتشي وتأثيره" className="lg:col-span-3">
              <FibCard bars={detail?.bars ?? []} />
            </Card>
            <Card title="تفاصيل المؤشرات" className="lg:col-span-2">
              {s.technical ? <TechnicalTables t={s.technical} /> : <p className="text-sm text-slate-400">لا توجد بيانات كافية.</p>}
            </Card>
            <Card title="السعر والمتوسطات" className="overflow-hidden lg:col-span-3">
              <CandleChart bars={detail?.bars ?? []} height={320} />
            </Card>
          </div>
        )}

        {tab === 'news' && (
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-3">
              {items.map((n) => (
                <Card key={n.id}>
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge color={n.impact > 0 ? 'emerald' : n.impact < 0 ? 'rose' : 'slate'}><span className="num">{n.impact > 0 ? '+' : ''}{n.impact}</span></Badge>
                    <Badge>{n.kind}</Badge>
                    <span className="text-xs text-slate-500">{n.source} · <span className="num">{n.date}</span></span>
                  </div>
                  <div className="font-semibold">{n.title}</div>
                  <ul className="mt-1 space-y-0.5 text-sm text-slate-300">
                    <li><b className="text-slate-400">الاتجاه: </b>{n.points.direction}</li>
                    <li><b className="text-slate-400">الرقم المحوري: </b>{n.points.keyFigure}</li>
                    <li><b className="text-slate-400">الأثر على التقييم: </b>{n.points.valuation}</li>
                  </ul>
                  {n.url && <a className="mt-1 inline-block text-xs text-sky-300 hover:underline" href={n.url} target="_blank" rel="noreferrer">المصدر</a>}
                </Card>
              ))}
              {!items.length && <p className="text-sm text-slate-400">لا توجد أخبار لهذا السهم بعد.</p>}
            </div>
            <div className="space-y-3">
              <Card title={<span className="flex items-center gap-1"><PlusCircle size={16} /> إفصاح من البورصة (تحليل تلقائي)</span>}>
                <div className="grid gap-3">
                  <Field label="العنوان (اختياري إذا لصقت النص)"><input className="input" value={raw.title} onChange={(e) => setRaw({ ...raw, title: e.target.value })} /></Field>
                  <Field label="نص الإفصاح كما هو"><textarea className="input min-h-[110px]" value={raw.text} onChange={(e) => setRaw({ ...raw, text: e.target.value })} placeholder="الصق هنا نص الإفصاح بالعربي..." /></Field>
                  <Field label="المصدر"><input className="input" value={raw.source} onChange={(e) => setRaw({ ...raw, source: e.target.value })} /></Field>
                  <button className="btn btn-primary" onClick={runAnalyze} disabled={!backend.online || analyzing} title={backend.online ? '' : 'يحتاج اتصالا بالخادم'}>{analyzing ? 'جاري التحليل...' : 'تحليل وحفظ تلقائياً'}</button>
                </div>
              </Card>
              <Card title={<span className="flex items-center gap-1"><PlusCircle size={16} /> إضافة خبر يدويا</span>}>
                <div className="grid gap-3">
                  <Field label="العنوان"><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثال: إعلان توزيع أرباح أعلى من المتوقع" /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="النوع"><select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as 'خبر' | 'إفصاح' })}><option>خبر</option><option>إفصاح</option></select></Field>
                    <Field label={`درجة الأثر: ${form.impact > 0 ? '+' : ''}${form.impact}`}>
                      <input type="range" min={-15} max={15} value={form.impact} onChange={(e) => setForm({ ...form, impact: Number(e.target.value) })} className="w-full" />
                      <NumInput value={form.impact} min={-15} max={15} step="1" onChange={(n) => setForm({ ...form, impact: Math.round(Math.max(-15, Math.min(15, Number.isFinite(n) ? n : 0))) })} />
                    </Field>
                  </div>
                  <Field label="الرقم المحوري (اختياري)"><input className="input" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} placeholder="مثال: صافي الربح +20%" /></Field>
                  <button className="btn btn-primary" onClick={submit}>إضافة وتحديث الدرجة</button>
                </div>
              </Card>
            </div>
          </div>
        )}
      </div>

      <Modal open={alertOpen} onClose={() => setAlertOpen(false)} title={`تنبيه سعري لـ ${s.ticker}`}>
        <p className="mb-3 text-sm text-slate-300">هيظهر لك تنبيه في جرس الإشعارات أول ما السعر يوصل لأي حد من الاتنين (يتحسب مع كل تحديث للسوق).</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="أبلغني لو طلع فوق"><input className="input num" type="number" step="0.01" value={alertForm.above} onChange={(e) => setAlertForm({ ...alertForm, above: e.target.value })} /></Field>
          <Field label="أبلغني لو نزل تحت"><input className="input num" type="number" step="0.01" value={alertForm.below} onChange={(e) => setAlertForm({ ...alertForm, below: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex gap-2">
          <button className="btn btn-primary" onClick={() => {
            const above = alertForm.above.trim() ? Number(alertForm.above) : null;
            const below = alertForm.below.trim() ? Number(alertForm.below) : null;
            if (above == null && below == null) { notify('حدد حد واحد على الأقل'); return; }
            if (!watched) toggleWatch(s.ticker);
            setWatchLevels(s.ticker, above != null && Number.isFinite(above) ? above : null, below != null && Number.isFinite(below) ? below : null);
            setAlertOpen(false);
            notify(`تم تفعيل التنبيه السعري لـ ${s.ticker}`);
          }}>تفعيل التنبيه</button>
          {watched && watch && (watch.above != null || watch.below != null) && (
            <button className="btn" onClick={() => { setWatchLevels(s.ticker, null, null); setAlertOpen(false); notify('تم إلغاء التنبيه السعري'); }}>إلغاء التنبيه</button>
          )}
        </div>
      </Modal>
    </div>
  );
}
