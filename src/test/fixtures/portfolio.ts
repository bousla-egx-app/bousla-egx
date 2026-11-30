import type { ClosedTrade, Portfolio, Position } from '../../types';

const FEE = 0.45;
const half = FEE / 100 / 2;

const open = (id: string, ticker: string, shares: number, entry: number, target: number, stop: number, thesis: string, date: string): Position => ({
  id, ticker, shares, entry, target, stop, thesis, date, entryFees: shares * entry * half,
});

const closedRaw = (p: Position, exit: number, exitDate: string, reflection: ClosedTrade['reflection']): ClosedTrade => {
  const exitFees = p.shares * exit * half;
  return { ...p, exit, exitDate, exitFees, reflection, netPnl: p.shares * exit - exitFees - p.shares * p.entry - p.entryFees };
};

export function defaultPortfolio(): Portfolio {
  const positions: Position[] = [
    open('p1', 'COMI', 1500, 88, 105, 82, 'أرباح قوية وعائد على حقوق الملكية فوق 30% مع تقييم رخيص', '2026-10-20'),
    open('p2', 'TMGH', 2500, 58, 72, 54, 'مبيعات تعاقدية قوية ومخزون أراضٍ كبير', '2026-10-27'),
    open('p3', 'SWDY', 3000, 60, 76, 56, 'اتفاقيات تصدير وتوسع في الكابلات', '2026-11-03'),
    open('p4', 'ETEL', 1500, 40, 50, 37, 'تدفقات نقدية مستقرة وتوزيعات', '2026-11-10'),
    open('p5', 'PHDC', 8000, 8, 10.5, 7.4, 'إطلاقات جديدة وتقييم أقل من القيمة الدفترية', '2026-11-12'),
  ];
  const c1 = closedRaw(open('c1', 'EFID', 4000, 19.2, 24, 17.8, 'قصة نمو في الأغذية', '2026-09-28'), 21.4, '2026-11-05', 'التزام بالخطة');
  const c2 = closedRaw(open('c2', 'ABUK', 1200, 62, 70, 57, 'أسعار الأسمدة صاعدة', '2026-10-05'), 57.5, '2026-11-14', 'صبر على الخسارة');
  const c3 = closedRaw(open('c3', 'FWRY', 6000, 14.1, 18, 13, 'اتجاه صاعد بعد النتائج', '2026-10-15'), 15.0, '2026-10-28', 'بيع مبكر');
  const closed = [c1, c2, c3];
  const startCapital = 750000;
  const cash = startCapital - positions.reduce((a, p) => a + p.shares * p.entry + p.entryFees, 0) + closed.reduce((a, c) => a + c.netPnl, 0);
  return { startCapital, cash, positions, closed, riskFreeRate: 23.5, feePct: FEE };
}
