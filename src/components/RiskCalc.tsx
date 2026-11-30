import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Send } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../store';
import { Card, Field, NumInput, Stat } from './ui';
import { sizePosition, trailingStop } from '../engine/risk';
import { fmt, fmtEgp, fmtPct, signClass } from '../utils/format';

export default function RiskCalc({ onSend }: { onSend: () => void }) {
  const { stocks, portfolio, tradeDraft, setTradeDraft } = useApp();
  const first = stocks[0] ?? { ticker: '', price: 0, stopLoss: 0, target: 0 };
  const [ticker, setTicker] = useState(tradeDraft?.ticker ?? first.ticker);
  const [capital, setCapital] = useState(portfolio.cash > 0 ? Math.round(portfolio.cash) : 100000);
  const [riskPct, setRiskPct] = useState(1.5);
  const [entry, setEntry] = useState(tradeDraft?.entry ?? first.price);
  const [stop, setStop] = useState(tradeDraft?.stop ?? first.stopLoss);
  const [target, setTarget] = useState(tradeDraft?.target ?? first.target);
  const [fees, setFees] = useState(portfolio.feePct);
  const [peak, setPeak] = useState(0);
  const [trail, setTrail] = useState(8);

  const pick = (t: string) => {
    const s = stocks.find((x) => x.ticker === t);
    if (!s) return;
    setTicker(t); setEntry(s.price); setStop(s.stopLoss); setTarget(s.target); setPeak(s.target);
  };
  useEffect(() => { if (tradeDraft) { pick(tradeDraft.ticker); setTradeDraft(null); } /* eslint-disable-next-line */ }, []);
  useEffect(() => { if (!peak) setPeak(target); }, [peak, target]);

  const r = useMemo(() => sizePosition({ capital, riskPct, entry, stop, target, feesPct: fees }), [capital, riskPct, entry, stop, target, fees]);
  const tr = useMemo(() => trailingStop(entry, peak || target, trail, r.shares, fees), [entry, peak, target, trail, r.shares, fees]);
  const chart = useMemo(() => {
    const top = peak || target;
    return Array.from({ length: 21 }, (_, i) => {
      const p = entry * 0.9 + ((top * 1.1 - entry * 0.9) * i) / 20;
      const st = Math.max(0, Math.min(p, top) * (1 - trail / 100));
      return { p: Number(p.toFixed(2)), stop: Number(st.toFixed(2)) };
    });
  }, [entry, peak, target, trail]);

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="حاسبة حجم الصفقة (Risk Gate)">
        <div className="grid grid-cols-2 gap-3">
          <Field label="السهم"><select className="input" value={ticker} onChange={(e) => pick(e.target.value)}>{stocks.map((s) => <option key={s.ticker} value={s.ticker}>{s.ticker} - {s.nameAr}</option>)}</select></Field>
          <Field label="رأس المال (ج.م)"><NumInput value={capital} onChange={setCapital} /></Field>
          <Field label="نسبة المخاطرة للصفقة %" hint={riskPct > 2 ? <span className="text-amber-400">أعلى من 2% من رأس المال</span> : 'الافتراضي 1.5%'}>
            <NumInput value={riskPct} onChange={setRiskPct} step="0.1" className={riskPct > 2 ? '!border-amber-500' : ''} />
          </Field>
          <Field label="إجمالي الرسوم ذهاب وعودة %" hint="سمسرة + مقاصة + رقابة"><NumInput value={fees} onChange={setFees} step="0.01" /></Field>
          <Field label="سعر الدخول"><NumInput value={entry} onChange={setEntry} step="0.01" /></Field>
          <Field label="وقف الخسارة"><NumInput value={stop} onChange={setStop} step="0.01" /></Field>
          <Field label="السعر المستهدف"><NumInput value={target} onChange={setTarget} step="0.01" /></Field>
        </div>
        {r.warnings.map((w) => <div key={w} className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-sm text-amber-200"><AlertTriangle size={15} />{w}</div>)}
        {r.valid && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="أقصى عدد أسهم آمن" value={fmt(r.shares, 0)} />
              <Stat label="تكلفة المركز" value={fmtEgp(r.cost)} sub={`${fmt(r.costPctOfCapital, 1)}% من رأس المال`} />
              <Stat label="سعر التعادل بعد الرسوم" value={fmt(r.breakeven, 3)} />
              <Stat label="صافي الربح عند الهدف" value={fmtEgp(r.netProfitAtTarget)} color="text-emerald-400" />
              <Stat label="صافي الخسارة عند الوقف" value={fmtEgp(-r.netLossAtStop)} color="text-rose-400" />
              <Stat label="R:R الصافي" value={`${fmt(r.rr, 2)} : 1`} color={r.rr < 1.5 ? 'text-amber-400' : 'text-emerald-400'} />
            </div>
            <button className="btn btn-primary mt-4 w-full" disabled={r.shares < 1} onClick={() => { setTradeDraft({ ticker, shares: r.shares, entry, target, stop }); onSend(); }}>
              <Send size={14} /> إرسال الصفقة ليوميات التداول
            </button>
          </>
        )}
      </Card>

      <Card title="محاكي وقف الخسارة المتحرك">
        <div className="grid gap-3">
          <Field label={`أعلى سعر متوقع: ${fmt(peak || target, 2)}`}>
            <input type="range" className="w-full" min={entry} max={Math.max(entry * 1.6, target * 1.2)} step={Math.max(0.01, entry / 500)} value={peak || target} onChange={(e) => setPeak(Number(e.target.value))} />
          </Field>
          <Field label={`نسبة الوقف المتحرك: ${trail}%`}>
            <input type="range" className="w-full" min={5} max={15} step={0.5} value={trail} onChange={(e) => setTrail(Number(e.target.value))} />
          </Field>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Stat label="مستوى الوقف الجديد" value={fmt(tr.stopLevel, 2)} />
          <Stat label="الربح الصافي المثبت" value={fmtEgp(tr.lockedNetProfit)} color={signClass(tr.lockedNetProfit)} sub={`${fmtPct(tr.lockedNetPct, 1)} على التكلفة (بعد الرسوم، ${fmt(r.shares, 0)} سهم)`} />
        </div>
        <p className={`mt-2 text-sm ${tr.stopAboveEntry ? 'text-emerald-300' : 'text-amber-300'}`}>
          {tr.stopAboveEntry ? 'الوقف الآن فوق سعر الدخول: الصفقة محمية من الخسارة (قبل الانزلاق السعري).' : 'الوقف ما زال تحت سعر الدخول: ارفع القمة المتوقعة أو قلل نسبة الوقف لتثبيت ربح.'}
        </p>
        <div className="mt-3 h-60" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#1a2540" strokeDasharray="3 3" />
              <XAxis dataKey="p" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => fmt(v, 0)} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => fmt(v, 0)} width={44} />
              <Tooltip contentStyle={{ background: '#0b1220', border: '1px solid #26345a', borderRadius: 8 }} formatter={(v: number, n) => [fmt(v), n === 'stop' ? 'الوقف المتحرك' : 'السعر']} />
              <ReferenceLine y={entry} stroke="#38bdf8" strokeDasharray="4 4" label={{ value: 'الدخول', fill: '#38bdf8', fontSize: 11 }} />
              <Area type="monotone" dataKey="p" stroke="#64748b" fill="none" strokeDasharray="3 3" />
              <Area type="stepAfter" dataKey="stop" stroke="#f43f5e" fill="#f43f5e22" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
