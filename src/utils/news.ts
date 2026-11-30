export function pointsFor(impact: number, keyFigure: string) {
  const dir = impact > 0 ? 'اتجاه إيجابي للسهم' : impact < 0 ? 'اتجاه سلبي للسهم' : 'اتجاه محايد';
  const abs = Math.abs(impact);
  const val = impact > 0
    ? abs >= 7 ? 'يدعم رفع التقييم العادل بشكل ملحوظ' : 'يدعم التقييم بشكل محدود'
    : impact < 0
      ? abs >= 7 ? 'يضغط على التقييم ويستدعي مراجعة السعر المستهدف' : 'ضغط محدود على التقييم'
      : 'لا أثر مباشر على التقييم';
  return { direction: dir, keyFigure, valuation: val };
}
