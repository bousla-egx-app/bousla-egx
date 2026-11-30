import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenCheck, Compass, Globe2, LayoutDashboard, ScanSearch, Search, ShieldCheck, SlidersHorizontal, Star } from 'lucide-react';
import { useApp } from '../store';
import { fmt, fmtPct, signClass } from '../utils/format';

export interface PaletteTab { id: string; label: string }

const ICONS: Record<string, typeof Compass> = {
  overview: LayoutDashboard, scanner: ScanSearch, watchlist: Star, macro: Globe2,
  risk: ShieldCheck, portfolio: BookOpenCheck, scenario: SlidersHorizontal,
};

export default function CommandPalette({ open, onClose, tabs, onTab }: { open: boolean; onClose: () => void; tabs: PaletteTab[]; onTab: (id: string) => void }) {
  const { stocks, openStock } = useApp();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) { setQ(''); setSel(0); window.setTimeout(() => inputRef.current?.focus(), 30); }
  }, [open]);

  const stockHits = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return stocks.slice(0, 6);
    return stocks.filter((s) => s.ticker.toLowerCase().includes(query) || s.nameAr.includes(q.trim())).slice(0, 8);
  }, [q, stocks]);

  const tabHits = useMemo(() => {
    const query = q.trim();
    if (!query) return tabs;
    return tabs.filter((t) => t.label.includes(query));
  }, [q, tabs]);

  const total = stockHits.length + tabHits.length;

  if (!open) return null;

  const choose = (i: number) => {
    if (i < stockHits.length) { openStock(stockHits[i].ticker); onClose(); return; }
    const t = tabHits[i - stockHits.length];
    if (t) { onTab(t.id); onClose(); }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 p-4 pt-[10vh]" onMouseDown={onClose} role="dialog" aria-modal="true" aria-label="بحث سريع">
      <div className="card mx-auto max-w-xl overflow-hidden" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-ink-600/60 px-3">
          <Search size={16} className="text-slate-500" />
          <input ref={inputRef} className="w-full bg-transparent py-3 text-sm text-slate-100 outline-none placeholder:text-slate-500"
            placeholder="ابحث عن سهم أو صفحة... (Ctrl+K)" value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(total - 1, s + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
            }} />
          <kbd className="rounded border border-ink-600 px-1.5 py-0.5 text-[10px] text-slate-400">ESC</kbd>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-1.5">
          {stockHits.map((s, i) => (
            <button key={s.ticker} onMouseEnter={() => setSel(i)} onClick={() => choose(i)}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start ${sel === i ? 'bg-ink-700' : ''}`}>
              <span className="num w-14 font-bold text-sky-300">{s.ticker}</span>
              <span className="flex-1 truncate text-sm text-slate-300">{s.nameAr}</span>
              <span className="num text-xs text-slate-400">{fmt(s.price)}</span>
              <span className={`num w-14 text-end text-xs font-bold ${signClass(s.changePct)}`}>{fmtPct(s.changePct)}</span>
            </button>
          ))}
          {tabHits.length > 0 && <div className="mt-1 border-t border-ink-700/60 pt-1 text-[10px] text-slate-500">الصفحات</div>}
          {tabHits.map((t, i) => {
            const Icon = ICONS[t.id] ?? Compass;
            const idx = stockHits.length + i;
            return (
              <button key={t.id} onMouseEnter={() => setSel(idx)} onClick={() => choose(idx)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-sm ${sel === idx ? 'bg-ink-700' : ''}`}>
                <Icon size={14} className="text-emerald-400" />{t.label}
              </button>
            );
          })}
          {!total && <p className="p-4 text-center text-sm text-slate-500">لا نتائج</p>}
        </div>
      </div>
    </div>
  );
}
