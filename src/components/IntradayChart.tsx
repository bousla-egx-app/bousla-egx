import { useEffect, useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import { api, type Intraday } from '../services/apiService';
import { Card } from './ui';
import { fmt, fmtPct, signClass } from '../utils/format';

const hhmm = (t: number) => { const d = new Date(t * 1000); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
const dayOf = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

/** EGX 30 index, 5-minute candles of the latest session (Yahoo, delayed). Index only: no free intraday source exists for single EGX stocks. */
export default function IntradayChart() {
  const [data, setData] = useState<Intraday | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    api.intraday().then((d) => { if (alive) setData(d); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);
  const view = useMemo(() => {
    if (!data?.bars.length) return null;
    const last = dayOf(data.bars[data.bars.length - 1].t);
    const bars = data.bars.filter((b) => dayOf(b.t) === last);
    const prevDay = [...data.bars].reverse().find((b) => dayOf(b.t) !== last);
    if (bars.length < 2) return null;
    const lo = Math.min(...bars.map((b) => b.low)), hi = Math.max(...bars.map((b) => b.high));
    const W = 1000, H = 220, pad = 8, span = hi - lo || 1;
    const cw = (W - pad * 2) / bars.length;
    const y = (v: number) => pad + (1 - (v - lo) / span) * (H - pad * 2);
    const first = bars[0].open, lastClose = bars[bars.length - 1].close;
    const ref = prevDay?.close ?? first;
    return { bars, W, H, pad, cw, y, lo, hi, last, lastClose, chg: (lastClose / ref - 1) * 100 };
  }, [data]);
  return (
    <Card title={<span className="flex items-center gap-1.5"><Activity size={16} /> مؤشر EGX 30 خلال الجلسة (شموع 5 دقائق)</span>}
      right={view && <span className="text-xs text-slate-400"><span className="num">{view.last}</span> · <span className="num">{hhmm(view.bars[0].t)}–{hhmm(view.bars[view.bars.length - 1].t)}</span> · مؤجل</span>}>
      {!view ? <p className="text-sm text-slate-500">{failed ? 'تعذر تحميل الشموع اللحظية الآن (المصدر لا يستجيب).' : 'جاري التحميل...'}</p> : (
        <>
          <div className="mb-2 flex items-baseline gap-3"><span className="num text-2xl font-bold">{fmt(view.lastClose)}</span><span className={`num text-sm font-bold ${signClass(view.chg)}`}>{fmtPct(view.chg)}</span></div>
          <svg viewBox={`0 0 ${view.W} ${view.H}`} className="h-[220px] w-full" preserveAspectRatio="none" role="img" aria-label="شموع مؤشر EGX30 خلال الجلسة">
            {view.bars.map((b, i) => {
              const x = view.pad + i * view.cw + view.cw / 2, up = b.close >= b.open, c = up ? '#34d399' : '#fb7185';
              return <g key={b.t}><line x1={x} x2={x} y1={view.y(b.high)} y2={view.y(b.low)} stroke={c} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
                <rect x={x - view.cw * 0.32} width={view.cw * 0.64} y={Math.min(view.y(b.open), view.y(b.close))} height={Math.max(1.5, Math.abs(view.y(b.open) - view.y(b.close)))} fill={c} /></g>;
            })}
          </svg>
          <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span className="num">{fmt(view.lo)}</span><span className="num">{fmt(view.hi)}</span></div>
        </>
      )}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">المصدر: Yahoo Finance، بيانات مؤجلة. الشموع اللحظية متاحة للمؤشر فقط: لا يوجد مصدر مجاني مشروع لشموع أسهم البورصة خلال اليوم، لذلك لا نعرضها ولا نخترعها. مؤشرات EGX70 و EGX100 والشريعة لا يتوفر لها مصدر مجاني كذلك.</p>
    </Card>
  );
}
