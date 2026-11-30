import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, Bookmark, Download, FileSpreadsheet, FileUp, Flame, Save, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useApp } from '../store';
import { Badge, Card, ScoreBar, SignalBadge } from './ui';
import { fmt, fmtPct, signClass } from '../utils/format';
import { downloadTemplate, exportRows, parseQuoteFile } from '../utils/importer';
import { SECTORS, UNCLASSIFIED } from '../data/sectors';
import type { Stock } from '../types';
import { EMPTY_ADV, passAdv, type Adv } from '../engine/screen';

type SortKey = 'ticker' | 'price' | 'changePct' | 'r1w' | 'r1m' | 'rsi' | 'pe' | 'vol' | 'score' | 'tech';
type Preset = 'all' | 'strong' | 'oversold' | 'trend' | 'nearHigh' | 'spike' | 'value' | 'weak';

const PRESETS: { id: Preset; label: string; hint: string }[] = [
  { id: 'all', label: 'كل الأسهم', hint: '' },
  { id: 'strong', label: 'فرص قوية', hint: 'درجة 75 أو أعلى' },
  { id: 'trend', label: 'اتجاه صاعد', hint: 'فوق متوسط 20 و50 والتقييم الفني شراء' },
  { id: 'oversold', label: 'تشبع بيعي', hint: 'RSI أقل من 35' },
  { id: 'nearHigh', label: 'قرب أعلى 52 أسبوع', hint: 'أعلى من 85% من نطاق السنة' },
  { id: 'spike', label: 'قفزة حجم', hint: 'حجم اليوم ضعف المتوسط' },
  { id: 'value', label: 'مضاعف ربحية منخفض', hint: 'P/E أقل من 8' },
  { id: 'weak', label: 'ضعيف (تجنب)', hint: 'درجة أقل من 40' },
];

/** A saved screen: the filter combination the user keeps coming back to. Lives in this browser only. */
type Screen = { id: string; name: string; index: string; sector: string; preset: Preset; minScore: number; sort: { key: SortKey; dir: 1 | -1 }; adv?: Adv };
const SCREENS_KEY = 'bousla-screens-v1';
const loadScreens = (): Screen[] => {
  try {
    const raw = localStorage.getItem(SCREENS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Screen[]) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.name === 'string') : [];
  } catch { return []; }
};

const norm = (s: string) => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652]/g, '');

