import { useMemo } from 'react';
import { Card, ScoreBar } from './ui';
import { buildTradeCard } from '../engine/tradeCard';
import { opportunityScore } from '../engine/opportunity';
import { fmt } from '../utils/format';
import type { Bar, Stock } from '../types';

const lvl = (label: string, value: string, cls = '') => (
  <div className="rounded-lg bg-ink-800/70 p-2.5"><div className="text-[11px] text-slate-400">{label}</div><div className={`num mt-0.5 text-sm font-bold ${cls}`}>{value}</div></div>
);

export default function TradeCard({ s, bars }: { s: Stock; bars?: Bar[] }) {
  const tc = useMemo(() => buildTradeCard(s, bars), [s, bars]);
  const opp = useMemo(() => opportunityScore(s, bars), [s, bars]);
  const z = (a: { low: number; high: number } | null) => (a ? `${fmt(a.low)} – ${fmt(a.high)}` : 'غير واضحة');
  return (
    <div className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
      <Card title="بطاقة الصفقة (مستويات تخطيط)" right={tc && <span className={`num text-sm font-bold ${tc.rr >= 1.5 ? 'text-emerald-300' : 'text-amber-300'}`}>R:R {tc.rr.toFixed(1)} : 1</span>}>
        {!tc ? <p className="text-sm text-slate-400">لا توجد بيانات كافية (يحتاج ATR وتاريخ أسعار) لحساب المستويات.</p> : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {lvl(tc.mode === 'near-support' ? 'منطقة الدخول' : 'منطقة الدخول (بعد تراجع)', `${fmt(tc.entry.low)} – ${fmt(tc.entry.high)}`, 'text-sky-300')}
              {lvl('وقف الخسارة', `${fmt(tc.stop)} (−${tc.riskPct.toFixed(1)}%)`, 'text-rose-300')}
              {lvl('الهدف 1', fmt(tc.targets[0]), 'text-emerald-300')}
              {lvl('الهدف 2', fmt(tc.targets[1]), 'text-emerald-300')}
              {lvl('منطقة طلب (دعم)', z(tc.demand), 'text-emerald-200')}
              {lvl('منطقة عرض (مقاومة)', z(tc.supply), 'text-rose-200')}
            </div>
            {tc.notes.map((n) => <p key={n} className="mt-2 text-xs text-amber-300/90">{n}</p>)}
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">المستويات محسوبة آليا من قمم وقيعان الأسعار الفعلية و ATR. هي أدوات تخطيط وليست توصية ولا توقعا بالسعر.</p>
          </>
        )}
      </Card>
      <Card title="درجة الفرصة (شفافة)" right={<span className={`num text-lg font-bold ${opp.total >= 70 ? 'text-emerald-300' : opp.total >= 55 ? 'text-sky-300' : opp.total >= 40 ? 'text-amber-300' : 'text-rose-300'}`}>{opp.label === 'غير متاح' ? '—' : `${opp.total}/100`} <span className="text-xs font-normal text-slate-400">{opp.label}</span></span>}>
        <div className="space-y-2">
          {opp.components.map((c) => (
            <div key={c.key}>
              <div className="flex items-center justify-between text-xs"><span className="font-semibold text-slate-200">{c.label} <span className="text-slate-500">({c.weight}%)</span></span><span className="num text-slate-300">{c.score == null ? 'لا توجد بيانات' : c.score}</span></div>
              {c.score != null && <ScoreBar value={c.score} />}
              <div className="text-[11px] text-slate-500">{c.reason}</div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">الأوزان ثابتة ومعلنة. المكوّن بلا بيانات حقيقية يُستبعد وتُعاد موازنة الباقي (تغطية البيانات {opp.coverage}%). ليست نصيحة مالية.</p>
      </Card>
    </div>
  );
}
