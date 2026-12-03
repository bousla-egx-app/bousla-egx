import { useEffect, useState } from 'react';
import { Activity, Bell, BookOpenCheck, Bookmark, Bot, Compass, GitCompare, Globe2, LayoutDashboard, Loader2, MoreHorizontal, Radio, RefreshCw, RotateCcw, ScanSearch, Search, Settings2, ShieldCheck, SlidersHorizontal, WifiOff, X } from 'lucide-react';
import { useApp } from './store';
import MarketOverview from './components/MarketOverview';
import Scanner from './components/Scanner';
import Watchlist from './components/Watchlist';
import MacroHub from './components/MacroHub';
import RiskCalc from './components/RiskCalc';
import Portfolio from './components/Portfolio';
import ScenarioSim from './components/ScenarioSim';
import ChatDrawer from './components/ChatDrawer';
import SettingsModal from './components/SettingsModal';
import StockPanel from './components/StockPanel';
import CommandPalette from './components/CommandPalette';
import Compare from './components/Compare';
import AllMarket from './components/AllMarket';
import DataHealth from './components/DataHealth';
import Analysis from './components/Analysis';
import Calendar from './components/Calendar';
import Opportunities from './components/Opportunities';
import WarmupBanner from './components/WarmupBanner';
import { Disclaimer, Modal, TickerChip } from './components/ui';
import { fmt, fmtPct, signClass } from './utils/format';

const TABS = [
  { id: 'overview', label: 'نظرة السوق', icon: LayoutDashboard },
  { id: 'scanner', label: 'ماسح الأسهم', icon: ScanSearch },
  { id: 'opps', label: 'الفرص', icon: Compass },
  { id: 'market', label: 'كل السوق', icon: Globe2 },
  { id: 'watchlist', label: 'قائمتي', icon: Bookmark },
  { id: 'analysis', label: 'تحليل السوق', icon: Activity },
  { id: 'compare', label: 'المقارنة', icon: GitCompare },
  { id: 'macro', label: 'الأخبار العالمية', icon: Globe2 },
  { id: 'risk', label: 'حاسبة المخاطر', icon: ShieldCheck },
  { id: 'portfolio', label: 'المحفظة واليوميات', icon: BookOpenCheck },
  { id: 'scenario', label: 'محاكي السيناريوهات', icon: SlidersHorizontal },
  { id: 'calendar', label: 'تقويم الأحداث', icon: Compass },
  { id: 'data', label: 'حالة البيانات', icon: ShieldCheck },
] as const;
type Tab = (typeof TABS)[number]['id'];

const fmtTime = (iso: string | null) => {
  if (!iso) return '--:--';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '--:--' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' });
};

