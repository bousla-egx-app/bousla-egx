from app.db.models import StockCache
from app.db.session import session_scope
from app import sync
from tests.conftest import FakeProvider, make_bars


def test_health_before_any_sync(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    j = r.json()
    assert j["status"] == "ok" and j["db"] == "ok" and j["liveTickers"] == 0 and j["totalTickers"] == 32
    assert client.get("/api/stocks").json() == []


def test_sync_then_stocks_shape_and_filters(client, fake):
    fake(FakeProvider(bars={"COMI": make_bars(), "TMGH": make_bars(start=50)}))
    sync.sync_prices(FakeProvider(bars={"COMI": make_bars(), "TMGH": make_bars(start=50)}))
    j = client.get("/api/health").json()
    assert j["liveTickers"] == 2 and j["unavailableTickers"] == 30 and j["lastPriceSync"]
    stocks = client.get("/api/stocks").json()
    assert {s["ticker"] for s in stocks} == {"COMI", "TMGH"}
    s = [x for x in stocks if x["ticker"] == "COMI"][0]
    for k in ("price", "prevClose", "changePct", "volume", "avgVolume20", "rsi", "ma20", "ma50", "support", "resistance", "target", "stopLoss", "history", "nameAr", "sector", "index"):
        assert k in s
    assert len(s["history"]) == 30 and s["dataSource"] == "live"
    assert [x["ticker"] for x in client.get("/api/stocks?search=tmgh").json()] == ["TMGH"]
    assert client.get("/api/stocks?index=EGX70").json() == []
    d = client.get("/api/stocks/COMI").json()
    assert len(d["bars"]) == 60
    assert client.get("/api/stocks/ZZZZ").status_code == 404


def test_provider_failure_falls_back_to_cache(client):
    sync.sync_prices(FakeProvider(bars={"COMI": make_bars()}))
    price = client.get("/api/stocks/COMI").json()["price"]
    out = sync.sync_prices(FakeProvider(boom=True))  # must not raise
    assert out["live"] == 0 and out["fallback"] == 32
    d = client.get("/api/stocks/COMI").json()
    assert d["price"] == price and d["dataSource"] == "cached"
    h = client.get("/api/health").json()
    assert h["cachedTickers"] == 1 and h["liveTickers"] == 0
    assert any(s["fail"] >= 1 for s in h["sources"])


def test_incomplete_ticker_keeps_old_record(client):
    sync.sync_prices(FakeProvider(bars={"COMI": make_bars()}))
    sync.sync_prices(FakeProvider(bars={"TMGH": make_bars()}, errors={"COMI": "incomplete data (3 bars)"}))
    assert client.get("/api/stocks/COMI").json()["dataSource"] == "cached"
    assert client.get("/api/stocks/TMGH").json()["dataSource"] == "live"


def test_disclosure_analyze_persists_and_attaches_to_stock(client):
    sync.sync_prices(FakeProvider(bars={"COMI": make_bars()}))
    r = client.post("/api/disclosures/analyze", json={"ticker": "comi", "title": "نتائج الأعمال", "rawText": "ارتفاع صافي الربح بنسبة 31% وتوزيع كوبون", "source": "إفصاح البورصة"})
    assert r.status_code == 200
    j = r.json()
    assert j["ticker"] == "COMI" and j["impact"] > 0 and j["kind"] == "إفصاح"
    assert j["points"]["direction"] == "إيجابي" and "31%" in j["analysis"]["keyMetric"]
    assert [n["title"] for n in client.get("/api/stocks/COMI").json()["news"]] == ["نتائج الأعمال"]
    assert client.post("/api/disclosures/analyze", json={"ticker": "NOPE", "title": "x"}).status_code == 422
    assert client.post("/api/disclosures/analyze", json={"ticker": "COMI"}).status_code == 422


def test_sync_now_rate_limit_and_chat_and_macro(client, fake, monkeypatch):
    from app import deps
    from app.providers.news_provider import RssNewsProvider
    fake(FakeProvider(bars={"COMI": make_bars()}))
    class M:
        name = "fake-macro"
        def fetch(self): return [{"key": "brent", "symbol": "BZ=F", "nameAr": "خام برنت", "price": 90.0, "changePct": 1.2, "asOf": "2026-11-26"}], ""
    monkeypatch.setattr(deps, "get_macro_provider", lambda: M())
    monkeypatch.setattr(deps, "get_news_provider", lambda: RssNewsProvider(fetcher=lambda u: b"<rss version='2.0'><channel><title>t</title><item><title>Brent crude rises on OPEC cut</title><link>http://x/1</link></item></channel></rss>"))
    r1 = client.post("/api/sync/now")
    assert r1.status_code == 200 and r1.json()["prices"]["live"] == 1
    r2 = client.post("/api/sync/now")
    assert r2.status_code == 429 and r2.json()["retryAfterSeconds"] > 0
    m = client.get("/api/macro").json()
    assert m["benchmarks"][0]["key"] == "brent" and any(e["category"] == "خام برنت" and "ABUK" in e["tickers"] for e in m["events"])
    c = client.post("/api/chat", json={"message": "hi", "contextSnapshot": {}}).json()
    assert c["mode"] == "local" and c["reply"] is None


def test_scheduler_uses_cairo_and_market_hours():
    from app.config import Settings
    from app.scheduler import build_scheduler, intraday_minutes
    assert intraday_minutes(15) == {10: [0, 15, 30, 45], 11: [0, 15, 30, 45], 12: [0, 15, 30, 45], 13: [0, 15, 30, 45], 14: [0, 15, 30, 45]}
    sch = build_scheduler(Settings())
    assert str(sch.timezone) == "Africa/Cairo"
    ids = {j.id for j in sch.get_jobs()}
    assert {"post-close", "news-macro", "intraday-10", "intraday-14"} <= ids


def test_no_invented_fundamentals_and_pe_comes_from_provider(client):
    from app import sync
    sync.sync_prices(FakeProvider(bars={"COMI": make_bars()}))
    d = client.get("/api/stocks/COMI").json()
    assert d["pe"] is None and d["roe"] is None and d["revenueGrowth"] is None and d["debtToEquity"] is None
    assert d["eventLabel"] is None and d["fundamentalsSource"] == "none"

    class FP:
        name = "fake-fund"
        def fetch(self, tickers): return {"COMI": {"pe": 4.1, "marketCap": 1e9, "longName": "x"}}, {}
    sync.sync_fundamentals(FP())
    d = client.get("/api/stocks/COMI").json()
    assert d["pe"] == 4.1 and d["marketCap"] == 1e9
    assert client.get("/api/stocks").json()[0]["pe"] == 4.1


def test_rate_limit_and_static(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from app.config import get_settings
    (tmp_path / "index.html").write_text("<html>app</html>")
    (tmp_path / "a.js").write_text("x")
    monkeypatch.setenv("STATIC_DIR", str(tmp_path))
    monkeypatch.setenv("WRITE_RATE_LIMIT_PER_MINUTE", "3")
    monkeypatch.setenv("ENABLE_SCHEDULER", "false")
    monkeypatch.setenv("SYNC_ON_STARTUP", "false")
    get_settings.cache_clear()
    from app.main import create_app
    c = TestClient(create_app())
    assert c.get("/").text == "<html>app</html>"
    assert c.get("/a.js").text == "x"
    assert c.get("/some/route").text == "<html>app</html>"
    assert c.get("/api/nope").status_code == 404
    codes = [c.post("/api/disclosures/analyze", json={}).status_code for _ in range(5)]
    assert codes[-1] == 429 and 429 not in codes[:3]
    get_settings.cache_clear()


def test_correlation_matrix(client, fake):
    prov = FakeProvider(bars={"COMI": make_bars(), "TMGH": make_bars(start=50)})
    fake(prov)
    sync.sync_prices(prov)
    j = client.get("/api/analytics/correlation?days=60").json()
    assert set(j["tickers"]) == {"COMI", "TMGH"}
    n = len(j["tickers"])
    assert len(j["matrix"]) == n and all(len(r) == n for r in j["matrix"])
    assert j["matrix"][0][0] == 1.0
    assert j["matrix"][0][1] == j["matrix"][1][0]
    assert client.get("/api/analytics/correlation?tickers=NOPE").json()["tickers"] == []


def test_access_gate(monkeypatch):
    from fastapi.testclient import TestClient
    from app.config import get_settings
    from app.main import create_app
    monkeypatch.setenv("ACCESS_CODE", "s3cret")
    get_settings.cache_clear()
    try:
        c = TestClient(create_app())
        assert c.get("/api/health").status_code == 200
        assert c.get("/api/stocks").status_code == 401
        assert c.get("/api/market/all").status_code == 401
        assert c.get("/api/auth/check").json() == {"required": True, "ok": False}
        h = {"X-Access-Code": "s3cret"}
        assert c.get("/api/auth/check", headers=h).json() == {"required": True, "ok": True}
        assert c.get("/api/stocks", headers=h).status_code == 200
        assert c.get("/api/stocks", headers={"X-Access-Code": "nope"}).status_code == 401
    finally:
        monkeypatch.delenv("ACCESS_CODE")
        get_settings.cache_clear()


def test_full_market_coverage_lists_and_reports_missing(client):
    from app.db.models import MarketRow
    from app.engine.indicators import compute_indicators
    bars = make_bars()
    with session_scope() as s:
        s.add(MarketRow(ticker="ZZZZ", name="شركة اختبار", price=10.0, change_pct=1.0, market_cap=5e9))
        s.add(MarketRow(ticker="NOPE", name="بلا بيانات", price=5.0, change_pct=0.0))
        s.add(StockCache(ticker="ZZZZ", bars=bars, price=bars[-1]["close"], prev_close=bars[-2]["close"], change_pct=0.5,
                         volume=1000, indicators=compute_indicators(bars), source="on-demand", last_bar_date=bars[-1]["date"]))
    stocks = {x["ticker"]: x for x in client.get("/api/stocks").json()}
    assert stocks["ZZZZ"]["sector"] == "غير مصنف" and stocks["ZZZZ"]["index"] == "EGX"
    assert "NOPE" not in stocks
    cov = client.get("/api/coverage").json()
    rows = {r["ticker"]: r for r in cov["rows"]}
    assert rows["ZZZZ"]["present"]["bars"] is True and "القطاع" in rows["ZZZZ"]["missing"] and "القوائم المالية" in rows["ZZZZ"]["missing"]
    assert rows["NOPE"]["present"]["bars"] is False and "تاريخ الأسعار" in rows["NOPE"]["missing"]
    assert cov["totals"]["bars"] == 1
