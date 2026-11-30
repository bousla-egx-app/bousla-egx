# بوصلة السوق Pro (Bousla EGX Pro)

منصة عربية (RTL) لدعم قرار الاستثمار في البورصة المصرية: ماسح أسهم بدرجات شفافة، أخبار مرتبطة بكل سهم، أخبار عالمية بتوقعات احتمالية، حاسبة مخاطر، محفظة ويوميات تداول، محاكي سيناريوهات، ومساعد ذكي.

> **بيانات حقيقية فقط:** لا توجد أي أسعار أو أخبار أو أرقام مالية تجريبية في التطبيق. الأسعار من Yahoo Finance (مجانية ومتأخرة نحو 15 دقيقة، وقد تتأخر أو تغيب). من البيانات المالية يتوفر **مضاعف الربحية (P/E) فقط**؛ ROE والدين ونمو الإيرادات غير متاحة من المصدر المجاني فتظهر "غير متاح" ولا تدخل في الدرجة. ثلاثة أسهم (EKHO, ESRS, VALU) غير متوفرة لدى المصدر فلا تظهر. تصنيف القطاعات والأسماء العربية يدوي. الأداة تحليلية وليست نصيحة مالية مرخصة.

## التشغيل

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest (27 اختبارا)
npm run build      # فحص TypeScript + بناء الإنتاج في dist/
npm run build:single   # ملف HTML واحد في dist-single/index.html
```
يتطلب Node 18+ (تم الاختبار على Node 22).

## الهيكل
```
src/
  data/        قائمة القطاعات فقط. لا بيانات تجريبية (عينات الاختبار في test/fixtures)
  engine/      scoring.ts (الدرجات) · risk.ts (المخاطر والتركز) · scenario.ts · market.ts (استيراد أسعار يدوي)
  services/    apiService.ts (الخادم) · chatEngine.ts · llmService.ts
  components/  واجهات الوحدات السبع
  utils/       التنسيق + استيراد/تصدير CSV/Excel
  test/        اختبارات Vitest
