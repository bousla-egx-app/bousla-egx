"""The hosted instance runs where Yahoo's quote endpoint refuses (429) and TradingView may be
blocked; the shipped snapshot of real Yahoo fundamentals must then fill the gap."""
from app.providers.fundamentals_provider import YahooFundamentalsProvider, _load_snapshot


def test_snapshot_file_is_real_and_dated():
    snap = _load_snapshot()
    assert len(snap) >= 25
    assert all(d.get("asOf") for d in snap.values())
    comi = snap["COMI"]
    assert comi["eps"] is not None and comi["eps"] > 0
    assert comi["source"] == "snapshot"


def test_provider_falls_back_to_snapshot_when_live_sources_fail(monkeypatch):
    p = YahooFundamentalsProvider()
    p.client.quotes = lambda symbols: {}
    p.client.last_quote_error = "HTTPStatusError: 429"
    monkeypatch.setattr(p, "_tradingview", lambda tickers: ({}, "access denied"))
    data, errors = p.fetch(["COMI", "HRHO"])
    assert set(data) == {"COMI", "HRHO"}
    assert all(d["source"] == "snapshot" for d in data.values())
    assert errors == {}


def test_live_yahoo_wins_over_snapshot(monkeypatch):
    p = YahooFundamentalsProvider()
    p.client.quotes = lambda symbols: {"COMI.CA": {"epsTrailingTwelveMonths": 12.0, "bookValue": 30.0,
                                                   "sharesOutstanding": 1e9, "currency": "EGP"}}
    data, _ = p.fetch(["COMI", "HRHO"])
    assert data["COMI"]["source"] == "yahoo-quote"
    assert data["HRHO"]["source"] in {"tradingview", "snapshot"}  # whichever live source answers
