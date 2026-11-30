import type { TechnicalSummary } from '../types';
import { fmt } from '../utils/format';

const tone = (action: string) =>
  action === 'شراء' ? 'text-emerald-400' : action === 'بيع' ? 'text-rose-400' : 'text-slate-400';

function polar(cx: number, cy: number, r: number, score: number) {
  const angle = Math.PI * (1 - (score + 100) / 200);
  return { x: cx + r * Math.cos(angle), y: cy - r * Math.sin(angle) };
}

function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const a = polar(cx, cy, r, from);
  const b = polar(cx, cy, r, to);
  const large = Math.abs(to - from) > 100 ? 1 : 0;
  return `M${a.x.toFixed(2)},${a.y.toFixed(2)} A${r},${r} 0 ${large} 1 ${b.x.toFixed(2)},${b.y.toFixed(2)}`;
}

const ZONES: { from: number; to: number; color: string }[] = [
  { from: -100, to: -50, color: '#f43f5e' },
  { from: -50, to: -15, color: '#fb7185' },
  { from: -15, to: 15, color: '#64748b' },
  { from: 15, to: 50, color: '#34d399' },
  { from: 50, to: 100, color: '#10b981' },
];

export function TechnicalGauge({ t, compact }: { t: TechnicalSummary; compact?: boolean }) {
  const cx = 130, cy = 112, r = 96;
  const needle = polar(cx, cy, r - 26, t.score);
  const color = t.score >= 50 ? '#10b981' : t.score >= 15 ? '#34d399' : t.score > -15 ? '#94a3b8' : t.score > -50 ? '#fb7185' : '#f43f5e';
  return (
    <div className="flex flex-col items-center" dir="ltr">
      <svg width={260} height={compact ? 170 : 178} role="img" aria-label={`التقييم الفني: ${t.label}`}>
        {ZONES.map((z) => (
          <path key={z.from} d={arc(cx, cy, r, z.from, z.to)} fill="none" stroke={z.color} strokeWidth={13} strokeLinecap="butt" opacity={0.85} />
        ))}
        <line x1={cx} y1={cy} x2={needle.x} y2={needle.y} stroke={color} strokeWidth={3} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={6} fill="#0b1220" stroke={color} strokeWidth={2.5} />
        <text x={cx} y={cy + 32} textAnchor="middle" fill={color} fontSize={17} fontWeight={800}>{t.label}</text>
        <text x={cx} y={cy + 50} textAnchor="middle" fill="#7c8aa5" fontSize={11}>{t.score > 0 ? '+' : ''}{t.score}</text>
        <text x={26} y={cy + 16} fill="#7c8aa5" fontSize={10}>بيع</text>
        <text x={cx} y={12} fill="#7c8aa5" fontSize={10} textAnchor="middle">محايد</text>
        <text x={234} y={cy + 16} fill="#7c8aa5" fontSize={10} textAnchor="end">شراء</text>
      </svg>
      <div className="mt-1 flex gap-3 text-xs">
        <span className="text-emerald-400">شراء <b className="num">{t.buy}</b></span>
        <span className="text-slate-400">محايد <b className="num">{t.neutral}</b></span>
        <span className="text-rose-400">بيع <b className="num">{t.sell}</b></span>
      </div>
    </div>
  );
}

export function TechnicalTables({ t }: { t: TechnicalSummary }) {
  const table = (title: string, rows: TechnicalSummary['oscillators']) => (
    <div>
      <h4 className="mb-1 text-xs font-bold text-slate-400">{title}</h4>
      <table className="w-full text-xs">
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-ink-700/50 last:border-0">
              <td className="!px-2 !py-1.5 text-slate-300">{r.name}</td>
              <td className="!px-2 !py-1.5 text-end"><span className="num text-slate-200">{fmt(r.value, 2)}</span></td>
              <td className={`!px-2 !py-1.5 text-end font-bold ${tone(r.action)}`}>{r.action}</td>
            </tr>
          ))}
          {!rows.length && <tr><td className="!px-2 !py-2 text-slate-500">لا تتوفر بيانات كافية</td></tr>}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {table('المؤشرات (Oscillators)', t.oscillators)}
      {table('المتوسطات المتحركة', t.movingAverages)}
    </div>
  );
}