```

## نموذج الدرجات (0-100)
مالي 35% (P/E، نمو الإيرادات، الدين/الملكية، ROE؛ يُقسَّم الوزن حسب المتاح فقط، ولا يتوفر حاليا إلا P/E فيكون وزنه نحو 10% من الدرجة الكلية) + فني وسيولة 35% (RSI، المتوسطات، حجم التداول، الدعم/المقاومة) + أخبار ومحفزات 30% (50 محايد، كل نقطة أثر = 2.5 درجة).
الإشارات: 75+ فرصة قوية · 55-74 مراقبة · 40-54 حذر · أقل من 40 خروج / تجنب.
تحذير الشراء العاطفي: ارتفاع يومي > 9% أو RSI > 72. تُعاد الدرجات فورا عند تغير الأسعار أو الأخبار أو تطبيق السيناريو.
حقل المؤشر (EGX30/EGX70/EGX100) يمثل شريحة السهم في البيانات التجريبية، والفلتر يطابق هذا الحقل حرفيا.

## استيراد CSV / Excel
أعمدة الملف (الصف الأول عناوين، بالإنجليزية):

| العمود | مطلوب | مثال |
|---|---|---|
| `ticker` | نعم | `COMI` |
| `price` | نعم | `93.10` |
| `changePercent` | لا | `0.76` |
| `volume` | لا | `3100000` |

زر "تحميل نموذج CSV" يعطيك ملفا جاهزا. الرموز غير المعروفة تُتجاهل وتُعرض في رسالة.

## ربط بيانات حقيقية لاحقا
كل البيانات والـ AI خلف `src/services/`. انسخ `.env.example` إلى `.env` واضبط:
- `VITE_MARKET_API_URL` / `VITE_MARKET_API_KEY`: يتوقع `GET {url}/quotes` يرجع `[{ticker, price, changePercent, volume}]` (عدّل التحويل داخل `httpMarket` في `marketService.ts`). زر "تحديث من المصدر" في الهيدر يستدعيه.
- `VITE_NEWS_API_URL`: `GET /stock-news` و`GET /macro` بنفس أشكال `NewsItem` و`MacroEvent` في `src/types`.
- الأساسيات (P/E، ROE...) ما زالت من `getSnapshot()` التجريبية: استبدلها بـ endpoint من مزودك (علامات TODO في الملف).
- المساعد: يعمل محليا بدون مفتاح. من أيقونة الإعدادات يمكن إدخال مفتاح OpenAI-compatible أو Gemini (يُحفظ في localStorage فقط). ملاحظة أمان: المفتاح في المتصفح مناسب للاستخدام الشخصي فقط؛ للإنتاج مرّر الطلبات عبر خادم وسيط.

## ملاحظات
- الحفظ تلقائي في `localStorage`، وزر "إعادة ضبط البيانات الافتراضية" يمسحه.
- الرسوم تُقسم بالتساوي بين الشراء والبيع (نصف النسبة لكل جانب).
- خط Cairo يُحمَّل من Google Fonts (يتطلب إنترنت، وإلا يُستخدم خط النظام).


---

# Phase 2: Backend and live data (`/backend`)

A small Python (FastAPI + SQLite) service that fetches EGX prices, computes real indicators, collects news and global macro data, and feeds the React app. The React app still works without it (it falls back to the Phase 1 local data and shows "وضع البيانات المحلية").

## Run it (two terminals)

Backend (Python 3.10+):

```bash
cd backend
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                    # optional, defaults work with no keys
uvicorn app.main:app --reload                           # http://localhost:8000  (docs at /docs)
```

Frontend:

```bash
cp .env.example .env     # VITE_API_BASE_URL=http://localhost:8000
npm install
npm run dev              # http://localhost:5173
```

On startup the backend runs one sync in the background (about 10 to 20 seconds), then the scheduler takes over (Africa/Cairo time): prices every `SYNC_INTERVAL_MINUTES` (default 15) Sunday to Thursday 10:00 to 14:45, a final sync at 15:15, news and macro every 30 minutes. The "تحديث السوق الآن" button calls `POST /api/sync/now` (once per 60 seconds).

Tests: `cd backend && python -m pytest` and `npm test`.

## What is real and what is not

- **Real (from Yahoo Finance, free, delayed, no key):** price, daily change, volume and 60 days of OHLCV for EGX tickers (`COMI.CA` style). RSI(14), MA20, MA50, 20-day average volume, volume spike ratio, support and resistance are computed from that history. Global benchmarks: Brent, gold, USD/EGP, US 10Y, S&P 500.
- **Heuristic:** target price and stop loss are derived from the computed resistance and support (same rule family as Phase 1). They are not analyst targets.
- **Still sample data:** P/E, revenue growth, debt/equity, ROE, the "next event" label and date, Arabic names and sectors. Yahoo has no reliable fundamentals for EGX. These come from `backend/app/universe.py` and the response marks them `fundamentalsSource: "sample"`.
- **Tickers Yahoo does not have** (at last check EKHO, ESRS, VALU) keep their Phase 1 sample row and show a "تجريبي" badge. If a live ticker fails later, the last saved record is served and shows "محفوظ".
- **News:** RSS headlines are matched to tickers by code or company name, and scored by a local Arabic/English lexicon. This is keyword scoring, not understanding, so some matches are wrong (for example a news item about the Abu Qir metro matched ABUK). Check important items yourself. Macro tagging (oil, rates and dollar, gold, inflation, tech to sectors and tickers) is a fixed keyword table in `engine/linker.py`.
- **Manual disclosures:** paste EGX disclosure text in the stock drawer and press "تحليل وحفظ تلقائياً". It is stored in SQLite (`backend/bousla.db`).

## Optional LLM (server side)

Set `LLM_PROVIDER` (`openai` or `gemini`), `LLM_API_KEY`, `LLM_MODEL` in `backend/.env`. Then the chat uses `POST /api/chat` (the key never reaches the browser) and disclosure analysis uses the model with strict JSON validation. Any error falls back to the local engine. Not tested with a real key.

## Plug in a paid real-time EGX feed later

1. Implement `MarketDataProvider.fetch_histories` in `backend/app/providers/market_data.py` (there is a stub, `CustomFeedProvider`, with the expected JSON shape in its docstring).
2. Set `MARKET_PROVIDER=custom`, `CUSTOM_MARKET_API_URL`, `CUSTOM_MARKET_API_KEY` in `backend/.env`.
Nothing else changes: indicators, API and the frontend read from the same database.

## API

`GET /api/health` · `GET /api/stocks?index=&sector=&search=` · `GET /api/stocks/{ticker}` · `POST /api/disclosures/analyze` · `GET /api/macro` · `POST /api/sync/now` · `POST /api/chat`

Security note: the backend has no login. Run it on your own machine. If you expose it on the internet, add authentication first.


## رابط واحد على الإنترنت (بدون كلمة مرور)
`Dockerfile` يبني الواجهة ويقدّمها من FastAPI مع الـ API على نفس العنوان. أي شخص معه الرابط يفتح التطبيق. طلبات POST محدودة بـ 20 في الدقيقة لكل عنوان IP.
```bash
docker build -t bousla . && docker run -p 7860:7860 bousla     # http://localhost:7860
```
على الخطة المجانية لأي استضافة: الخدمة تنام بعد فترة خمول (أول فتح بعدها يأخذ نحو دقيقة)، وقاعدة SQLite تُمسح عند إعادة التشغيل فتُعاد تعبئتها من المصدر تلقائيا، أما المحفظة واليوميات فمحفوظة في متصفحك أنت (localStorage) وليست على الخادم.
