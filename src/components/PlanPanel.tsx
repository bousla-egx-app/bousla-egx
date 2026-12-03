import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, RotateCcw, X as XIcon } from 'lucide-react';
import { Card } from './ui';
import { buildPlan, DEFAULT_FILTER_CFG, planText, type FilterCfg, type Overrides, type Plan, type PlanLevel } from '../engine/plan';
import { fmt } from '../utils/format';
import type { Bar, Stock } from '../types';

const OV_KEY = (t: string) => `bousla-plan-ov-${t}`;
const CFG_KEY = 'bousla-plan-cfg';

/** The plan only depends on confirmed daily bars: it recomputes when a new bar date arrives, never on a price tick.
 *  Manual edits belong to one bar date and are dropped when the next confirmed close arrives. */
export function usePlan(s: Stock | undefined, bars: Bar[] | undefined) {
  const ticker = s?.ticker ?? '';
  const lastDate = bars?.length ? bars[bars.length - 1].date : '';
  const [cfg, setCfg] = useState<FilterCfg>(() => {
    try { return { ...DEFAULT_FILTER_CFG, ...JSON.parse(localStorage.getItem(CFG_KEY) ?? '{}') }; } catch { return DEFAULT_FILTER_CFG; }
  });
  const [ov, setOv] = useState<Overrides>({});
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(OV_KEY(ticker)) ?? 'null');
      setOv(raw && raw.asOf === lastDate ? raw.ov : {});
    } catch { setOv({}); }
  }, [ticker, lastDate]);
  const save = (n: Overrides) => { setOv(n); try { if (Object.keys(n).length) localStorage.setItem(OV_KEY(ticker), JSON.stringify({ asOf: lastDate, ov: n })); else localStorage.removeItem(OV_KEY(ticker)); } catch { /* quota */ } };
  const setLevel = (k: PlanLevel['key'], v: number | null) => { const n = { ...ov }; if (v == null || !Number.isFinite(v)) delete n[k]; else n[k] = v; save(n); };
  const updateCfg = (c: FilterCfg) => { setCfg(c); try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch { /* quota */ } };
  const plan = useMemo(() => (s && bars ? buildPlan(s, bars, cfg, ov) : null), [s?.ticker, lastDate, cfg, ov]); // eslint-disable-line react-hooks/exhaustive-deps
  return { plan, ov, setLevel, reset: () => save({}), cfg, updateCfg };
}

type PlanApi = ReturnType<typeof usePlan>;

