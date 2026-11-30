import { useState } from 'react';
import { Globe2, PlusCircle } from 'lucide-react';
import { fmt, fmtPct, signClass } from '../utils/format';
import { useApp } from '../store';
import { Badge, Card, Field, TickerChip } from './ui';
import { SECTORS } from '../data/sectors';
import type { MacroEvent } from '../types';

const dirLabel = { positive: ['إيجابي للسوق', 'emerald'], negative: ['سلبي للسوق', 'rose'], mixed: ['مختلط حسب القطاع', 'amber'] } as const;
const barColor = ['bg-sky-500', 'bg-emerald-500', 'bg-rose-500'];

export default function MacroHub() {
  const { macro, addMacro, stocks, openStock, notify, benchmarks, backend } = useApp();
  const [f, setF] = useState({ category: 'الفيدرالي الأمريكي', title: '', summary: '', direction: 'mixed' as MacroEvent['direction'], tickers: [] as string[], sectors: [] as string[], base: 50, up: 25, down: 25 });
  const toggle = (k: 'tickers' | 'sectors', v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });

  const submit = () => {
    if (!f.title.trim()) { notify('اكتب عنوان الحدث'); return; }
    const total = f.base + f.up + f.down;
    if (total !== 100) { notify(`مجموع الاحتمالات يجب أن يساوي 100% (الحالي ${total}%)`); return; }
    if (!f.tickers.length && !f.sectors.length) { notify('اختر سهما أو قطاعا متأثرا واحدا على الأقل'); return; }
    const sectorTickers = stocks.filter((s) => f.sectors.includes(s.sector)).map((s) => s.ticker);
    addMacro({
      category: f.category, title: f.title.trim(), summary: f.summary.trim() || 'حدث مضاف يدويا', direction: f.direction,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '), sectors: f.sectors, tickers: [...new Set([...f.tickers, ...sectorTickers])],
      scenarios: [
        { name: 'السيناريو الأساسي', probability: f.base, egxImpact: 'حسب تقديرك' },
        { name: 'السيناريو المتفائل', probability: f.up, egxImpact: 'أثر إيجابي أكبر' },
        { name: 'السيناريو الحذر', probability: f.down, egxImpact: 'أثر سلبي محتمل' },
      ],
    });
    setF({ ...f, title: '', summary: '', tickers: [], sectors: [] });
    notify('تمت إضافة الحدث العالمي');
  };

  return (
    <div className="space-y-4">
    {benchmarks.length > 0 && (
      <div>
        <div className="mb-1 flex items-center gap-2 text-xs text-slate-400">
          <span className="font-bold text-slate-200">المؤشرات العالمية</span>
          <span>{backend.online ? 'من Yahoo Finance (متأخرة أو بنهاية اليوم)' : 'آخر قيم محفوظة (الخادم غير متصل)'}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {benchmarks.map((b) => (
            <Card key={b.key}>
              <div className="text-xs text-slate-400">{b.nameAr}</div>
              <div className="num text-xl font-extrabold" dir="ltr">{fmt(b.price, b.key === 'us10y' ? 3 : 2)}{b.key === 'us10y' ? '%' : ''}</div>
              <div className={`num text-sm font-bold ${signClass(b.changePct)}`} dir="ltr">{fmtPct(b.changePct)}</div>
              <div className="num text-[10px] text-slate-500">{b.asOf}</div>
            </Card>
          ))}
        </div>
      </div>
    )}
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
        {macro.map((m) => (
          <Card key={m.id}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge color="sky"><Globe2 size={11} className="me-1" />{m.category}</Badge>
              <Badge color={dirLabel[m.direction][1]}>{dirLabel[m.direction][0]}</Badge>
              <span className="ms-auto text-xs text-slate-500 num">{m.timestamp}</span>
            </div>
            <h4 className="font-bold leading-6">{m.title}</h4>
            <p className="mt-1 text-sm text-slate-300">{m.summary}</p>
            <div className="mt-3"><span className="label">القطاعات المتأثرة</span><div className="flex flex-wrap gap-1">{m.sectors.map((s) => <Badge key={s}>{s}</Badge>)}</div></div>
            <div className="mt-3"><span className="label">أسهم EGX المرتبطة (اضغط لفتح التفاصيل)</span><div className="flex flex-wrap gap-1">{m.tickers.map((t) => <TickerChip key={t} ticker={t} onClick={openStock} />)}</div></div>
            {m.source && <div className="mt-2 text-xs text-slate-500">المصدر: {m.url ? <a className="underline" href={m.url} target="_blank" rel="noreferrer">{m.source}</a> : m.source}</div>}
            {m.scenarios.length > 0 && <div className="mt-4 space-y-2">
              <span className="label">توقعات احتمالية</span>
              {m.scenarios.map((s, i) => (
                <div key={s.name}>
                  <div className="flex justify-between text-xs"><span className="font-semibold">{s.name}</span><span className="num">{s.probability}%</span></div>
                  <div className="my-1 h-2 rounded-full bg-ink-600"><div className={`h-2 rounded-full ${barColor[i]}`} style={{ width: `${s.probability}%` }} /></div>
                  <div className="text-xs text-slate-400">أثر متوقع على EGX: {s.egxImpact}</div>
                </div>
              ))}
            </div>}
          </Card>
        ))}
      </div>
      <Card title={<span className="flex items-center gap-1"><PlusCircle size={16} /> إضافة خبر أو توقع عالمي</span>} className="h-fit xl:sticky xl:top-20">
        <div className="grid gap-3">
          <Field label="الفئة"><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{['الفيدرالي الأمريكي', 'خام برنت', 'الذهب', 'التضخم العالمي', 'الدولار/الجنيه والعوائد السيادية', 'التكنولوجيا وأشباه الموصلات', 'أخرى'].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="العنوان"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="ملخص"><textarea className="input min-h-[60px]" value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></Field>
          <Field label="الاتجاه"><select className="input" value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value as MacroEvent['direction'] })}><option value="positive">إيجابي</option><option value="negative">سلبي</option><option value="mixed">مختلط</option></select></Field>
          <div>
            <span className="label">القطاعات المتأثرة</span>
            <div className="flex flex-wrap gap-1">{SECTORS.map((s) => <button key={s} onClick={() => toggle('sectors', s)} className={`rounded-full border px-2 py-0.5 text-xs ${f.sectors.includes(s) ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200' : 'border-ink-600 text-slate-400'}`}>{s}</button>)}</div>
          </div>
          <div>
            <span className="label">الأسهم المتأثرة (<span className="num">{f.tickers.length}</span>)</span>
            <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">{stocks.map((s) => <button key={s.ticker} onClick={() => toggle('tickers', s.ticker)} className={`num rounded-md border px-1.5 py-0.5 text-xs ${f.tickers.includes(s.ticker) ? 'border-sky-500 bg-sky-500/20 text-sky-200' : 'border-ink-600 text-slate-400'}`}>{s.ticker}</button>)}</div>
          </div>
          <div>
            <span className="label">احتمالات السيناريوهات (المجموع <b className={`num ${f.base + f.up + f.down === 100 ? 'text-emerald-300' : 'text-rose-300'}`}>{f.base + f.up + f.down}%</b>)</span>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {([['base', 'أساسي'], ['up', 'متفائل'], ['down', 'حذر']] as const).map(([k, l]) => (
                <label key={k}>{l}<input type="number" min={0} max={100} className="input num mt-1" value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} /></label>
              ))}
            </div>
          </div>
          <button className="btn btn-primary" onClick={submit}>إضافة</button>
        </div>
      </Card>
    </div>
    </div>
  );
}
