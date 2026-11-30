import { useMemo, useState } from 'react';
import type { Bar } from '../types';
import { computeFib, levelReaction, readFib } from '../engine/fibonacci';
import { fmt } from '../utils/format';

const WINS = [{ k: 63, l: '3 شهور' }, { k: 126, l: '6 شهور' }, { k: 252, l: 'سنة' }] as const;

export default function FibCard({ bars }: { bars: Bar[] }) {
  const [win, setWin] = useState<number>(126);
  const fib = useMemo(() => computeFib(bars, win), [bars, win]);
  const read = useMemo(() => (fib ? readFib(fib) : null), [fib]);
  const rx = useMemo(() => {
    if (!fib) return {} as Record<string, ReturnType<typeof levelReaction>>;
    const out: Record<string, ReturnType<typeof levelReaction>> = {};
    for (const l of fib.levels) out[`${l.kind}${l.ratio}`] = levelReaction(bars, l.price);
    return out;
  }, [fib, bars]);
  if (!fib || !read) return <p className="text-sm text-slate-400">لا يوجد نطاق سعري كافٍ لحساب فيبوناتشي.</p>;
  const sorted = [...fib.levels].sort((a, b) => b.price - a.price);
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-slate-400">نافذة الحساب</span>
        {WINS.map((w) => (
          <button key={w.k} onClick={() => setWin(w.k)} className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${win === w.k ? 'border-amber-400/60 bg-amber-500/20 text-amber-200' : 'border-ink-600 text-slate-400'}`}>{w.l}</button>
        ))}
      </div>
      <div className="grid gap-1 text-xs text-slate-300 sm:grid-cols-2">
        <div>القمة: <b className="num text-emerald-300">{fmt(fib.high.price)}</b> <span className="text-slate-500">({fib.high.date})</span></div>
        <div>القاع: <b className="num text-rose-300">{fmt(fib.low.price)}</b> <span className="text-slate-500">({fib.low.date})</span></div>
        <div className="sm:col-span-2">الموجة الأخيرة: <b>{fib.dir === 'up' ? 'صاعدة، والمستويات مناطق تصحيح' : 'هابطة، والمستويات مناطق ارتداد'}</b></div>
      </div>
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-xs">
        <div className="font-bold text-amber-200">{read.zone}</div>
        {read.notes.map((n) => <p key={n} className="mt-1 text-slate-300">{n}</p>)}
        <p className="mt-1 text-slate-400">
          {read.support && <>أقرب دعم: <b className="num">{read.support.label}</b> عند <b className="num">{fmt(read.support.price)}</b> (<span className="num">{fmt((read.support.price / fib.price - 1) * 100, 1)}%</span>). </>}
          {read.resistance && <>أقرب مقاومة: <b className="num">{read.resistance.label}</b> عند <b className="num">{fmt(read.resistance.price)}</b> (<span className="num">+{fmt((read.resistance.price / fib.price - 1) * 100, 1)}%</span>).</>}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-xs">
          <thead className="text-[11px] text-slate-400">
            <tr>
              <th className="w-[18%] p-1.5 text-start">المستوى</th>
              <th className="w-[24%] p-1.5 text-end">السعر</th>
              <th className="w-[20%] p-1.5 text-end">البعد</th>
              <th className="w-[38%] p-1.5 text-end">أثره تاريخيا في السهم</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((l) => {
              const r = rx[`${l.kind}${l.ratio}`];
              const golden = l.kind === 'ret' && (l.ratio === 0.382 || l.ratio === 0.5 || l.ratio === 0.618);
              const near = Math.abs(l.price / fib.price - 1) < 0.01;
              return (
                <tr key={l.kind + l.ratio} className={`border-t border-ink-700/60 ${near ? 'bg-amber-500/10' : ''}`}>
                  <td className={`p-1.5 font-semibold ${l.kind === 'ext' ? 'text-violet-300' : golden ? 'text-amber-300' : 'text-slate-200'}`}>{l.label}{l.kind === 'ext' ? ' (هدف)' : ''}</td>
                  <td className="p-1.5 text-end tabular-nums">{fmt(l.price)}</td>
                  <td className="p-1.5 text-end tabular-nums text-slate-400">{fmt((l.price / fib.price - 1) * 100, 1)}%</td>
                  <td className="p-1.5 text-end text-slate-300">
                    {r && r.touches > 0 ? <>لمسه {r.touches}× · صمد {r.held} · كُسر {r.broke}</> : <span className="text-slate-500">لم يُلمس في آخر سنة</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">«صمد» = بعد 5 جلسات من اللمس أغلق السعر بعيدا عن المستوى بأكثر من 1% في اتجاه الارتداد. «كُسر» = في الاتجاه المعاكس. العينة صغيرة وحسابات تاريخية فقط، وليست توصية.</p>
    </div>
  );
}