export default function PlanPanel({ s, api }: { s: Stock; api: PlanApi }) {
  const { plan, ov, setLevel, reset, cfg, updateCfg } = api;
  const [copied, setCopied] = useState(false);
  if (!plan) return <Card title="خطة الصفقة"><p className="text-sm text-slate-400">لا توجد بيانات كافية (يحتاج 40 شمعة يومية على الأقل) لحساب الخطة.</p></Card>;
  const copy = async (p: Plan) => {
    try { await navigator.clipboard.writeText(planText(s.ticker, s.nameAr, p)); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  };
  const pf = plan.passed;
  return (
    <Card title="خطة الصفقة والفلاتر" right={<span className="text-[11px] text-slate-500">تُحسب على آخر إغلاق مؤكد <span className="num">{plan.asOf}</span> ولا تتغير مع كل تحديث سعر</span>}>
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <div>
          <div className="mb-2 flex items-center justify-between text-sm font-bold text-slate-200"><span>الفلاتر</span>
            <span className={`num ${pf === plan.counted ? 'text-emerald-300' : pf >= plan.counted / 2 ? 'text-amber-300' : 'text-rose-300'}`}>{pf}/{plan.counted}</span></div>
          <ul className="space-y-1.5">
            {plan.filters.map((f) => (
              <li key={f.key} className="flex items-start gap-2 rounded-lg bg-ink-800/70 p-2">
                <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${f.pass == null ? 'bg-slate-600/40 text-slate-300' : f.pass ? 'bg-emerald-500/25 text-emerald-300' : 'bg-rose-500/25 text-rose-300'}`}>
                  {f.pass == null ? '–' : f.pass ? <Check size={13} /> : <XIcon size={13} />}</span>
                <div className="min-w-0 text-xs"><div className="font-semibold text-slate-100">{f.label} <span className="font-normal text-slate-400">· {f.pass == null ? 'لا توجد بيانات' : f.pass ? 'ناجح' : 'فاشل'}</span></div>
                  <div className="num text-slate-300">{f.value}</div><div className="text-slate-500">{f.rule}</div></div>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            <span>RSI من</span><input aria-label="RSI من" type="number" className="input num !w-14 !py-0.5 text-center" value={cfg.rsiLo} onChange={(e) => updateCfg({ ...cfg, rsiLo: Number(e.target.value) || 0 })} />
            <span>إلى</span><input aria-label="RSI إلى" type="number" className="input num !w-14 !py-0.5 text-center" value={cfg.rsiHi} onChange={(e) => updateCfg({ ...cfg, rsiHi: Number(e.target.value) || 100 })} />
            <button className="rounded-md border border-ink-600 px-2 py-0.5 hover:bg-ink-700" onClick={() => updateCfg({ ...cfg, maOrder: cfg.maOrder === 'bear' ? 'bull' : 'bear' })}>
              ترتيب المتوسطات: {cfg.maOrder === 'bear' ? '50>21>9' : '9>21>50'} (اضغط للعكس)</button>
          </div>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between text-sm font-bold text-slate-200"><span>المستويات (قابلة للتعديل)</span>
            {plan.rr != null && <span className={`num ${plan.rr >= 1.5 ? 'text-emerald-300' : 'text-amber-300'}`}>R:R {plan.rr.toFixed(1)} : 1</span>}</div>
          <table className="w-full text-xs"><thead><tr className="text-slate-500"><th className="text-start">المستوى</th><th>السعر</th><th>المسافة</th><th>R:R</th></tr></thead>
            <tbody>{plan.levels.map((l) => (
              <tr key={l.key} className="border-b border-ink-700/50">
                <td className="py-1 font-semibold text-slate-200">{l.label}{ov[l.key] != null && <span className="ms-1 text-amber-300" title="معدّل يدويا">●</span>}</td>
                <td><input aria-label={l.label} type="number" step="any" className="input num !w-24 !py-0.5 text-center" value={Number(l.price.toFixed(2))} onChange={(e) => setLevel(l.key, e.target.value === '' ? null : Number(e.target.value))} /></td>
                <td className={`num ${l.pct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{l.key === 'entry' ? '—' : `${l.pct >= 0 ? '+' : ''}${l.pct.toFixed(1)}%`}</td>
                <td className="num text-slate-300">{l.rr != null ? l.rr.toFixed(1) : '—'}</td>
              </tr>))}</tbody></table>
          <div className="mt-2 grid grid-cols-3 gap-1.5 text-[11px] text-slate-300">
            <div className="rounded bg-ink-800/70 p-1.5">فيبو 0.618<div className="num font-bold text-amber-300">{plan.fib618 != null ? fmt(plan.fib618) : '—'}</div></div>
            <div className="rounded bg-ink-800/70 p-1.5">أقرب دعم<div className="num font-bold text-emerald-300">{plan.support != null ? fmt(plan.support) : '—'}</div></div>
            <div className="rounded bg-ink-800/70 p-1.5">أقرب مقاومة<div className="num font-bold text-rose-300">{plan.resistance != null ? fmt(plan.resistance) : '—'}</div></div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={() => copy(plan)}><Copy size={14} /> {copied ? 'تم النسخ' : 'انسخ الصفقة'}</button>
            <button className="btn" onClick={reset} disabled={!Object.keys(ov).length}><RotateCcw size={14} /> رجوع للمحسوب</button>
          </div>
        </div>
      </div>
      {plan.notes.map((n) => <p key={n} className="mt-2 text-xs text-amber-300/90">{n}</p>)}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">مستويات تخطيط محسوبة آليا من بيانات الأسعار اليومية الفعلية (ATR وقمم وقيعان)، وتتحدث عند كل إغلاق مؤكد جديد وليس مع كل تغير في السعر. ليست توصية. التعديل اليدوي يخصك ويُمسح عند الإغلاق التالي. المتوسطات 9 و21 و50 بسيطة على الإغلاق، وسيولة الشمعة = حجم آخر شمعة مقارنة بمتوسط 20 يوم.</p>
    </Card>
  );
}
