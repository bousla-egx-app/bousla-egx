import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useApp } from '../store';
import { api } from '../services/apiService';

/** After the free server wakes up it re-pulls fundamentals, financials and the 231-stock list (about 1-2 minutes).
 *  Until then some fields are empty on purpose; this says so and reloads the data when it is ready. */
export default function WarmupBanner() {
  const { refreshBackend } = useApp();
  const [warming, setWarming] = useState(false);
  const [stale, setStale] = useState<{ session: string; n: number; total: number } | null>(null);
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    let tries = 0;
    const tick = async () => {
      try {
        const h = await api.dataHealth();
        const ready = !!h.lastFundamentalsSync && h.marketRows > 0 && !!h.lastNewsSync;
        if (!alive) return;
        const pc: any = h.priceCheck;
        setStale(pc && pc.stale > 0 && pc.stale >= pc.tickers / 2 ? { session: pc.session, n: pc.stale, total: pc.tickers } : null);
        if (ready) {
          if (warming || tries > 0) await refreshBackend();
          setWarming(false);
          return;
        }
        tries += 1;
        setWarming(true);
        if (tries < 40) timer = window.setTimeout(tick, 6000);
      } catch {
        if (alive && tries < 40) { tries += 1; timer = window.setTimeout(tick, 6000); }
      }
    };
    tick();
    return () => { alive = false; if (timer) window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!warming && !stale) return null;
  if (!warming && stale) return (
    <div className="mx-auto mt-2 max-w-[1500px] rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
      الأسعار هنا ليست إغلاق جلسة {stale.session}: المصادر المجانية على الاستضافة لسه عرضت إغلاق الجلسة السابقة ({stale.n} من {stale.total} سهم). التطبيق مش بيعرض سعر يوم غير مؤكد على إنه الإغلاق، والأسعار الرسمية على موقع البورصة أو منصة الوساطة.
    </div>
  );
  return (
    <div className="mx-auto mt-2 flex max-w-[1500px] items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
      <Loader2 size={13} className="animate-spin" />
      جارٍ تجهيز البيانات الأساسية والقوائم المالية بعد تشغيل الخادم (دقيقة إلى دقيقتين). بعض الخانات فاضية مؤقتًا وهتتملي لوحدها.
    </div>
  );
}
