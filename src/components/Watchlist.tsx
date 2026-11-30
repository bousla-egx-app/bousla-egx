import { useState } from 'react';
import { BellRing, BellPlus, Search, Star, Trash2 } from 'lucide-react';
import { useApp } from '../store';
import { Badge, Card } from './ui';
import { Sparkline } from './Chart';
import { fmt, fmtPct, signClass } from '../utils/format';

export default function Watchlist() {
  const { watchlist, stocks, openStock, removeWatch, setWatchLevels, toggleWatch, notify } = useApp();
  const [q, setQ] = useState('');
  const rows = watchlist.map((w) => ({ w, s: stocks.find((x) => x.ticker === w.ticker) })).filter((r) => r.s);
  const candidates = stocks.filter((s) => !watchlist.some((w) => w.ticker === s.ticker) && (q.trim() === '' || s.ticker.toLowerCase().includes(q.toLowerCase()) || s.nameAr.includes(q))).slice(0, 8);

  return (
    <div className="space-y-3">
      <Card title={<span className="flex items-center gap-1.5"><Star size={16} className="text-amber-400" /> قائمتي</span>} right={<span className="text-xs text-slate-500"><span className="num">{watchlist.length}</span> سهم</span>}>
        <p className="mb-3 text-sm text-slate-300">تابع أسهمك في مكان واحد، وحدد سعرا تبلغك به. القائمة والتنبيهات محفوظة في متصفحك فقط.</p>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute end-3 top-2.5 text-slate-500" />
          <input className="input pe-8" placeholder="أضف سهما بالرمز أو الاسم" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {q.trim() !== '' && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {candidates.map((s) => (
              <button key={s.ticker} className="btn !px-2 !py-1 text-xs" onClick={() => { toggleWatch(s.ticker); setQ(''); }}>
                <span className="num">{s.ticker}</span> · {s.nameAr.slice(0, 18)}
              </button>
            ))}
            {!candidates.length && <span className="text-xs text-slate-500">لا نتائج</span>}
          </div>
        )}
      </Card>

      {!rows.length ? (
        <Card>
          <p className="py-6 text-center text-sm text-slate-400">قائمتك فاضية. اضغط النجمة ★ جنب أي سهم في الماسح، أو ابحث فوق.</p>
        </Card>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[860px]">
            <thead className="border-b border-ink-600/60">
              <tr><th>السهم</th><th>السعر</th><th>التغير</th><th>أسبوع</th><th>RSI</th><th>التقييم الفني</th><th>شارت</th><th>تنبيه أعلى</th><th>تنبيه أدنى</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map(({ w, s }) => s && (
                <tr key={w.ticker} className="border-b border-ink-700/60 hover:bg-ink-700/30">
                  <td className="cursor-pointer" onClick={() => openStock(s.ticker)}>
                    <div className="num font-bold text-sky-300">{s.ticker}</div>
                    <div className="max-w-[150px] truncate text-xs text-slate-400">{s.nameAr}</div>
                  </td>
                  <td className="font-semibold"><span className="num">{fmt(s.price)}</span></td>
                  <td className={`font-semibold ${signClass(s.changePct)}`}><span className="num">{fmtPct(s.changePct)}</span></td>
                  <td className={s.r1w == null ? 'text-slate-500' : signClass(s.r1w)}><span className="num">{s.r1w == null ? '—' : fmtPct(s.r1w, 1)}</span></td>
                  <td><span className="num">{fmt(s.rsi, 0)}</span></td>
                  <td className={`text-xs font-bold ${(s.technical?.score ?? 0) >= 15 ? 'text-emerald-400' : (s.technical?.score ?? 0) <= -15 ? 'text-rose-400' : 'text-slate-300'}`}>{s.technical?.label ?? '—'}</td>
                  <td><Sparkline values={s.history} up={s.changePct >= 0} width={70} height={22} /></td>
                  <td>
                    <input className="input num !w-24 !px-2 !py-1 text-xs" type="number" step="0.01" placeholder="—" value={w.above ?? ''}
                      onChange={(e) => setWatchLevels(w.ticker, e.target.value === '' ? null : Number(e.target.value), w.below ?? null)} />
                  </td>
                  <td>
                    <input className="input num !w-24 !px-2 !py-1 text-xs" type="number" step="0.01" placeholder="—" value={w.below ?? ''}
                      onChange={(e) => setWatchLevels(w.ticker, w.above ?? null, e.target.value === '' ? null : Number(e.target.value))} />
                  </td>
                  <td className="whitespace-nowrap">
                    {(w.above != null || w.below != null) && <Badge color="amber"><BellRing size={11} /> مفعل</Badge>}
                    <button className="ms-1 text-slate-500 hover:text-rose-400" aria-label="حذف" onClick={() => { removeWatch(w.ticker); notify(`تم حذف ${w.ticker}`); }}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-slate-500"><BellPlus size={11} className="inline" /> التنبيهات تتحقق مع كل تحديث للسوق وأنت فاتح التطبيق (جرس الإشعارات فوق). لا تعمل والتطبيق مقفول.</p>
    </div>
  );
}
