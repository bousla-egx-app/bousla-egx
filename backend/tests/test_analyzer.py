from app.engine.disclosure_analyzer import analyze, analyze_local, parse_llm_json
from app.engine.linker import match_tickers, tag_macro


def test_positive_disclosure_with_arabic_digits():
    a = analyze_local("إفصاح", "ارتفاع صافي الربح بنسبة ٣١٪ وتوزيع كوبون نقدي على المساهمين")
    assert a.direction == "إيجابي" and 5 <= a.impact <= 15
    assert "31%" in a.key_metric
    assert a.valuation_impact


def test_negative_disclosure():
    a = analyze_local("وقف التداول على السهم", "الشركة سجلت خسائر بقيمة 180 مليون جنيه وارتفاع المديونية")
    assert a.direction == "سلبي" and a.impact <= -7
    assert "180 مليون" in a.key_metric


def test_neutral_and_clamped():
    assert analyze_local("اجتماع مجلس الإدارة الأسبوع المقبل").direction == "محايد"
    assert analyze_local("إفلاس وشطب وخسائر وتعثر ووقف التداول").impact == -15


def test_llm_valid_json_is_used_and_invalid_falls_back():
    class Good:
        def complete(self, *a, **k):
            return 'x {"direction":"إيجابي","keyMetric":"أرباح +20%","valuationImpact":"جيد","impact":9} y'

    class Bad:
        def complete(self, *a, **k):
            return '{"direction":"bullish","keyMetric":"a","valuationImpact":"b","impact":99}'

    class Boom:
        def complete(self, *a, **k):
            raise RuntimeError("down")

    assert analyze("عنوان", "نمو الأرباح", Good()).mode == "llm"
    assert analyze("عنوان", "نمو الأرباح", Bad()).mode == "local"
    assert analyze("عنوان", "نمو الأرباح", Boom()).mode == "local"
    assert parse_llm_json('{"direction":"محايد","keyMetric":"-","valuationImpact":"x","impact":0}').impact == 0


def test_ticker_linking_and_macro_tags():
    assert match_tickers("البنك التجاري الدولي يعلن نتائج") == ["COMI"]
    assert "TMGH" in match_tickers("طلعت مصطفى تطلق مشروعا") and "FWRY" in match_tickers("Fawry results")
    assert match_tickers("nothing relevant here") == []
    keys = [r["key"] for r in tag_macro("Brent crude jumps as OPEC cuts; Fed holds rates")]
    assert "oil" in keys and "fx_rates" in keys
