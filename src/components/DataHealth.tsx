import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { api, type DataHealth as Health } from '../services/apiService';
import { useApp } from '../store';
import { Badge, Card, Disclaimer } from './ui';
import { fmt } from '../utils/format';

const fmtTime = (iso: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/** Transparency page: where every number comes from, when it was refreshed, and what disagrees. */
export default function DataHealth() {
  const { backend } = useApp();
  const [h, setH] = useState<Health | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const load = () => {
    if (!backend.online) return;
    setLoading(true);
    api
      .dataHealth()
      .then(setH)
      .catch((e: Error) => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend.online]);

  if (!backend.online) {
    return (
      <Card title="حالة البيانات">
        <div className="flex items-center gap-2 text-sm text-slate-400"><WifiOff size={15} /> الصفحة تحتاج اتصالا بالخادم.</div>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card
        title="حالة البيانات"
        right={<button className="btn btn-icon" onClick={load} aria-label="تحديث"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>}
      >
        {loading && !h && <div className="flex items-center gap-2 text-sm text-slate-400"><Loader2 size={14} className="animate-spin" /> تحميل…</div>}
        {err && <p className="text-xs text-rose-300">تعذر التحميل: {err}</p>}
        {h && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['جلسة السوق', h.session ?? '—'],
                ['أسهم عليها تحليل كامل', `${h.tracked}`],
                ['أسهم مطابقة بين المصادر', `${h.verified} / ${h.tracked}`],
                ['أسهم في قائمة السوق', `${h.marketRows}`],
              ].map(([l, v]) => (
                <div key={l} className="rounded-lg border border-ink-600/50 bg-ink-900/50 px-2.5 py-2">
                  <div className="text-[11px] text-slate-400">{l}</div>
                  <div className="num mt-0.5 text-sm font-bold text-slate-100">{v}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-2 text-[11px] leading-5 text-slate-400 sm:grid-cols-2">
              <div>آخر تحديث أسعار: <b className="num text-slate-200">{fmtTime(h.lastPriceSync)}</b></div>
              <div>آخر تحديث أساسيات: <b className="num text-slate-200">{fmtTime(h.lastFundamentalsSync)}</b></div>
              <div>آخر تحديث قائمة السوق: <b className="num text-slate-200">{fmtTime(h.lastMarketListSync)}</b></div>
              <div>آخر تحديث أخبار: <b className="num text-slate-200">{fmtTime(h.lastNewsSync)}</b></div>
            </div>
            {h.priceCheck && (
              <p className="mt-2 rounded-lg border border-ink-600/50 bg-ink-900/50 p-2 text-[11px] leading-5 text-slate-400">
                فحص الأسعار: {h.priceCheck.tickers} سهم، {h.priceCheck.verified} مطابق بين مصدرين أو أكتر، {h.priceCheck.unverified} بمصدر مرجعي واحد.
                {h.priceCheck.historyRebuilt.length > 0 && <> أُعيد بناء تاريخ: <b className="text-slate-200">{h.priceCheck.historyRebuilt.join('، ')}</b>.</>}
                {h.priceCheck.tvRows === 0 && <> TradingView غير متاح من هذا الخادم{h.priceCheck.tvError ? ` (${h.priceCheck.tvError.slice(0, 60)})` : ''}، فالمرجع StockAnalysis.</>}
              </p>
            )}
          </>
        )}
      </Card>

      {h && (
        <Card title="المصادر">
          <div className="max-h-[40vh] overflow-y-auto rounded-lg border border-ink-600/50">
            <table className="w-full text-xs">
              <thead className="bg-ink-900/95 text-[11px] text-slate-400">
                <tr><th className="p-2 text-start">المصدر</th><th className="p-2 text-start">النوع</th><th className="p-2 text-end">نجاح</th><th className="p-2 text-end">فشل</th><th className="p-2 text-start">آخر خطأ</th></tr>
              </thead>
              <tbody>
                {h.sources.map((s) => (
                  <tr key={s.name} className="border-t border-ink-700/60">
                    <td className="max-w-[240px] truncate p-2 text-slate-200" title={s.name}>{s.name}</td>
                    <td className="p-2 text-slate-400">{s.kind}</td>
                    <td className="tabular-nums p-2 text-end text-emerald-300">{s.ok}</td>
                    <td className="tabular-nums p-2 text-end text-rose-300">{s.fail}</td>
                    <td className="max-w-[220px] truncate p-2 text-slate-500" title={s.lastError}>{s.lastError || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {h && (
        <Card title={`أسهم تحتاج مراجعة (${h.issues.length})`}>
          {h.issues.length === 0 && <div className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 size={15} /> كل الأسهم مطابقة بين المصادر.</div>}
          <div className="space-y-1">
            {h.issues.map((r) => (
              <div key={r.ticker} className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-[11px] leading-5">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="num text-slate-100">{r.ticker}</b>
                  <span className="num text-slate-300">{fmt(r.price)}</span>
                  <Badge color={r.error ? 'rose' : 'amber'}>{r.error ? 'خطأ مصدر' : 'مصدر واحد'}</Badge>
                  <span className="text-slate-500">آخر جلسة <span className="num">{r.asOf}</span></span>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-slate-400">
                  {r.sources.map((s) => (
                    <span key={s.name}>{s.name}: <b className="num text-slate-200">{fmt(s.price)}</b> <span className="num text-slate-500">{s.date}</span></span>
                  ))}
                </div>
                {r.notes.length > 0 && <div className="text-amber-300/80">{r.notes.join(' · ')}</div>}
                {r.error && <div className="flex items-center gap-1 text-rose-300"><AlertTriangle size={11} /> {r.error}</div>}
              </div>
            ))}
          </div>
        </Card>
      )}
      <Disclaimer />
    </div>
  );
}
