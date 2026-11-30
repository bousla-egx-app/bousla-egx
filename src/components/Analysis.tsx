import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useApp } from '../store';
import { Card, Stat } from './ui';
import { api, type CorrelationPayload } from '../services/apiService';
import { computeBreadth, corrPairs, sectorRotation, type Quadrant } from '../engine/breadth';
import { fmt, fmtPct, signClass } from '../utils/format';
import { exportRows } from '../utils/importer';

const QCOL: Record<Quadrant, string> = { 'قيادة': '#22c55e', 'تحسن': '#38bdf8', 'ضعف': '#f59e0b', 'تأخر': '#ef4444' };
const QHINT: Record<Quadrant, string> = { 'قيادة': 'أقوى من السوق ومعها زخم', 'تحسن': 'أضعف من السوق لكن الزخم يتحسن', 'ضعف': 'أقوى من السوق لكن الزخم يتراجع', 'تأخر': 'أضعف من السوق وبلا زخم' };

const corrColor = (c: number | null) => {
  if (c == null) return 'transparent';
  const a = Math.min(1, Math.abs(c));
  return c >= 0 ? `rgba(244,63,94,${(a * 0.75).toFixed(2)})` : `rgba(56,189,248,${(a * 0.75).toFixed(2)})`;
};

function RotationChart({ rows }: { rows: ReturnType<typeof sectorRotation>['rows'] }) {
  const pts = rows.filter((r) => r.rs != null && r.mom != null);
  if (pts.length < 2) return null;
  const W = 520, H = 300, P = 34;
  const mx = Math.max(5, ...pts.map((p) => Math.abs(p.rs as number))) * 1.15;
  const my = Math.max(3, ...pts.map((p) => Math.abs(p.mom as number))) * 1.15;
  const X = (v: number) => P + ((v + mx) / (2 * mx)) * (W - 2 * P);
  const Y = (v: number) => H - P - ((v + my) / (2 * my)) * (H - 2 * P);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="دوران القطاعات" style={{ maxHeight: 340, direction: "ltr" }}>
      <rect x={X(0)} y={P} width={W - P - X(0)} height={Y(0) - P} fill="#22c55e" opacity={0.07} />
      <rect x={P} y={P} width={X(0) - P} height={Y(0) - P} fill="#38bdf8" opacity={0.07} />
      <rect x={X(0)} y={Y(0)} width={W - P - X(0)} height={H - P - Y(0)} fill="#f59e0b" opacity={0.07} />
      <rect x={P} y={Y(0)} width={X(0) - P} height={H - P - Y(0)} fill="#ef4444" opacity={0.07} />
      <line x1={X(0)} x2={X(0)} y1={P} y2={H - P} stroke="#475569" /><line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} stroke="#475569" />
      <text x={W - P - 4} y={P + 12} textAnchor="end" fill="#4ade80" fontSize={11} fontWeight={700}>قيادة</text>
      <text x={P + 4} y={P + 12} fill="#38bdf8" fontSize={11} fontWeight={700}>تحسن</text>
      <text x={W - P - 4} y={H - P - 6} textAnchor="end" fill="#fbbf24" fontSize={11} fontWeight={700}>ضعف</text>
      <text x={P + 4} y={H - P - 6} fill="#f87171" fontSize={11} fontWeight={700}>تأخر</text>
      <text x={W / 2} y={H - 8} textAnchor="middle" fill="#7c8aa5" fontSize={10}>القوة النسبية (3 شهور مقابل السوق)</text>
      <text x={10} y={H / 2} fill="#7c8aa5" fontSize={10} transform={`rotate(-90 10 ${H / 2})`} textAnchor="middle">الزخم (شهر مقابل السوق)</text>
      {pts.map((p) => (
        <g key={p.sector}>
          <circle cx={X(p.rs as number)} cy={Y(p.mom as number)} r={5 + Math.min(6, p.n / 2)} fill={QCOL[p.quadrant as Quadrant]} opacity={0.85}><title>{p.sector}: RS {fmt(p.rs as number, 1)} / زخم {fmt(p.mom as number, 1)}</title></circle>
          <text x={X(p.rs as number) + 9} y={Y(p.mom as number) + 3} fill="#cbd5e1" fontSize={9.5}>{p.sector}</text>
        </g>
      ))}
    </svg>
  );
}

