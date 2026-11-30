import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, RefreshCw, Search, WifiOff } from 'lucide-react';
import { api, type MarketAll, type MarketRowDto } from '../services/apiService';
import { useApp } from '../store';
import { Badge, Card, Disclaimer } from './ui';
import { fmt, fmtInt, fmtPct, signClass } from '../utils/format';

type SortKey = 'marketCap' | 'change' | 'price' | 'ticker';

/** Every stock listed on the EGX (about 230). Tracked names open the full analysis; the rest load on demand. */
export default function AllMarket() {
  const { backend, openStock } = useApp();
  const [data, setData] = useState<MarketAll | null>(null);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortKey>('marketCap');
  const [err, setErr] = useState('');

  const load = () => {
    if (!backend.online) return;
    setLoading(true);
    setErr('');
    api
      .marketAll('', sort)
      .then(setData)
      .catch((e: Error) => setErr(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend.online, sort]);

  const rows = useMemo(() => {
    const list = data?.rows ?? [];
    const needle = q.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((r) => r.ticker.toLowerCase().includes(needle) || r.name.toLowerCase().includes(needle) || (r.nameAr ?? '').includes(q.trim()));
  }, [data, q]);

  const deep = rows.filter((r) => r.deep).length;

  if (!backend.online) {
    return (
      <Card title="كل السوق">
        <div className="flex items-center gap-2 text-sm text-slate-400"><WifiOff size={15} /> قائمة السوق تحتاج اتصالا بالخادم.</div>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card title="كل السوق" right={<button className="btn btn-icon" onClick={load} aria-label="تحديث"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={14} className="absolute top-1/2 start-2 -translate-y-1/2 text-slate-500" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالكود أو الاسم" className="input w-full ps-7" aria-label="بحث في السوق" />
          </div>
          {([['marketCap', 'القيمة السوقية'], ['change', 'التغير'], ['price', 'السعر'], ['ticker', 'الكود']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setSort(k)} className={`btn !px-2 !py-1 text-xs ${sort === k ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300' : ''}`}>{l}</button>
          ))}
        </div>
        <p className="mb-2 text-[11px] leading-5 text-slate-500">
          {data ? `${data.count} سهم مدرج. ${deep} منهم عليهم تحليل كامل (شارت ومؤشرات وأساسيات)؛ الباقي يفتح بياناته عند الطلب.` : 'جاري تحميل قائمة السوق…'}
          {data && ' الأسعار من StockAnalysis آخر جلسة، والمتحقق منه موسوم.'}
        </p>
        {err && <p className="mb-2 text-xs text-rose-300">تعذر تحميل القائمة: {err}</p>}
        {loading && !data && <div className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={14} className="animate-spin" /> تحميل…</div>}
        <div className="max-h-[62vh] overflow-y-auto rounded-lg border border-ink-600/50">
          <table className="w-full table-fixed text-sm">
            <thead className="sticky top-0 bg-ink-900/95 text-[11px] text-slate-400">
              <tr>
                <th className="w-[34%] p-2 text-start sm:w-[30%]">السهم</th>
                <th className="w-[20%] p-2 text-end sm:w-[13%]">السعر</th>
                <th className="w-[20%] p-2 text-end sm:w-[13%]">التغير</th>
                <th className="hidden p-2 text-end sm:table-cell">القيمة السوقية</th>
                <th className="hidden p-2 text-end md:table-cell">الإيرادات</th>
                <th className="w-[26%] p-2 text-end sm:w-[14%]">الحالة</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r: MarketRowDto) => (
                <tr key={r.ticker} onClick={() => openStock(r.ticker)} className="cursor-pointer border-t border-ink-700/60 hover:bg-ink-800/60">
                  <td className="p-2">
                    <div className="flex items-center gap-1.5">
                      <b className="num text-slate-100">{r.ticker}</b>
                      {r.index && <Badge color="sky">{r.index.replace('EGX', 'EGX ')}</Badge>}
                    </div>
                    <div className="max-w-[220px] truncate text-[11px] text-slate-400" title={r.name}>{r.nameAr ?? r.name}</div>
                  </td>
                  <td className="p-2 text-end text-slate-200"><span className="num">{fmt(r.price)}</span></td>
                  <td className={`p-2 text-end font-semibold ${signClass(r.changePct)}`}>
                    <span className="inline-flex items-center gap-0.5">{r.changePct > 0 ? <ArrowUp size={11} /> : r.changePct < 0 ? <ArrowDown size={11} /> : null}{fmtPct(r.changePct)}</span>
                  </td>
                  <td className="hidden p-2 text-end text-slate-300 sm:table-cell"><span className="num">{r.marketCap ? `${fmt(r.marketCap / 1e9, 1)} مليار` : '—'}</span></td>
                  <td className="hidden p-2 text-end text-slate-400 md:table-cell"><span className="num">{r.revenue ? fmtInt(r.revenue) : '—'}</span></td>
                  <td className="p-2 text-end">
                    {r.deep ? (
                      <span className={`text-[10px] ${r.verified ? 'text-emerald-400' : 'text-amber-400'}`}>{r.verified ? '✔ متحقق' : 'مصدر واحد'}</span>
                    ) : (
                      <span className="text-[10px] text-slate-500">عند الطلب</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Disclaimer />
    </div>
  );
}
