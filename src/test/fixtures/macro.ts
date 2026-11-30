import type { MacroEvent, Scenario3 } from '../../types';

const sc = (a: number, b: number, c: number, ia: string, ib: string, ic: string): Scenario3[] => [
  { name: 'السيناريو الأساسي', probability: a, egxImpact: ia },
  { name: 'السيناريو المتفائل', probability: b, egxImpact: ib },
  { name: 'السيناريو الحذر', probability: c, egxImpact: ic },
];

// SAMPLE macro events and probabilities (illustrative judgment, not a real forecast).
export const MACRO: MacroEvent[] = [
  {
    id: 'm1', category: 'الفيدرالي الأمريكي', title: 'الفيدرالي يلمّح إلى خفض تدريجي للفائدة في الربع القادم',
    timestamp: '2026-11-27 21:00', direction: 'positive',
    summary: 'خفض الفائدة الأمريكية يقلل ضغط الدولار ويحسن شهية المخاطرة في الأسواق الناشئة ومنها مصر.',
    sectors: ['بنوك', 'عقارات', 'خدمات مالية'], tickers: ['COMI', 'TMGH', 'HRHO', 'PHDC', 'MASR'],
    scenarios: sc(55, 25, 20, 'EGX30 من +1% إلى +3%', 'EGX30 من +4% إلى +6%', 'EGX30 من -2% إلى 0%'),
  },
  {
    id: 'm2', category: 'خام برنت', title: 'برنت يرتفع فوق 85 دولارا بسبب توترات الإمدادات',
    timestamp: '2026-11-28 09:30', direction: 'mixed',
    summary: 'ارتفاع النفط يفيد شركات الطاقة والتكرير ويضغط على تكلفة الشحن والمواد الخام لقطاعات أخرى.',
    sectors: ['طاقة وبتروكيماويات', 'أسمدة وكيماويات'], tickers: ['AMOC', 'SKPC', 'EKHO', 'ABUK', 'MFPC'],
    scenarios: sc(50, 20, 30, 'الطاقة +2% إلى +4%', 'الطاقة +5% إلى +8%', 'قطاعات المستهلك -1% إلى -3%'),
  },
  {
    id: 'm3', category: 'الذهب', title: 'الذهب قرب مستويات قياسية مع الطلب على الملاذ الآمن',
    timestamp: '2026-11-28 14:10', direction: 'mixed',
    summary: 'صعود الذهب يعكس حذرا عالميا، وقد يوجه سيولة محلية بعيدا عن الأسهم إلى المعدن.',
    sectors: ['سلع استهلاكية ونسيج', 'خدمات مالية'], tickers: ['EAST', 'ORWE', 'EFIH'],
    scenarios: sc(45, 15, 40, 'تأثير محدود على المؤشر', 'عودة سيولة للأسهم +2%', 'خروج سيولة -2% إلى -4%'),
  },
  {
    id: 'm4', category: 'التضخم العالمي', title: 'تباطؤ التضخم في أوروبا والولايات المتحدة أقل من المتوقع',
    timestamp: '2026-11-26 11:00', direction: 'positive',
    summary: 'تراجع التضخم يدعم سياسة نقدية أقل تشددا عالميا ويخفض تكلفة الاقتراض على الشركات المثقلة بالديون.',
    sectors: ['عقارات', 'خدمات مالية', 'صناعات وكهرباء'], tickers: ['VALU', 'ORAS', 'SWDY', 'HELI'],
    scenarios: sc(50, 30, 20, 'الأسهم الحساسة للفائدة +2%', 'الأسهم الحساسة +5%', 'تراجع محدود -1%'),
  },
  {
    id: 'm5', category: 'الدولار/الجنيه والعوائد السيادية', title: 'ارتفاع عوائد أذون الخزانة وضغط على سعر الصرف',
    timestamp: '2026-11-29 08:15', direction: 'negative',
    summary: 'ارتفاع العائد الخالي من المخاطر يرفع تكلفة الفرصة البديلة للأسهم، وضعف الجنيه يضغط على المستوردين.',
    sectors: ['سلع استهلاكية ونسيج', 'عقارات', 'أغذية ومشروبات'], tickers: ['GBCO', 'EFID', 'JUFO', 'EMFD', 'OCDI'],
    scenarios: sc(45, 15, 40, 'EGX30 من -1% إلى 0%', 'استقرار ثم ارتداد +2%', 'EGX30 من -3% إلى -6%'),
  },
  {
    id: 'm6', category: 'التكنولوجيا وأشباه الموصلات', title: 'طفرة الطلب العالمي على الرقائق ومراكز البيانات',
    timestamp: '2026-11-25 17:45', direction: 'positive',
    summary: 'توسع البنية التحتية الرقمية عالميا يدعم طلب الكابلات والاتصالات والمدفوعات الرقمية محليا.',
    sectors: ['اتصالات وتقنية', 'صناعات وكهرباء'], tickers: ['ETEL', 'FWRY', 'EFIH', 'SWDY'],
    scenarios: sc(55, 25, 20, 'التقنية +2% إلى +3%', 'التقنية +5% إلى +7%', 'جني أرباح -2%'),
  },
];
