import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RotateCcw } from 'lucide-react';
import { useApp } from '../store';
import { Badge, Card, Stat, TickerChip } from './ui';
import { DEFAULT_SCENARIO, runScenario } from '../engine/scenario';
import { fmt, fmtEgp, fmtPct, signClass } from '../utils/format';

function Slider({ label, value, min, max, step = 0.5, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (n: number) => void }) {
  return (
    <div>
      <div className="flex justify-between text-sm"><span className="font-semibold">{label}</span><span className="num font-bold text-emerald-300">{value > 0 ? '+' : ''}{value}{unit}</span></div>
      <input type="range" className="w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <div className="flex justify-between text-[10px] text-slate-500"><span className="num">{min}{unit}</span><span className="num">{max > 0 ? '+' : ''}{max}{unit}</span></div>
    </div>
  );
}

export default function ScenarioSim() {
  const { scenario, setScenario, stocks, portfolio, openStock } = useApp();
  const res = useMemo(() => runScenario(scenario, stocks, portfolio.positions), [scenario, stocks, portfolio.positions]);
  const top = res.stocks.slice(0, 5);
  const bottom = res.stocks.slice(-5).reverse();
  return (
    <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
      <Card title="صدمات الاقتصاد الكلي" className="h-fit">
        <div className="space-y-5">
          <Slider label="سعر فائدة البنك المركزي" value={scenario.rate} min={-5} max={5} step={0.25} unit=" نقطة" onChange={(n) => setScenario({ rate: n })} />
          <Slider label="سعر الدولار/الجنيه" value={scenario.fx} min={-15} max={25} step={0.5} unit="%" onChange={(n) => setScenario({ fx: n })} />
          <Slider label="سعر النفط" value={scenario.oil} min={-30} max={40} step={1} unit="%" onChange={(n) => setScenario({ oil: n })} />
          <Slider label="السيولة / معنويات السوق" value={scenario.liquidity} min={-100} max={100} step={5} unit="" onChange={(n) => setScenario({ liquidity: n })} />
        </div>
        <div className="mt-5 flex flex-col gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-ink-600 bg-ink-900 p-2 text-sm">
            <input type="checkbox" checked={scenario.applied} onChange={(e) => setScenario({ applied: e.target.checked })} className="h-4 w-4 accent-emerald-500" />
            تطبيق السيناريو على درجات الماسح (مكوّن الأخبار والمحفزات)
          </label>
          <button className="btn" onClick={() => setScenario({ ...DEFAULT_SCENARIO })}><RotateCcw size={14} /> تصفير الصدمات</button>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">معاملات حساسية القطاعات افتراضات تقديرية من عندنا وليست بيانات سوق ولا نتيجة انحدار إحصائي. اعتبر النتائج اتجاها عاما وليس تنبؤا دقيقا.</p>
      </Card>

      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="الأثر المتوقع على محفظتك (ج.م)" value={fmtEgp(res.portfolioImpactEgp)} color={signClass(res.portfolioImpactEgp)} />
          <Stat label="الأثر % على قيمة الأسهم" value={fmtPct(res.portfolioImpactPct, 2)} color={signClass(res.portfolioImpactPct)} />
        </div>
        <Card title="الأثر المتوقع على القطاعات %">
          <div className="h-72" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={res.sectors} layout="vertical" margin={{ left: 20, right: 16 }}>
                <CartesianGrid stroke="#1a2540" strokeDasharray="3 3" />
                <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
                <YAxis type="category" dataKey="sector" width={130} tick={{ fill: '#cbd5e1', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#0b1220', border: '1px solid #26345a', borderRadius: 8 }} formatter={(v: number) => [`${fmt(v, 2)}%`, 'الأثر']} />
                <Bar dataKey="impact" radius={3}>{res.sectors.map((s) => <Cell key={s.sector} fill={s.impact >= 0 ? '#10b981' : '#f43f5e'} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <div className="grid gap-4 md:grid-cols-2">
          {[['أكبر المستفيدين', top, 'emerald'], ['أكبر المتضررين', bottom, 'rose']].map(([title, list, c]) => (
            <Card key={title as string} title={title as string}>
              <ul className="space-y-2">
                {(list as typeof top).map((r) => (
                  <li key={r.ticker} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2"><TickerChip ticker={r.ticker} onClick={openStock} /><span className="max-w-[160px] truncate text-slate-300">{r.nameAr}</span></span>
                    <Badge color={c as string}><span className="num">{fmtPct(r.impact, 2)}</span></Badge>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