function TickerTape() {
  const { stocks, overview, openStock } = useApp();
  const egx = overview?.indices.find((i) => i.key === 'egx30');
  const rows = [...stocks].sort((a, b) => b.volume * b.price - a.volume * a.price).slice(0, 12);
  if (!rows.length && !egx) return null;
  return (
    <div className="border-b border-ink-600/50 bg-ink-950/60">
      <div className="mx-auto flex max-w-[1500px] items-center gap-3 overflow-x-auto px-4 py-1.5 text-xs">
        {egx && (
          <span className="flex shrink-0 items-center gap-1.5 rounded-md bg-ink-800 px-2 py-0.5">
            <b className="text-slate-200">EGX 30</b>
            <span className="num text-slate-300">{fmt(egx.price, 0)}</span>
            <span className={`num font-bold ${signClass(egx.changePct ?? 0)}`}>{egx.changePct == null ? '' : fmtPct(egx.changePct)}</span>
          </span>
        )}
        {rows.map((s) => (
          <button key={s.ticker} onClick={() => openStock(s.ticker)} className="flex shrink-0 items-center gap-1.5 rounded px-1 py-0.5 hover:bg-ink-800">
            <span className="num font-bold text-slate-300">{s.ticker}</span>
            <span className="num text-slate-400">{fmt(s.price)}</span>
            <span className={`num font-semibold ${signClass(s.changePct)}`}>{fmtPct(s.changePct)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const app = useApp();
  const [tab, setTab] = useState<Tab>('overview');
  const [chat, setChat] = useState(false);
  const [settings, setSettings] = useState(false);
  const [bell, setBell] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [openNew, setOpenNew] = useState(false);
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const [installEv, setInstallEv] = useState<any>(null);
  const [installHidden, setInstallHidden] = useState(() => localStorage.getItem('bousla.install.hidden') === '1');
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstallEv(e); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  // deep links: #/stock/COMI and #/tab/market
  useEffect(() => {
    const apply = () => {
      const m = window.location.hash.match(/^#\/(stock|tab)\/([\w.-]+)/);
      if (!m) return;
      if (m[1] === 'stock') app.openStock(m[2].toUpperCase());
      else if (TABS.some((t) => t.id === m[2])) setTab(m[2] as Tab);
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const h = app.drawerTicker ? `#/stock/${app.drawerTicker}` : `#/tab/${tab}`;
    if (window.location.hash !== h) window.history.replaceState(null, '', h);
  }, [app.drawerTicker, tab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const egx = app.overview?.indices.find((i) => i.key === 'egx30');

  return (
    <div className="min-h-screen pb-16">
      <header className="sticky top-0 z-30 border-b border-ink-600/70 bg-ink-950/95 backdrop-blur">
        <div className="mx-auto max-w-[1500px] px-3 sm:px-4">
          <div className="flex items-center gap-2 py-2">
            <Compass className="shrink-0 text-emerald-400" size={22} />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[15px] font-extrabold sm:text-lg">بوصلة السوق <span className="text-emerald-400">Pro</span></div>
              <div className="hidden truncate text-[11px] text-slate-400 sm:block">
                {app.backend.online ? 'أسعار حقيقية متأخرة 15 دقيقة تقريبا' : app.backend.waking ? 'جارٍ تشغيل الخادم…' : app.asOf ? 'آخر بيانات محفوظة' : 'لا توجد بيانات بعد'}
              </div>
            </div>
            <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              {egx && (
                <span className="hidden items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1.5 text-xs md:inline-flex" title="مستوى مؤشر EGX 30 من Yahoo">
                  <b className="text-slate-200">EGX 30</b>
                  <span className="num text-slate-300">{fmt(egx.price, 0)}</span>
                  <span className={`num font-bold ${signClass(egx.changePct ?? 0)}`}>{egx.changePct == null ? '' : fmtPct(egx.changePct)}</span>
                </span>
              )}
              <button
                onClick={() => void app.refreshBackend()}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-1.5 py-1.5 text-xs font-semibold sm:gap-1.5 sm:px-2 ${app.backend.online ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300' : app.backend.waking ? 'border-sky-500/50 bg-sky-500/15 text-sky-300' : 'border-amber-500/50 bg-amber-500/15 text-amber-300'}`}
                title={app.backend.online
                  ? (app.backend.health ? `أسهم حية ${app.backend.health.liveTickers} · محفوظة ${app.backend.health.cachedTickers} · المصدر ${app.backend.health.provider}` : 'متصل بالخادم')
                  : 'اضغط لإعادة المحاولة'}
              >
                {app.backend.online ? <Radio size={13} /> : app.backend.waking ? <Loader2 size={13} className="animate-spin" /> : <WifiOff size={13} />}
                <span className="hidden sm:inline">
                  {app.backend.online ? <>متصل • آخر تحديث <span className="num">{fmtTime(app.backend.lastUpdate)}</span></> : app.backend.waking ? 'جارٍ تشغيل الخادم…' : app.asOf ? <>غير متصل • آخر بيانات <span className="num">{fmtTime(app.asOf)}</span></> : 'غير متصل'}
                </span>
                <span className="num sm:hidden">{app.backend.online ? fmtTime(app.backend.lastUpdate) : app.asOf ? fmtTime(app.asOf) : ''}</span>
              </button>
              <button className="btn btn-icon !px-1.5 sm:!px-2" onClick={() => setPalette(true)} aria-label="بحث" title="بحث سريع (Ctrl+K)"><Search size={15} /><span className="hidden lg:inline">بحث</span></button>
              <button className="btn btn-icon !px-1.5 sm:!px-3" onClick={app.syncNow} disabled={!app.backend.online || app.backend.syncing} aria-label="تحديث السوق" title={app.backend.online ? 'تحديث السوق من المصدر' : 'الخادم غير متصل'}>
                {app.backend.syncing ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}<span className="hidden lg:inline">تحديث</span>
              </button>
              <button className="btn btn-icon relative !px-1.5 sm:!px-2" onClick={() => setBell(true)} aria-label="التنبيهات" aria-expanded={bell}>
                <Bell size={15} />
                {app.alerts.length > 0 && <span className="num absolute -top-1.5 -end-1.5 min-w-[17px] rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-[17px] text-white ring-2 ring-ink-950">{app.alerts.length}</span>}
              </button>
              <div className="hidden items-center gap-1.5 sm:flex">
                <button className="btn btn-icon" onClick={() => setChat(!chat)} aria-label="المساعد"><Bot size={15} /></button>
                <button className="btn btn-icon" onClick={() => setSettings(true)} aria-label="الإعدادات"><Settings2 size={15} /></button>
                <button className="btn btn-icon" onClick={() => setConfirmReset(true)} aria-label="مسح بياناتي" title="مسح بياناتي المحفوظة"><RotateCcw size={15} /></button>
              </div>
              <div className="relative sm:hidden">
                <button className="btn btn-icon !px-1.5 sm:!px-2" onClick={() => setMore(!more)} aria-label="المزيد"><MoreHorizontal size={16} /></button>
                {more && (
                  <>
                    <div className="fixed inset-0 z-[64]" onClick={() => setMore(false)} />
                    <div className="absolute end-0 top-11 z-[70] w-44 rounded-xl border border-ink-600 bg-ink-900 p-1 shadow-2xl">
                      <button className="menu-item" onClick={() => { setMore(false); setChat(true); }}><Bot size={14} /> المساعد</button>
                      <button className="menu-item" onClick={() => { setMore(false); setSettings(true); }}><Settings2 size={14} /> الإعدادات</button>
                      <button className="menu-item" onClick={() => { setMore(false); setConfirmReset(true); }}><RotateCcw size={14} /> مسح بياناتي</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto pb-2" aria-label="التبويبات">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => setTab(id)} className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${tab === id ? 'bg-emerald-600/20 text-emerald-300 ring-1 ring-emerald-500/40' : 'text-slate-300 hover:bg-ink-700'}`}>
                <Icon size={15} />{label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <TickerTape />
      <WarmupBanner />

      <main className="mx-auto max-w-[1500px] p-4">
        {tab === 'overview' && <MarketOverview />}
        {tab === 'scanner' && <Scanner />}
        {tab === 'opps' && <Opportunities />}
        {tab === 'market' && <AllMarket />}
        {tab === 'watchlist' && <Watchlist />}
        {tab === 'analysis' && <Analysis />}
        {tab === 'compare' && <Compare />}
        {tab === 'macro' && <MacroHub />}
        {tab === 'risk' && <RiskCalc onSend={() => { setOpenNew(true); setTab('portfolio'); }} />}
        {tab === 'portfolio' && <Portfolio openNew={openNew} clearOpenNew={() => setOpenNew(false)} />}
        {tab === 'scenario' && <ScenarioSim />}
        {tab === 'calendar' && <Calendar />}
        {tab === 'data' && <DataHealth />}
        <div className="mt-8"><Disclaimer /></div>
      </main>

      <StockPanel onTrade={() => { setOpenNew(true); setTab('portfolio'); }} />
      <ChatDrawer open={chat} onClose={() => setChat(false)} onSettings={() => setSettings(true)} />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
      {installEv && !installHidden && (
        <div className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-ink-900/95 p-3 text-sm shadow-xl">
          <span>ثبّت «بوصلة» على شاشتك كتطبيق</span>
          <span className="flex gap-2">
            <button className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold" onClick={async () => { installEv.prompt(); await installEv.userChoice; setInstallEv(null); }}>تثبيت</button>
            <button className="rounded-lg px-2 py-1 text-slate-400" onClick={() => { localStorage.setItem('bousla.install.hidden', '1'); setInstallHidden(true); }}>لاحقًا</button>
          </span>
        </div>
      )}
      <CommandPalette open={palette} onClose={() => setPalette(false)} tabs={TABS.map((t) => ({ id: t.id, label: t.label }))} onTab={(id) => setTab(id as Tab)} />
      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="مسح بياناتي المحفوظة">
        <p className="mb-4 text-sm text-slate-300">سيتم مسح كل تعديلاتك (الأخبار المضافة، المحفظة، اليوميات، قائمتي والتنبيهات) وتبدأ المحفظة فارغة. بيانات السوق تعود من الخادم تلقائيا. إعدادات مفتاح الـ API تبقى كما هي.</p>
        <div className="flex gap-2"><button className="btn btn-danger" onClick={() => { app.resetAll(); setConfirmReset(false); app.notify('تمت مسح بياناتي المحفوظة'); }}>نعم، أعد الضبط</button><button className="btn" onClick={() => setConfirmReset(false)}>إلغاء</button></div>
      </Modal>
      {bell && (
        <>
          <div className="fixed inset-0 z-[64] bg-black/50 sm:hidden" onClick={() => setBell(false)} />
          <div
            className="sheet fixed inset-x-0 bottom-0 z-[70] flex max-h-[78vh] flex-col rounded-t-2xl sm:inset-x-auto sm:bottom-auto sm:top-[62px] sm:end-3 sm:max-h-[70vh] sm:w-96 sm:rounded-xl"
            role="dialog"
            aria-label="التنبيهات"
          >
            <div className="flex items-center justify-between border-b border-ink-600/60 px-3 py-2">
              <b className="text-sm">التنبيهات {app.alerts.length > 0 && <span className="num text-slate-400">({app.alerts.length})</span>}</b>
              <div className="flex items-center gap-2">
                {app.alerts.length > 0 && <button className="text-xs text-slate-400 hover:text-white" onClick={app.clearAlerts}>مسح الكل</button>}
                <button className="btn btn-icon" onClick={() => setBell(false)} aria-label="إغلاق"><X size={15} /></button>
              </div>
            </div>
            <div className="overflow-y-auto p-2 pb-6 sm:pb-2">
              {app.alerts.length === 0 && <p className="p-3 text-sm leading-6 text-slate-400">لا توجد تنبيهات بعد. تظهر هنا لما سهم في قائمتك أو محفظتك يوصل للسعر اللي حددته، أو لما تتغير إشارة سهم أو يحصل ارتفاع غير عادي في حجم التداول.</p>}
              {app.alerts.map((a) => (
                <div key={a.id} className={`mb-1 rounded-lg border p-2 text-xs ${a.level === 'good' ? 'border-emerald-500/40 bg-emerald-500/10' : a.level === 'warn' ? 'border-amber-500/40 bg-amber-500/10' : 'border-rose-500/40 bg-rose-500/10'}`}>
                  <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                    <span className="num">{new Date(a.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                    {a.ticker && <TickerChip ticker={a.ticker} onClick={(t) => { app.openStock(t); setBell(false); }} />}
                  </div>
                  {a.text}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {app.toast && <div className="fixed bottom-4 end-4 z-[60] max-w-sm rounded-lg border border-emerald-500/40 bg-ink-800 px-4 py-2 text-sm shadow-xl" role="status">{app.toast}</div>}
    </div>
  );
}