export default function Scanner() {
  const { stocks, scores, newsByTicker, openStock, importQuotes, notify, backend, asOf, isWatched, toggleWatch } = useApp();
  const [index, setIndex] = useState('الكل');
  const [sector, setSector] = useState('الكل');
  const [minScore, setMinScore] = useState(0);
  const [preset, setPreset] = useState<Preset>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'score', dir: -1 });
  const fileRef = useRef<HTMLInputElement>(null);
  const [screens, setScreens] = useState<Screen[]>(loadScreens);
  const [saveOpen, setSaveOpen] = useState(false);
  const [screenName, setScreenName] = useState('');
  const [adv, setAdv] = useState<Adv>(EMPTY_ADV);
  const [advOpen, setAdvOpen] = useState(false);
  const advCount = Object.entries(adv).filter(([k, v]) => v !== EMPTY_ADV[k as keyof Adv]).length;

  useEffect(() => {
    try { localStorage.setItem(SCREENS_KEY, JSON.stringify(screens)); } catch { /* quota */ }
  }, [screens]);

  const saveScreen = () => {
    const name = screenName.trim();
    if (!name) return;
    const next: Screen = { id: `${Date.now()}`, name, index, sector, preset, minScore, sort, adv };
    setScreens([...screens.filter((x) => x.name !== name), next]);
    setScreenName('');
    setSaveOpen(false);
    notify(`تم حفظ الشاشة "${name}" في هذا المتصفح`);
  };
  const applyScreen = (sc: Screen) => {
    setIndex(sc.index); setSector(sc.sector); setPreset(sc.preset); setMinScore(sc.minScore);
    if (sc.sort) setSort(sc.sort);
    setAdv(sc.adv ?? EMPTY_ADV);
    notify(`تم تطبيق الشاشة "${sc.name}"`);
  };

  const rows = useMemo(() => {
    const nq = norm(q.trim());
    const list = stocks.filter((s) => {
      const sc = scores.get(s.ticker);
      if (index !== 'الكل' && s.index !== index) return false;
      if (sector !== 'الكل' && s.sector !== sector) return false;
      if ((sc?.total ?? 0) < minScore) return false;
      if (preset === 'strong' && (sc?.total ?? 0) < 75) return false;
      if (preset === 'weak' && (sc?.total ?? 100) >= 40) return false;
      if (preset === 'trend' && !(s.price > s.ma20 && s.price > s.ma50 && (s.technical?.score ?? 0) > 15)) return false;
      if (preset === 'oversold' && s.rsi >= 35) return false;
      if (preset === 'nearHigh' && (s.rangePos52 ?? 0) < 85) return false;
      if (preset === 'spike' && !(s.avgVolume20 > 0 && s.volume / s.avgVolume20 >= 2)) return false;
      if (preset === 'value' && !(s.pe != null && s.pe > 0 && s.pe < 8)) return false;
      if (advCount && !passAdv(s, adv)) return false;
      if (nq && !(s.ticker.toLowerCase().includes(nq) || norm(s.nameAr).includes(nq))) return false;
      return true;
    });
    const val = (s: Stock): number | string => {
      switch (sort.key) {
        case 'ticker': return s.ticker;
        case 'score': return scores.get(s.ticker)?.total ?? 0;
        case 'tech': return s.technical?.score ?? 0;
        case 'vol': return s.avgVolume20 > 0 ? s.volume / s.avgVolume20 : 0;
        case 'r1w': return s.r1w ?? 0;
        case 'r1m': return s.r1m ?? 0;
        case 'rsi': return s.rsi;
        case 'pe': return s.pe ?? 9999;
        default: return s[sort.key];
      }
    };
    return [...list].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number)) * sort.dir;
    });
  }, [stocks, scores, index, sector, minScore, preset, q, sort, adv, advCount]);

  const toggle = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === 'ticker' ? 1 : -1 }));
  const Th = ({ k, children }: { k: SortKey; children: string }) => (
    <th><button className="inline-flex items-center gap-1 hover:text-white" onClick={() => toggle(k)}>{children}<ArrowDownUp size={11} className={sort.key === k ? 'text-emerald-400' : 'opacity-40'} /></button></th>
  );

  const exportData = () =>
    rows.map((s) => {
      const sc = scores.get(s.ticker)!;
      return {
        'الرمز': s.ticker, 'الاسم': s.nameAr, 'المؤشر': s.index, 'القطاع': s.sector, 'السعر': s.price, 'التغير %': s.changePct,
        'أسبوع %': s.r1w ?? '', 'شهر %': s.r1m ?? '', '3 شهور %': s.r3m ?? '', 'سنة %': s.r1y ?? '',
        'الحجم': Math.round(s.volume), 'متوسط 20 يوم': Math.round(s.avgVolume20), 'P/E': s.pe ?? '', 'P/B': s.pb ?? '', 'RSI': s.rsi,
        'MA20': s.ma20, 'MA50': s.ma50, 'MA200': s.ma200 ?? '', 'الدعم': s.support, 'المقاومة': s.resistance,
        'الهدف': s.target, 'وقف الخسارة': s.stopLoss, 'التقييم الفني': s.technical?.label ?? '',
        'درجة مالية': sc.financial ?? '', 'درجة فنية': sc.technical, 'درجة أخبار': sc.news, 'الدرجة الكلية': sc.total, 'الإشارة': sc.signal,
        'آخر خبر': newsByTicker.get(s.ticker)?.[0]?.title ?? '',
      };
    });

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const { quotes, errors } = await parseQuoteFile(f);
      if (!quotes.length) { notify(`لم يتم استيراد أي سطر. ${errors[0] ?? 'تأكد من الأعمدة: ticker, price, changePercent, volume'}`); return; }
      const r = importQuotes(quotes);
      notify(`تم تحديث ${r.updated} سهم${r.unknown.length ? ` | رموز غير معروفة: ${r.unknown.slice(0, 5).join('، ')}` : ''}${errors.length ? ` | ${errors.length} سطر به أخطاء` : ''}`);
    } catch {
      notify('تعذر قراءة الملف. استخدم ملف .csv أو .xlsx بنفس أعمدة النموذج');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="space-y-3">
      {stocks.length === 0 && (
        <div className="card p-6 text-center" role="status">
          <p className="font-bold">{backend.checking ? 'جاري تحميل أسعار السوق...' : backend.online ? 'لا توجد أسعار بعد. اضغط "تحديث السوق الآن".' : 'لا يوجد اتصال بالخادم ولا توجد بيانات محفوظة بعد.'}</p>
          <p className="mt-1 text-xs text-slate-400">لا نعرض أي أرقام تجريبية. الأسعار تأتي من مصدر مجاني متأخر نحو 15 دقيقة.</p>
        </div>
      )}
      {stocks.length > 0 && !backend.online && !backend.checking && asOf && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-200" role="status">الخادم غير متصل. الأسعار المعروضة آخر بيانات حقيقية محفوظة بتاريخ <span className="num">{new Date(asOf).toLocaleString('ar-EG')}</span>.</div>
      )}

      <Card>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button key={p.id} onClick={() => setPreset(p.id)} title={p.hint}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${preset === p.id ? 'border-emerald-500/60 bg-emerald-600/25 text-emerald-200' : 'border-ink-600 text-slate-300 hover:bg-ink-700'}`}>
              {p.id === 'strong' ? <Sparkles size={12} /> : p.id === 'spike' ? <Flame size={12} /> : p.id === 'all' ? <SlidersHorizontal size={12} /> : null}
              {p.label}
            </button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-1.5 border-t border-ink-700/60 pt-2">
          <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-400"><Bookmark size={12} /> شاشاتي:</span>
          {screens.map((sc) => (
            <span key={sc.id} className="inline-flex items-center gap-1 rounded-lg border border-ink-600 bg-ink-800 px-2 py-0.5 text-[11px]">
              <button className="font-semibold text-slate-200 hover:text-emerald-300" onClick={() => applyScreen(sc)}>{sc.name}</button>
              <button aria-label={`حذف ${sc.name}`} className="text-slate-500 hover:text-rose-300" onClick={() => setScreens(screens.filter((x) => x.id !== sc.id))}><X size={11} /></button>
            </span>
          ))}
          {!screens.length && <span className="text-[11px] text-slate-500">احفظ أي تركيبة فلاتر باسم وترجع لها بضغطة.</span>}
          {saveOpen ? (
            <span className="inline-flex items-center gap-1">
              <input autoFocus value={screenName} onChange={(e) => setScreenName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveScreen(); if (e.key === 'Escape') setSaveOpen(false); }}
                placeholder="اسم الشاشة" className="input !w-32 !py-0.5 text-xs" />
              <button className="btn !px-2 !py-0.5 text-xs" onClick={saveScreen}>حفظ</button>
              <button className="btn !px-2 !py-0.5 text-xs" onClick={() => setSaveOpen(false)}>إلغاء</button>
            </span>
          ) : (
            <button className="btn !px-2 !py-0.5 text-xs" onClick={() => setSaveOpen(true)}><Save size={12} /> حفظ الشاشة الحالية</button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
          <div className="col-span-2">
            <span className="label">بحث بالرمز أو الاسم</span>
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute end-3 top-2.5 text-slate-500" />
              <input className="input pe-8" placeholder="COMI أو التجاري" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <div>
            <span className="label">المؤشر</span>
            <select className="input" value={index} onChange={(e) => setIndex(e.target.value)}>
              {['الكل', 'EGX30', 'EGX70', 'EGX100', 'EGX'].map((x) => <option key={x} value={x}>{x === 'الكل' ? x : x === 'EGX' ? 'باقي السوق' : x.replace('EGX', 'EGX ')}</option>)}
            </select>
          </div>
          <div>
            <span className="label">القطاع</span>
            <select className="input" value={sector} onChange={(e) => setSector(e.target.value)}>
              {['الكل', ...SECTORS, UNCLASSIFIED].map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div>
            <span className="label">أقل درجة: <b className="num text-emerald-300">{minScore}</b></span>
            <input type="range" min={0} max={100} value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} className="w-full" />
          </div>
          <div className="flex items-end">
            <button className="btn w-full" onClick={() => { setAdv(EMPTY_ADV); setPreset('all'); setIndex('الكل'); setSector('الكل'); setMinScore(0); setQ(''); }}>إعادة ضبط الفلاتر</button>
          </div>
        </div>
        <div className="mt-3 border-t border-ink-700/60 pt-2">
          <button className="btn !py-1 text-xs" onClick={() => setAdvOpen(!advOpen)}><SlidersHorizontal size={12} /> فلاتر متقدمة{advCount ? ` (${advCount})` : ''}</button>
          {advOpen && (
            <div className="mt-2 space-y-2">
              <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
                {([['priceMin', 'السعر من'], ['priceMax', 'السعر إلى'], ['peMax', 'P/E حتى'], ['pbMax', 'P/B حتى'], ['rsiMin', 'RSI من'], ['rsiMax', 'RSI إلى'], ['r1mMin', 'عائد شهر % من'], ['yieldMin', 'عائد توزيعات % من'], ['adxMin', 'ADX من (قوة الاتجاه)'], ['capMin', 'قيمة سوقية من (مليار)']] as const).map(([k, l]) => (
                  <label key={k} className="block"><span className="label">{l}</span>
                    <input className="input" inputMode="decimal" value={adv[k]} onChange={(e) => setAdv({ ...adv, [k]: e.target.value })} /></label>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {([['aboveMa200', 'فوق متوسط 200'], ['goldenCross', 'متوسط 50 فوق 200'], ['macdUp', 'MACD يتحسن'], ['stochLow', 'Stochastic تحت 20'], ['stochHigh', 'Stochastic فوق 80']] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setAdv({ ...adv, [k]: !adv[k] })} className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${adv[k] ? 'border-emerald-500/60 bg-emerald-600/25 text-emerald-200' : 'border-ink-600 text-slate-300 hover:bg-ink-700'}`}>{l}</button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">السهم الذي ليس عليه بيانات حقيقية للشرط يُستبعد، ولا نقدّر أي رقم.</p>
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500"><span className="num">{rows.length}</span> من <span className="num">{stocks.length}</span> سهم</span>
          <div className="ms-auto flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            <button className="btn" onClick={() => fileRef.current?.click()}><FileUp size={14} /> استيراد CSV / Excel</button>
            <button className="btn" onClick={downloadTemplate}><Download size={14} /> نموذج CSV</button>
            <button className="btn" onClick={() => exportRows(exportData(), 'egx_scanner', 'xlsx', 'Scanner')}><FileSpreadsheet size={14} /> تصدير Excel</button>
            <button className="btn" onClick={() => exportRows(exportData(), 'egx_scanner', 'csv')}><Download size={14} /> CSV</button>
          </div>
        </div>
      </Card>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1180px]">
          <thead className="border-b border-ink-600/60">
            <tr>
              <th className="w-8"></th>
              <Th k="ticker">السهم</Th><th>القطاع</th><Th k="price">السعر</Th><Th k="changePct">التغير</Th>
              <Th k="r1w">أسبوع</Th><Th k="r1m">شهر</Th><Th k="rsi">RSI</Th><Th k="pe">P/E</Th><Th k="vol">الحجم/متوسط</Th>
              <Th k="tech">التقييم الفني</Th><Th k="score">الدرجة</Th><th>الإشارة</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const sc = scores.get(s.ticker)!;
              const vr = s.avgVolume20 > 0 ? s.volume / s.avgVolume20 : 0;
              const watched = isWatched(s.ticker);
              return (
                <tr key={s.ticker} className="cursor-pointer border-b border-ink-700/60 hover:bg-ink-700/40" onClick={() => openStock(s.ticker)}>
                  <td className="!px-1">
                    <button aria-label="قائمتي" onClick={(e) => { e.stopPropagation(); toggleWatch(s.ticker); }} className={watched ? 'text-amber-400' : 'text-slate-600 hover:text-amber-300'}>★</button>
                  </td>
                  <td>
                    <div className="num font-bold text-sky-300">{s.ticker}{s.dataSource === 'cached' && <span className="ms-1 rounded bg-slate-500/20 px-1 text-[10px] font-normal text-slate-300" title="آخر بيانات محفوظة، فشل التحديث الأخير">محفوظ</span>}</div>
                    <div className="max-w-[170px] truncate text-xs text-slate-400">{s.nameAr}</div>
                  </td>
                  <td><Badge>{s.index.replace('EGX', 'EGX ')}</Badge><div className="mt-0.5 max-w-[110px] truncate text-xs text-slate-500">{s.sector}</div></td>
                  <td className="font-semibold"><span className="num">{fmt(s.price)}</span></td>
                  <td className={`font-semibold ${signClass(s.changePct)}`}><span className="num">{fmtPct(s.changePct)}</span></td>
                  <td className={s.r1w == null ? 'text-slate-500' : signClass(s.r1w)}><span className="num">{s.r1w == null ? '—' : fmtPct(s.r1w, 1)}</span></td>
                  <td className={s.r1m == null ? 'text-slate-500' : signClass(s.r1m)}><span className="num">{s.r1m == null ? '—' : fmtPct(s.r1m, 1)}</span></td>
                  <td className={s.rsi > 72 ? 'font-bold text-rose-400' : s.rsi < 30 ? 'font-bold text-emerald-400' : ''}><span className="num">{fmt(s.rsi, 0)}</span></td>
                  <td><span className="num">{s.pe != null && s.pe > 0 ? fmt(s.pe, 1) : '—'}</span></td>
                  <td>
                    <div className="flex items-center gap-1">
                      <span className={`num text-xs ${vr >= 2 ? 'font-bold text-amber-300' : 'text-slate-300'}`}>{vr ? `${fmt(vr, 1)}x` : '—'}</span>
                      {vr >= 2 && <Flame size={12} className="text-amber-400" />}
                    </div>
                  </td>
                  <td className={`text-xs font-bold ${(s.technical?.score ?? 0) >= 15 ? 'text-emerald-400' : (s.technical?.score ?? 0) <= -15 ? 'text-rose-400' : 'text-slate-300'}`}>{s.technical?.label ?? '—'}</td>
                  <td className="w-24"><div className="mb-1 font-bold"><span className="num">{fmt(sc.total, 1)}</span></div><ScoreBar value={sc.total} /></td>
                  <td><SignalBadge signal={sc.signal} /></td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={13} className="py-10 text-center text-slate-400">لا توجد أسهم تطابق الفلاتر الحالية</td></tr>}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-slate-500">الأسعار من Yahoo Finance (متأخرة نحو 15 دقيقة). RSI والمتوسطات محسوبة من إغلاقات سنة كاملة. P/E محسوب على السعر الحالي وربحية السهم المعلنة. حجم التداول مقارنة بمتوسط 20 جلسة.</p>
    </div>
  );
}
