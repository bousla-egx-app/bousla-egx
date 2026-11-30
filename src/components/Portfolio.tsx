import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BookOpenCheck, Download, FileSpreadsheet, Plus, XCircle } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../store';
import { Badge, Card, Field, Modal, NumInput, Stat } from './ui';
import { buyCost, concentration, portfolioStats } from '../engine/risk';
import { fmt, fmtEgp, fmtPct, signClass } from '../utils/format';
import { exportRows } from '../utils/importer';
import type { Position, Reflection } from '../types';

const REFLECTIONS: Reflection[] = ['التزام بالخطة', 'بيع مبكر', 'صبر على الخسارة', 'دخول عاطفي FOMO'];
const COLORS = ['#10b981', '#38bdf8', '#f59e0b', '#a78bfa', '#f43f5e', '#14b8a6', '#fb923c', '#84cc16'];

export default function Portfolio({ openNew, clearOpenNew }: { openNew: boolean; clearOpenNew: () => void }) {
  const { portfolio, stocks, tradeDraft, setTradeDraft, buy, close, setRiskFree, setFee, notify, openStock, setStartCapital } = useApp();
  const first = stocks[0] ?? { ticker: '', price: 0, target: 0, stopLoss: 0 };
  const [capInput, setCapInput] = useState('');
  const [buyOpen, setBuyOpen] = useState(false);
  const [closing, setClosing] = useState<Position | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [b, setB] = useState({ ticker: first.ticker, shares: 0, price: first.price, thesis: '', target: first.target, stop: first.stopLoss });
  const [exit, setExit] = useState(0);
  const [refl, setRefl] = useState<Reflection>('التزام بالخطة');

  useEffect(() => {
    if (openNew && tradeDraft) {
      setB({ ticker: tradeDraft.ticker, shares: tradeDraft.shares, price: tradeDraft.entry, thesis: '', target: tradeDraft.target, stop: tradeDraft.stop });
      setErr(null); setBuyOpen(true); setTradeDraft(null);
    }
    if (openNew) clearOpenNew();
  }, [openNew, tradeDraft, setTradeDraft, clearOpenNew]);

  const st = portfolioStats(portfolio, stocks);
  const conc = concentration(portfolio.positions, stocks);
  const priceOf = (t: string) => stocks.find((s) => s.ticker === t)?.price ?? 0;

  const bench = useMemo(() => {
    const ret = (list: typeof stocks) => (list.length ? (list.reduce((a, s) => a + (s.history[29] / s.history[0] - 1), 0) / list.length) * 100 : 0);
    const f = portfolio.feePct / 100;
    let base = 0; let now = 0;
    for (const p of portfolio.positions) {
      const s = stocks.find((x) => x.ticker === p.ticker);
      if (!s) continue;
      base += p.shares * s.history[0];
      now += p.shares * s.history[29];
    }
    const basket = base > 0 ? ((now * (1 - f / 2)) / (base * (1 + f / 2)) - 1) * 100 : 0;
    return [
      { name: 'محفظتك (30 يوم، صافي)', v: Number(basket.toFixed(2)) },
      { name: 'EGX 30', v: Number(ret(stocks.filter((s) => s.index === 'EGX30')).toFixed(2)) },
      { name: 'EGX 100', v: Number(ret(stocks).toFixed(2)) },
      { name: 'بديل آمن (أذون/صناديق)', v: Number(((portfolio.riskFreeRate * 30) / 365).toFixed(2)) },
    ];
  }, [stocks, portfolio.positions, portfolio.feePct, portfolio.riskFreeRate]);
  const beating = bench[0].v > bench[3].v;

  const stats = useMemo(() => {
    const rows = REFLECTIONS.map((r) => {
      const t = portfolio.closed.filter((c) => c.reflection === r);
      return { tag: r, n: t.length, wins: t.filter((c) => c.netPnl > 0).length, pnl: t.reduce((a, c) => a + c.netPnl, 0) };
    });
    return rows;
  }, [portfolio.closed]);

  const submitBuy = () => {
    const e = buy(b);
    setErr(e);
    if (!e) { setBuyOpen(false); notify('تم تسجيل الصفقة في اليوميات'); }
  };
  const submitClose = () => {
    if (!closing) return;
    const e = close(closing.id, exit, refl);
    if (e) { notify(e); return; }
    setClosing(null);
    notify('تم إغلاق الصفقة وتسجيل ملاحظتك السلوكية');
  };

  const f = portfolio.feePct / 200;
  const posRows = () => portfolio.positions.map((p) => {
    const px = priceOf(p.ticker);
    return { 'الرمز': p.ticker, 'الأسهم': p.shares, 'سعر الدخول': p.entry, 'السعر الحالي': px, 'الهدف': p.target, 'الوقف': p.stop, 'ربح/خسارة صافي': Number((p.shares * px * (1 - f) - p.shares * p.entry - p.entryFees).toFixed(2)), 'سبب الدخول': p.thesis, 'التاريخ': p.date };
  });
  const journalRows = () => [
    ...portfolio.positions.map((p) => ({ 'الحالة': 'مفتوحة', 'الرمز': p.ticker, 'الأسهم': p.shares, 'الدخول': p.entry, 'الخروج': '', 'الهدف': p.target, 'الوقف': p.stop, 'سبب الدخول': p.thesis, 'تاريخ الدخول': p.date, 'تاريخ الخروج': '', 'الرسوم': Number(p.entryFees.toFixed(2)), 'صافي الربح': '', 'ملاحظة سلوكية': '' })),
    ...portfolio.closed.map((c) => ({ 'الحالة': 'مغلقة', 'الرمز': c.ticker, 'الأسهم': c.shares, 'الدخول': c.entry, 'الخروج': c.exit, 'الهدف': c.target, 'الوقف': c.stop, 'سبب الدخول': c.thesis, 'تاريخ الدخول': c.date, 'تاريخ الخروج': c.exitDate, 'الرسوم': Number((c.entryFees + c.exitFees).toFixed(2)), 'صافي الربح': Number(c.netPnl.toFixed(2)), 'ملاحظة سلوكية': c.reflection })),
  ];

  const buyPreview = b.shares > 0 && b.price > 0 ? buyCost(b.shares, b.price, portfolio.feePct) : null;

  return (
    <div className="space-y-4">
      {portfolio.startCapital <= 0 && portfolio.positions.length === 0 && (
        <div className="card flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[220px] flex-1">
            <b className="text-sm">ابدأ محفظتك</b>
            <p className="text-xs text-slate-400">المحفظة فارغة. اكتب رأس المال الذي تتابع به (بالجنيه) ثم سجّل صفقاتك الحقيقية. لا توجد أي أرقام تجريبية.</p>
          </div>
          <input className="input w-44" inputMode="numeric" placeholder="مثال 100000" value={capInput} onChange={(e) => setCapInput(e.target.value)} aria-label="رأس المال" />
          <button className="btn btn-primary" onClick={() => { const err = setStartCapital(Number(capInput.replace(/[,\s]/g, ''))); if (err) notify(err); else { notify('تم حفظ رأس المال'); setCapInput(''); } }}>حفظ</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="القيمة الإجمالية" value={fmtEgp(st.totalValue)} />
        <Stat label="الرصيد النقدي" value={fmtEgp(portfolio.cash)} />
        <Stat label="غير محقق (صافي بعد الرسوم)" value={fmtEgp(st.unrealized)} color={signClass(st.unrealized)} />
        <Stat label="محقق (صافي بعد الرسوم)" value={fmtEgp(st.realized)} color={signClass(st.realized)} />
        <Stat label="العائد الصافي منذ البداية" value={fmtPct(st.netReturnPct)} color={signClass(st.netReturnPct)} sub={`رأس المال الأولي ${fmtEgp(portfolio.startCapital)}`} />
      </div>

      {conc.breaches.length > 0 && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-500/10 p-3 text-sm text-rose-200">
          <div className="mb-1 flex items-center gap-2 font-bold"><AlertTriangle size={16} /> تحذير تركز: تجاوز حد 30%</div>
          <ul className="list-disc ps-5">{conc.breaches.map((x) => <li key={x.kind + x.name}>{x.kind} <b className="num">{x.name}</b> يمثل <span className="num">{fmt(x.pct, 1)}%</span> من قيمة الأسهم</li>)}</ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="التوزيع حسب القطاع">
          {conc.bySector.length ? (
            <div className="h-64" dir="ltr"><ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie isAnimationActive={false} data={conc.bySector} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} paddingAngle={2} label={(e) => `${fmt(e.pct, 0)}%`}>
                  {conc.bySector.map((r, i) => <Cell key={r.name} fill={r.pct > 30 ? '#f43f5e' : COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: '#0b1220', border: '1px solid #26345a', borderRadius: 8 }} formatter={(v: number) => fmtEgp(v)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer></div>
          ) : <p className="text-sm text-slate-400">لا توجد مراكز مفتوحة.</p>}
        </Card>
        <Card title="المحفظة مقابل المؤشرات والبديل الآمن" right={
          <label className="flex items-center gap-2 text-xs text-slate-300">عائد البديل الآمن السنوي %
            <input type="number" className="input num !w-20" step="0.1" value={portfolio.riskFreeRate} onChange={(e) => setRiskFree(Number(e.target.value) || 0)} />
          </label>}>
          <div className="h-52" dir="ltr"><ResponsiveContainer width="100%" height="100%">
            <BarChart data={bench} margin={{ left: 0, right: 8 }}>
              <CartesianGrid stroke="#1a2540" strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} interval={0} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => `${v}%`} width={42} />
              <Tooltip contentStyle={{ background: '#0b1220', border: '1px solid #26345a', borderRadius: 8 }} formatter={(v: number) => [`${v}%`, 'العائد']} />
              <Bar dataKey="v" radius={3}>{bench.map((x, i) => <Cell key={x.name} fill={i === 0 ? '#10b981' : i === 3 ? '#f59e0b' : '#38bdf8'} />)}</Bar>
            </BarChart>
          </ResponsiveContainer></div>
          <p className={`mt-2 text-sm ${beating ? 'text-emerald-300' : 'text-amber-300'}`}>
            {beating ? 'مراكزك الحالية تتفوق على العائد الخالي من المخاطر خلال 30 يوما (قبل أي ضرائب).' : 'العائد الآمن يتفوق على مراكزك الحالية خلال 30 يوما: هل تستحق المخاطرة؟'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">مقياس تقريبي: يفترض الاحتفاظ بمراكزك الحالية 30 يوما بعد الرسوم، والمؤشرات = متوسط الأسهم المصنفة EGX30 / كل الأسهم المتاحة (آخر 30 يوم، من بيانات حقيقية).</p>
        </Card>
      </div>

      <Card title="المراكز المفتوحة" right={
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => { setB({ ticker: first.ticker, shares: 0, price: first.price, thesis: '', target: first.target, stop: first.stopLoss }); setErr(null); setBuyOpen(true); }}><Plus size={14} /> صفقة شراء جديدة</button>
          <button className="btn" onClick={() => exportRows(posRows(), 'open_positions', 'xlsx', 'Positions')}><FileSpreadsheet size={14} /> Excel</button>
          <button className="btn" onClick={() => exportRows(posRows(), 'open_positions', 'csv')}><Download size={14} /> CSV</button>
        </div>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead><tr><th>السهم</th><th>الأسهم</th><th>الدخول</th><th>الحالي</th><th>الهدف</th><th>الوقف</th><th>صافي P&L</th><th>سبب الدخول</th><th /></tr></thead>
            <tbody>
              {portfolio.positions.map((p) => {
                const px = priceOf(p.ticker);
                const pnl = p.shares * px * (1 - f) - p.shares * p.entry - p.entryFees;
                return (
                  <tr key={p.id} className="border-t border-ink-700/60">
                    <td><button className="font-bold text-sky-300 num" onClick={() => openStock(p.ticker)}>{p.ticker}</button></td>
                    <td><span className="num">{fmt(p.shares, 0)}</span></td><td><span className="num">{fmt(p.entry)}</span></td>
                    <td><span className="num">{fmt(px)}</span></td><td><span className="num">{fmt(p.target)}</span></td><td><span className="num">{fmt(p.stop)}</span></td>
                    <td className={`font-bold ${signClass(pnl)}`}><span className="num">{fmtEgp(pnl)}</span></td>
                    <td className="max-w-[260px] truncate text-xs text-slate-400" title={p.thesis}>{p.thesis}</td>
                    <td><button className="btn !py-1" onClick={() => { setClosing(p); setExit(px); setRefl('التزام بالخطة'); }}><XCircle size={13} /> إغلاق</button></td>
                  </tr>
                );
              })}
              {!portfolio.positions.length && <tr><td colSpan={9} className="py-6 text-center text-slate-400">لا توجد مراكز مفتوحة</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card title={<span className="flex items-center gap-1"><BookOpenCheck size={16} /> يوميات التداول (الصفقات المغلقة)</span>} right={
          <div className="flex gap-2">
            <button className="btn" onClick={() => exportRows(journalRows(), 'trade_journal', 'xlsx', 'Journal')}><FileSpreadsheet size={14} /> Excel</button>
            <button className="btn" onClick={() => exportRows(journalRows(), 'trade_journal', 'csv')}><Download size={14} /> CSV</button>
          </div>}>
          <div className="space-y-3">
            {portfolio.closed.map((c) => (
              <div key={c.id} className="rounded-lg border border-ink-600/60 bg-ink-900/50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num font-bold text-sky-300">{c.ticker}</span>
                  <Badge color={c.netPnl >= 0 ? 'emerald' : 'rose'}><span className="num">{fmtEgp(c.netPnl)}</span></Badge>
                  <Badge color={c.reflection === 'التزام بالخطة' ? 'emerald' : c.reflection === 'دخول عاطفي FOMO' ? 'rose' : 'amber'}>{c.reflection}</Badge>
                  <span className="ms-auto text-xs text-slate-500 num">{c.date} → {c.exitDate}</span>
                </div>
                <div className="mt-2 text-sm"><b className="text-slate-400">سبب الدخول الأصلي: </b>{c.thesis}</div>
                <div className="mt-1 text-xs text-slate-400">دخول <span className="num">{fmt(c.entry)}</span> | خروج <span className="num">{fmt(c.exit)}</span> | هدف <span className="num">{fmt(c.target)}</span> | وقف <span className="num">{fmt(c.stop)}</span></div>
              </div>
            ))}
            {!portfolio.closed.length && <p className="text-sm text-slate-400">لا توجد صفقات مغلقة بعد.</p>}
          </div>
        </Card>
        <Card title="إحصاءات السلوك" className="h-fit">
          <table className="w-full"><thead><tr><th>الوسم</th><th>العدد</th><th>الرابحة</th><th>صافي P&L</th></tr></thead>
            <tbody>{stats.map((r) => (
              <tr key={r.tag} className="border-t border-ink-700/60"><td className="text-xs">{r.tag}</td><td><span className="num">{r.n}</span></td><td><span className="num">{r.n ? `${fmt((r.wins / r.n) * 100, 0)}%` : '—'}</span></td><td className={signClass(r.pnl)}><span className="num">{fmt(r.pnl, 0)}</span></td></tr>
            ))}</tbody></table>
          <div className="mt-4"><Field label="إجمالي الرسوم ذهاب وعودة % (يؤثر على كل الحسابات)"><NumInput value={portfolio.feePct} step="0.01" min={0} onChange={(n) => setFee(Number.isFinite(n) && n >= 0 ? n : 0)} /></Field></div>
        </Card>
      </div>

      <Modal open={buyOpen} onClose={() => setBuyOpen(false)} title="تسجيل صفقة شراء (بوابة اليوميات الإلزامية)">
        <div className="grid gap-3">
          <Field label="السهم"><select className="input" value={b.ticker} onChange={(e) => { const s = stocks.find((x) => x.ticker === e.target.value)!; setB({ ...b, ticker: s.ticker, price: s.price, target: s.target, stop: s.stopLoss }); }}>{stocks.map((s) => <option key={s.ticker} value={s.ticker}>{s.ticker} - {s.nameAr}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="عدد الأسهم"><NumInput value={b.shares} step="1" min={0} onChange={(n) => setB({ ...b, shares: n })} /></Field>
            <Field label="سعر الدخول"><NumInput value={b.price} step="0.01" onChange={(n) => setB({ ...b, price: n })} /></Field>
          </div>
          <Field label="ليه داخل الصفقة؟ (مطلوب)"><textarea className={`input min-h-[70px] ${err && !b.thesis.trim() ? '!border-rose-500' : ''}`} value={b.thesis} onChange={(e) => setB({ ...b, thesis: e.target.value })} placeholder="اكتب سبب الدخول بوضوح" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="السعر المستهدف (مطلوب)"><NumInput value={b.target} step="0.01" onChange={(n) => setB({ ...b, target: n })} /></Field>
            <Field label="نقطة وقف الخسارة (مطلوب)"><NumInput value={b.stop} step="0.01" onChange={(n) => setB({ ...b, stop: n })} /></Field>
          </div>
          {buyPreview && <p className="text-xs text-slate-400">التكلفة شاملة الرسوم: <span className="num">{fmtEgp(buyPreview.total)}</span> | المتاح: <span className="num">{fmtEgp(portfolio.cash)}</span></p>}
          {err && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-sm text-rose-300" role="alert">{err}</p>}
          <button className="btn btn-primary" onClick={submitBuy}>تسجيل الصفقة</button>
        </div>
      </Modal>

      <Modal open={!!closing} onClose={() => setClosing(null)} title={`إغلاق صفقة ${closing?.ticker ?? ''}`}>
        {closing && (
          <div className="grid gap-3">
            <div className="rounded-lg border border-ink-600 bg-ink-900 p-3 text-sm"><b className="text-slate-400">سبب دخولك الأصلي: </b>{closing.thesis}</div>
            <Field label="سعر الخروج"><NumInput value={exit} step="0.01" onChange={setExit} /></Field>
            <div><span className="label">كيف تقيّم سلوكك في هذه الصفقة؟</span>
              <div className="grid grid-cols-2 gap-2">{REFLECTIONS.map((r) => <button key={r} className={`btn ${refl === r ? 'btn-primary' : ''}`} onClick={() => setRefl(r)}>{r}</button>)}</div>
            </div>
            <button className="btn btn-danger" onClick={submitClose}>تأكيد الإغلاق</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
