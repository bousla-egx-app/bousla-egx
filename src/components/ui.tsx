import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Signal } from '../types';
import { signalColor } from '../engine/scoring';

export function Card({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card min-w-0 p-4 ${className}`}>
      {(title || right) && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-100">{title}</h3>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

const tone: Record<string, string> = {
  emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  orange: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  rose: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  slate: 'bg-slate-500/15 text-slate-300 border-slate-500/40',
  sky: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
};

export function Badge({ children, color = 'slate' }: { children: ReactNode; color?: string }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${tone[color] ?? tone.slate}`}>{children}</span>;
}

export const SignalBadge = ({ signal }: { signal: Signal }) => <Badge color={signalColor(signal)}>{signal}</Badge>;

export function ScoreBar({ value, color }: { value: number; color?: string }) {
  const c = color ?? (value >= 75 ? 'bg-emerald-500' : value >= 55 ? 'bg-amber-500' : value >= 40 ? 'bg-orange-500' : 'bg-rose-500');
  return (
    <div className="h-1.5 w-full rounded-full bg-ink-600">
      <div className={`h-1.5 rounded-full ${c}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3" onMouseDown={onClose} role="dialog" aria-modal="true">
      <div className={`card max-h-[90vh] w-full overflow-y-auto p-5 ${wide ? 'max-w-3xl' : 'max-w-lg'}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="btn !p-1.5" onClick={onClose} aria-label="إغلاق"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function NumInput({ value, onChange, step = 'any', min, max, className = '' }: { value: number; onChange: (n: number) => void; step?: string; min?: number; max?: number; className?: string }) {
  return (
    <input
      className={`input num ${className}`} type="number" step={step} min={min} max={max} value={Number.isFinite(value) ? value : ''}
      onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
    />
  );
}

export function Stat({ label, value, sub, color = '' }: { label: string; value: ReactNode; sub?: ReactNode; color?: string }) {
  return (
    <div className="rounded-lg border border-ink-600/60 bg-ink-900/60 p-3">
      <div className="text-xs text-slate-400">{label}</div>
      <div className={`mt-1 text-lg font-extrabold ${color}`}><span className="num">{value}</span></div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function TickerChip({ ticker, onClick }: { ticker: string; onClick: (t: string) => void }) {
  return (
    <button onClick={() => onClick(ticker)} className="rounded-md border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 text-xs font-bold text-sky-300 hover:bg-sky-500/25 num">
      {ticker}
    </button>
  );
}

export function Disclaimer() {
  return (
    <p className="text-[11px] leading-5 text-slate-500">
      تنبيه: بوصلة السوق Pro أداة تحليلية لدعم القرار، وتعرض درجات ومؤشرات حسابية وليست نصيحة مالية أو توصية مرخصة بالشراء أو البيع. الأسعار حقيقية لكنها متأخرة نحو 15 دقيقة (مصدر مجاني) وقد تتأخر أو تغيب.
    </p>
  );
}