export default function Analysis() {
  const { stocks, openStock } = useApp();
  const [corr, setCorr] = useState<CorrelationPayload | null>(null);
  const [corrErr, setCorrErr] = useState(false);
  const [days, setDays] = useState(126);
  useEffect(() => {
    let live = true;
    setCorr(null); setCorrErr(false);
    api.correlation(days).then((c) => { if (live) setCorr(c); }).catch(() => { if (live) setCorrErr(true); });
    return () => { live = false; };
  }, [days, stocks.length]);

  const b = useMemo(() => computeBreadth(stocks), [stocks]);
  const rot = useMemo(() => sectorRotation(stocks), [stocks]);
  const pairs = useMemo(() => (corr ? corrPairs(corr.tickers, corr.matrix) : null), [corr]);
  const pct = (n: number, d = b.total) => (d ? Math.round((n / d) * 100) : 0);

  if (!stocks.length) return <Card><p className="py-10 text-center text-sm text-slate-400">لا توجد أسعار بعد. التحليل يظهر بعد وصول بيانات السوق.</p></Card>;

  return (
    <div className="space-y-3">
      <Card title="اتساع السوق" right={<span className="text-[11px] text-slate-400">من <span className="num">{b.total}</span> سهم عليه بيانات حقيقية</span>}>
        <p className="mb-3 text-sm font-semibold text-slate-200">{b.mood}</p>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat label="صاعد / هابط / ثابت" value={<span className="num"><span className="text-emerald-300">{b.up}</span> / <span className="text-rose-300">{b.down}</span> / {b.flat}</span>} />
          <Stat label="فوق متوسط 20" value={<span className="num">{pct(b.aboveMa20)}%</span>} sub={<span className="num">{b.aboveMa20} سهم</span>} />
          <Stat label="فوق متوسط 50" value={<span className="num">{pct(b.aboveMa50)}%</span>} sub={<span className="num">{b.aboveMa50} سهم</span>} />
          <Stat label="فوق متوسط 200" value={b.n200 ? <span className="num">{pct(b.aboveMa200, b.n200)}%</span> : '—'} sub={b.n200 ? <span className="num">من {b.n200} سهم</span> : 'لا يكفي تاريخ'} />
          <Stat label="قرب قمة 52 أسبوع" value={<span className="num text-emerald-300">{b.highs52}</span>} />
          <Stat label="قرب قاع 52 أسبوع" value={<span className="num text-rose-300">{b.lows52}</span>} />
          <Stat label="تشبع شرائي / بيعي (RSI)" value={<span className="num"><span className="text-rose-300">{b.overbought}</span> / <span className="text-emerald-300">{b.oversold}</span></span>} />
          <Stat label="قفزات حجم (ضعف المتوسط)" value={<span className="num text-amber-300">{b.volSpikes}</span>} />
        </div>
      </Card>

      <Card title="دوران القطاعات" right={
        <button className="btn !py-1 text-xs" onClick={() => exportRows(rot.rows.map((r) => ({ 'القطاع': r.sector, 'عدد الأسهم': r.n, 'أسبوع %': r.r1w ?? '', 'شهر %': r.r1m ?? '', '3 شهور %': r.r3m ?? '', 'قوة نسبية': r.rs ?? '', 'زخم': r.mom ?? '', 'الربع': r.quadrant ?? '' })), 'egx_sectors', 'csv')}><FileSpreadsheet size={13} /> CSV</button>
      }>
        <div className="grid gap-4 lg:grid-cols-2">
          <RotationChart rows={rot.rows} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead><tr className="text-xs text-slate-400"><th className="text-start">القطاع</th><th>أسهم</th><th>أسبوع</th><th>شهر</th><th>3 شهور</th><th>الحالة</th></tr></thead>
              <tbody>
                {rot.rows.map((r) => (
                  <tr key={r.sector} className="border-t border-ink-700/60">
                    <td className="py-1.5 font-semibold">{r.sector}</td>
                    <td className="text-center"><span className="num">{r.n}</span></td>
                    {([r.r1w, r.r1m, r.r3m] as (number | null)[]).map((v, i) => <td key={i} className={`text-center ${v == null ? 'text-slate-500' : signClass(v)}`}><span className="num">{v == null ? '—' : fmtPct(v, 1)}</span></td>)}
                    <td className="text-center">{r.quadrant ? <span className="rounded px-1.5 py-0.5 text-[11px] font-bold" style={{ background: `${QCOL[r.quadrant]}26`, color: QCOL[r.quadrant] }} title={QHINT[r.quadrant]}>{r.quadrant}</span> : '—'}</td>
                  </tr>
                ))}
                <tr className="border-t border-ink-600 text-xs text-slate-400">
                  <td className="py-1.5">متوسط السوق</td><td />
                  {[rot.market.r1w, rot.market.r1m, rot.market.r3m].map((v, i) => <td key={i} className="text-center"><span className="num">{v == null ? '—' : fmtPct(v, 1)}</span></td>)}<td />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">متوسط متساوي الأوزان لأسهم كل قطاع. القوة النسبية = عائد 3 شهور مطروحاً منه متوسط السوق. الزخم = عائد شهر مطروحاً منه متوسط السوق.</p>
      </Card>

      <Card title="الارتباط بين الأسهم" right={
        <div className="flex overflow-hidden rounded-lg border border-ink-600">
          {([[63, '3 شهور'], [126, '6 شهور'], [252, 'سنة']] as const).map(([d, l]) => (
            <button key={d} onClick={() => setDays(d)} className={`px-2.5 py-1 text-xs font-semibold ${days === d ? 'bg-emerald-600/30 text-emerald-200' : 'text-slate-300 hover:bg-ink-700'}`}>{l}</button>
          ))}
        </div>
      }>
        {corrErr && <p className="py-6 text-center text-sm text-slate-400">تعذر تحميل الارتباط. الخادم غير متصل.</p>}
        {!corr && !corrErr && <p className="py-6 text-center text-sm text-slate-400">جاري الحساب...</p>}
        {corr && corr.tickers.length < 3 && <p className="py-6 text-center text-sm text-slate-400">لا يوجد تاريخ أسعار كافٍ لحساب الارتباط بعد.</p>}
        {corr && pairs && corr.tickers.length >= 3 && (
          <>
            <div className="overflow-x-auto" dir="ltr">
              <table className="border-separate text-[10px]" style={{ borderSpacing: 1 }}>
                <thead><tr><th />{corr.tickers.map((t) => <th key={t} className="px-0.5 font-semibold text-slate-400" style={{ writingMode: 'vertical-rl' }}>{t}</th>)}</tr></thead>
                <tbody>
                  {corr.tickers.map((a, i) => (
                    <tr key={a}>
                      <th className="cursor-pointer pe-1 text-end font-semibold text-sky-300" onClick={() => openStock(a)}>{a}</th>
                      {corr.matrix[i].map((c, j) => <td key={j} className="h-6 w-6 min-w-[24px] text-center" style={{ background: corrColor(c) }} title={`${a} / ${corr.tickers[j]}: ${c == null ? 'لا يكفي' : c.toFixed(2)}`}><span className="num text-[9px] text-slate-100">{c == null || i === j ? '' : c.toFixed(1).replace('0.', '.').replace('-.', '-.')}</span></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div><p className="mb-1 text-xs font-bold text-rose-300">الأكثر تحركاً معاً (تنويع ضعيف)</p>{pairs.highest.map((p) => <p key={p.a + p.b} className="text-xs text-slate-300"><span className="num">{p.a} / {p.b}</span> <b className="num">{p.c.toFixed(2)}</b></p>)}</div>
              <div><p className="mb-1 text-xs font-bold text-sky-300">الأقل ارتباطاً (تنويع أفضل)</p>{pairs.lowest.map((p) => <p key={p.a + p.b} className="text-xs text-slate-300"><span className="num">{p.a} / {p.b}</span> <b className="num">{p.c.toFixed(2)}</b></p>)}</div>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">ارتباط بيرسون لعوائد يومية حقيقية{corr.from ? ` من ${corr.from} إلى ${corr.to}` : ''}. أحمر = يتحركان معاً، أزرق = عكس بعض. هذا وصف للماضي وليس توقعاً.</p>
          </>
        )}
      </Card>
    </div>
  );
}
