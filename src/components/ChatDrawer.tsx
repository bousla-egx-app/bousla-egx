import { useEffect, useRef, useState } from 'react';
import { Bot, Send, Settings2, X } from 'lucide-react';
import { useApp } from '../store';
import { answer } from '../services/chatEngine';
import { Disclaimer, TickerChip } from './ui';

interface Msg { role: 'user' | 'bot'; text: string; tickers?: string[]; mode?: 'local' | 'llm' }
const QUICK = ['إيه أفضل 3 فرص في EGX 100 دلوقتي؟', 'حلل مخاطر محفظتي', 'إيه الأسهم المستفيدة من ارتفاع النفط؟', 'قارن بين COMI و TMGH', 'إيه الأسهم اللي فيها إشارة خروج؟', 'كام سهم أشتري من SWDY برأس مال 200 ألف؟'];

export default function ChatDrawer({ open, onClose, onSettings }: { open: boolean; onClose: () => void; onSettings: () => void }) {
  const app = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([{ role: 'bot', text: 'أهلا بك. أنا مساعد بوصلة السوق: أقرأ بيانات التطبيق الحية (الأسهم والدرجات والأخبار والمحفظة) وأجيبك بأرقام. اختر سؤالا سريعا أو اكتب سؤالك.' }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setMsgs((m) => [...m, { role: 'user', text: question }]);
    setText(''); setBusy(true);
    const r = await answer(question, { stocks: app.stocks, scores: app.scores, newsByTicker: app.newsByTicker, macro: app.macro, portfolio: app.portfolio }, app.llm, { online: app.backend.online, llmEnabled: !!app.backend.health?.llmEnabled });
    setMsgs((m) => [...m, { role: 'bot', text: r.text, tickers: r.tickers, mode: r.mode }]);
    setBusy(false);
  };

  const tickerSet = new Set(app.stocks.map((s) => s.ticker));
  const render = (t: string) => t.split(/(\b[A-Z]{4}\b)/).map((p, i) => (tickerSet.has(p) ? <TickerChip key={i} ticker={p} onClick={app.openStock} /> : <span key={i}>{p}</span>));

  if (!open) return null;
  return (
    <aside className="fixed bottom-0 start-0 z-40 flex h-[85vh] w-full max-w-md flex-col rounded-t-2xl border border-ink-600 bg-ink-900 shadow-2xl sm:bottom-4 sm:start-4 sm:h-[75vh] sm:rounded-2xl" aria-label="المساعد الذكي">
      <header className="flex items-center justify-between border-b border-ink-600 p-3">
        <div className="flex items-center gap-2 font-bold"><Bot size={18} className="text-emerald-400" /> المساعد الذكي <span className="rounded-full bg-ink-700 px-2 py-0.5 text-[10px] font-normal text-slate-300">{app.backend.online && app.backend.health?.llmEnabled ? 'LLM عبر الخادم' : app.llm.provider !== 'none' && app.llm.apiKey ? 'LLM خارجي' : 'محرك محلي'}</span></div>
        <div className="flex gap-1"><button className="btn !p-1.5" onClick={onSettings} aria-label="إعدادات النموذج"><Settings2 size={15} /></button><button className="btn !p-1.5" onClick={onClose} aria-label="إغلاق"><X size={15} /></button></div>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-start' : 'justify-end'}`}>
            <div className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm leading-7 ${m.role === 'user' ? 'bg-emerald-600/80' : 'bg-ink-700'}`}>
              {m.role === 'bot' ? render(m.text) : m.text}
              {m.tickers && m.tickers.length > 0 && <div className="mt-2 flex flex-wrap gap-1 border-t border-ink-600 pt-2">{m.tickers.map((t) => <TickerChip key={t} ticker={t} onClick={app.openStock} />)}</div>}
            </div>
          </div>
        ))}
        {busy && <div className="text-xs text-slate-400">جاري التحليل...</div>}
        <div ref={end} />
      </div>
      <div className="border-t border-ink-600 p-3">
        <div className="mb-2 flex max-h-20 flex-wrap gap-1 overflow-y-auto">
          {QUICK.map((q) => <button key={q} onClick={() => ask(q)} className="rounded-full border border-ink-600 bg-ink-800 px-2 py-1 text-[11px] text-slate-300 hover:border-emerald-500/60">{q}</button>)}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="اسأل عن سهم أو محفظتك..." />
          <button className="btn btn-primary" type="submit" disabled={busy} aria-label="إرسال"><Send size={15} /></button>
        </form>
        <div className="mt-2"><Disclaimer /></div>
      </div>
    </aside>
  );
}
