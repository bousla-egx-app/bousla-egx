import { useEffect, useState } from 'react';
import { Bell, BookOpenCheck, Bookmark, Bot, Compass, Globe2, LayoutDashboard, Loader2, Radio, RefreshCw, RotateCcw, ScanSearch, Search, Settings2, ShieldCheck, SlidersHorizontal, WifiOff } from 'lucide-react';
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
import { Disclaimer, Modal, TickerChip } from './components/ui';
import { fmt, fmtPct, signClass } from './utils/format';

const TABS = [
  { id: 'overview', label: 'نظرة السوق', icon: LayoutDashboard },
  { id: 'scanner', label: 'ماسح الأسهم', icon: ScanSearch },
  { id: 'watchlist', label: 'قائمتي', icon: Bookmark },
  { id: 'macro', label: 'الأخبار العالمية', icon: Globe2 },
  { id: 'risk', label: 'حاسبة المخاطر', icon: ShieldCheck },
  { id: 'portfolio', label: 'المحفظة واليوميات', icon: BookOpenCheck },
  { id: 'scenario', label: 'محاكي السيناريوهات', icon: SlidersHorizontal },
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
      <header className="sticky top-0 z-30 border-b border-ink-600/70 bg-ink-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Compass className="text-emerald-400" size={26} />
            <div className="leading-tight">
              <div className="text-lg font-extrabold">بوصلة السوق <span className="text-emerald-400">Pro</span></div>
              <div className="text-[11px] text-slate-400">دعم قرار البورصة المصرية · {app.backend.online ? 'أسعار حقيقية متأخرة 15 دقيقة تقريبا' : app.asOf ? 'آخر بيانات محفوظة' : 'لا توجد بيانات بعد'}</div>
            </div>
          </div>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {egx && (
              <span className="hidden items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1.5 text-xs md:inline-flex" title="مستوى مؤشر EGX 30 من Yahoo">
                <b className="text-slate-200">EGX 30</b>
                <span className="num text-slate-300">{fmt(egx.price, 0)}</span>
                <span className={`num font-bold ${signClass(egx.changePct ?? 0)}`}>{egx.changePct == null ? '' : fmtPct(egx.changePct)}</span>
              </span>
            )}
            {app.backend.online ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300" title={app.backend.health ? `أسهم حية ${app.backend.health.liveTickers} · محفوظة ${app.backend.health.cachedTickers} · بلا بيانات ${app.backend.health.unavailableTickers} · المصدر ${app.backend.health.provider}` : ''}>
                <Radio size={13} /> متصل • آخر تحديث <span className="num">{fmtTime(app.backend.lastUpdate)}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-300"><WifiOff size={13} /> {app.asOf ? <>غير متصل • آخر بيانات <span className="num">{fmtTime(app.asOf)}</span></> : 'غير متصل بالخادم'}</span>
            )}
            <button className="btn" onClick={() => setPalette(true)} title="بحث سريع (Ctrl+K)"><Search size={14} /><span className="hidden sm:inline">بحث</span><kbd className="hidden rounded border border-ink-600 px-1 text-[10px] text-slate-400 lg:inline">Ctrl K</kbd></button>
            <button className="btn btn-primary" onClick={app.syncNow} disabled={!app.backend.online || app.backend.syncing} title={app.backend.online ? '' : 'الخادم غير متصل'}>
              {app.backend.syncing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} تحديث السوق
            </button>
            <div className="relative">
              <button className="btn" onClick={() => setBell(!bell)} aria-label="التنبيهات"><Bell size={14} />{app.alerts.length > 0 && <span className="num rounded-full bg-rose-600 px-1.5 text-[10px]">{app.alerts.length}</span>}</button>
              {bell && (
                <div className="card absolute end-0 top-11 z-50 max-h-96 w-80 overflow-y-auto p-2 shadow-2xl">
                  <div className="mb-1 flex items-center justify-between px-1"><b className="text-sm">التنبيهات</b><button className="text-xs text-slate-400 hover:text-white" onClick={app.clearAlerts}>مسح الكل</button></div>
                  {app.alerts.length === 0 && <p className="p-3 text-sm text-slate-400">لا توجد تنبيهات. تظهر هنا عند تغيّر إشارة سهم أو قفزة حجم أو وصول سهم في محفظتك أو قائمتك للهدف أو الوقف بعد كل تحديث للسوق.</p>}
                  {app.alerts.map((a) => (
                    <div key={a.id} className={`mb-1 rounded-lg border p-2 text-xs ${a.level === 'good' ? 'border-emerald-500/40 bg-emerald-500/10' : a.level === 'warn' ? 'border-amber-500/40 bg-amber-500/10' : 'border-rose-500/40 bg-rose-500/10'}`}>
                      {a.text} {a.ticker && <TickerChip ticker={a.ticker} onClick={(t) => { app.openStock(t); setBell(false); }} />}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <button className="btn btn-primary" onClick={() => setChat(!chat)}><Bot size={14} /><span className="hidden sm:inline">المساعد</span></button>
            <button className="btn" onClick={() => setSettings(true)} aria-label="الإعدادات"><Settings2 size={14} /></button>
            <button className="btn" onClick={() => setConfirmReset(true)} aria-label="مسح بياناتي" title="مسح بياناتي المحفوظة"><RotateCcw size={14} /></button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-[1500px] gap-1 overflow-x-auto px-4 pb-2" aria-label="التبويبات">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setTab(id)} className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${tab === id ? 'bg-emerald-600/20 text-emerald-300 ring-1 ring-emerald-500/40' : 'text-slate-300 hover:bg-ink-700'}`}>
              <Icon size={15} />{label}
            </button>
          ))}
        </nav>
      </header>

      <TickerTape />

      <main className="mx-auto max-w-[1500px] p-4">
        {tab === 'overview' && <MarketOverview />}
        {tab === 'scanner' && <Scanner />}
        {tab === 'watchlist' && <Watchlist />}
        {tab === 'macro' && <MacroHub />}
        {tab === 'risk' && <RiskCalc onSend={() => { setOpenNew(true); setTab('portfolio'); }} />}
        {tab === 'portfolio' && <Portfolio openNew={openNew} clearOpenNew={() => setOpenNew(false)} />}
        {tab === 'scenario' && <ScenarioSim />}
        <div className="mt-8"><Disclaimer /></div>
      </main>

      <StockPanel onTrade={() => { setOpenNew(true); setTab('portfolio'); }} />
      <ChatDrawer open={chat} onClose={() => setChat(false)} onSettings={() => setSettings(true)} />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
      <CommandPalette open={palette} onClose={() => setPalette(false)} tabs={TABS.map((t) => ({ id: t.id, label: t.label }))} onTab={(id) => setTab(id as Tab)} />
      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="مسح بياناتي المحفوظة">
        <p className="mb-4 text-sm text-slate-300">سيتم مسح كل تعديلاتك (الأخبار المضافة، المحفظة، اليوميات، قائمتي والتنبيهات) وتبدأ المحفظة فارغة. بيانات السوق تعود من الخادم تلقائيا. إعدادات مفتاح الـ API تبقى كما هي.</p>
        <div className="flex gap-2"><button className="btn btn-danger" onClick={() => { app.resetAll(); setConfirmReset(false); app.notify('تمت مسح بياناتي المحفوظة'); }}>نعم، أعد الضبط</button><button className="btn" onClick={() => setConfirmReset(false)}>إلغاء</button></div>
      </Modal>
      {app.toast && <div className="fixed bottom-4 end-4 z-[60] max-w-sm rounded-lg border border-emerald-500/40 bg-ink-800 px-4 py-2 text-sm shadow-xl" role="status">{app.toast}</div>}
    </div>
  );
}
