from app.providers import verified, stockanalysis, tv_scanner


class FakeTV:
    last_error = "429"
    def snapshot(self):
        return {}


class FakeSA:
    name = "stockanalysis"
    def quote(self, t):  # stamps today's date on yesterday's price
        return {"price": 125.12, "change": 0.87, "changePct": 0.70, "date": "2026-11-30", "source": "stockanalysis"}
    def history_json(self, t):
        return []
    def history(self, t, pages=1):
        return []


def test_stale_stockanalysis_date_is_corrected(monkeypatch):
    monkeypatch.setattr(tv_scanner, "TradingViewScanner", FakeTV)
    monkeypatch.setattr(stockanalysis, "StockAnalysis", FakeSA)
    monkeypatch.setattr(verified, "latest_session_date", lambda now=None: "2026-11-30")
    ybars = [{"date": "2026-11-26", "open": 124, "high": 125, "low": 123, "close": 124.25, "volume": 1},
             {"date": "2026-11-29", "open": 124, "high": 126, "low": 123, "close": 125.12, "volume": 1}]
    out = verified.reconcile(["COMI"], {"COMI": ybars})
    q = out["quotes"]["COMI"]
    assert q["stale"] is True and q["priceDate"] == "2026-11-29"
    assert out["bars"]["COMI"][-1]["date"] == "2026-11-29"
    assert out["report"]["stale"] == 1
