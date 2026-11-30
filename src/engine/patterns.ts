import type { Bar } from '../types';

export interface Pattern { i: number; date: string; name: string; kind: 'bull' | 'bear' | 'neutral'; note: string }

const body = (b: Bar) => Math.abs(b.close - b.open);
const range = (b: Bar) => b.high - b.low;
const upper = (b: Bar) => b.high - Math.max(b.open, b.close);
const lower = (b: Bar) => Math.min(b.open, b.close) - b.low;
const bull = (b: Bar) => b.close > b.open;
const bear = (b: Bar) => b.close < b.open;

/** Classic single and multi-candle patterns, with a trend check so a hammer only counts after a decline. */
export function detectPatterns(bars: Bar[]): Pattern[] {
  const out: Pattern[] = [];
  const trend = (i: number, n = 5) => (i >= n ? bars[i - 1].close / bars[i - n].close - 1 : 0);
  for (let i = 2; i < bars.length; i++) {
    const b = bars[i], p = bars[i - 1], pp = bars[i - 2];
    const r = range(b);
    if (!(r > 0)) continue;
    const t = trend(i);
    const push = (name: string, kind: Pattern['kind'], note: string) => out.push({ i, date: b.date, name, kind, note });
    // Engulfing
    if (bear(p) && bull(b) && b.open <= p.close && b.close >= p.open && body(b) > body(p) && t < -0.02)
      push('ابتلاع صاعد', 'bull', 'شمعة صاعدة تبتلع هابطة بعد نزول: احتمال انعكاس للأعلى');
    else if (bull(p) && bear(b) && b.open >= p.close && b.close <= p.open && body(b) > body(p) && t > 0.02)
      push('ابتلاع هابط', 'bear', 'شمعة هابطة تبتلع صاعدة بعد صعود: احتمال انعكاس للأسفل');
    // Hammer / hanging man / shooting star / inverted hammer
    else if (body(b) > 0 && lower(b) >= 2 * body(b) && upper(b) <= body(b) * 0.5 && body(b) / r > 0.1) {
      if (t < -0.03) push('مطرقة', 'bull', 'ذيل سفلي طويل بعد نزول: رفض للأسعار المنخفضة');
      else if (t > 0.03) push('رجل مشنوق', 'bear', 'ذيل سفلي طويل بعد صعود: تحذير من ضعف الصعود');
    } else if (body(b) > 0 && upper(b) >= 2 * body(b) && lower(b) <= body(b) * 0.5 && body(b) / r > 0.1) {
      if (t > 0.03) push('نجمة الشهاب', 'bear', 'ذيل علوي طويل بعد صعود: رفض للأسعار المرتفعة');
      else if (t < -0.03) push('مطرقة مقلوبة', 'bull', 'ذيل علوي طويل بعد نزول: محاولة صعود');
    }
    // Doji
    else if (body(b) / r < 0.1 && r / b.close > 0.01) push('دوجي', 'neutral', 'إغلاق قرب الافتتاح: تردد في السوق');
    // Morning / evening star
    if (bear(pp) && body(p) < body(pp) * 0.5 && bull(b) && b.close > (pp.open + pp.close) / 2 && t < -0.02)
      push('نجمة الصباح', 'bull', 'ثلاث شموع: انعكاس صاعد محتمل بعد نزول');
    if (bull(pp) && body(p) < body(pp) * 0.5 && bear(b) && b.close < (pp.open + pp.close) / 2 && t > 0.02)
      push('نجمة المساء', 'bear', 'ثلاث شموع: انعكاس هابط محتمل بعد صعود');
  }
  return out;
}
