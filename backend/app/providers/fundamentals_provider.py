"""Valuation inputs for EGX.

Primary source: Yahoo's batched quote endpoint (trailing EPS, book value per share, shares
outstanding). Yahoo blocks that endpoint from some datacenter IPs, so there is a second,
keyless source: TradingView's public scanner, which publishes the trailing P/E, market cap
and EPS for EGX symbols. P/E and P/B from Yahoo inputs are computed against the live price in
stocks.py, so a stale Yahoo quote can never make the multiple wrong.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

import httpx

from ..universe import yahoo_symbol
from .yahoo_client import YahooClient

log = logging.getLogger(__name__)

_TV_URL = "https://scanner.tradingview.com/egypt/scan"
# Shipped snapshot of the real trailing fundamentals (EPS, book value, shares) taken from Yahoo
# on a host where its quote endpoint answers. Used only when both live sources return nothing,
# so the hosted instance never shows an invented number and never shows nothing at all.
_SNAPSHOT_PATH = Path(__file__).resolve().parents[1] / "data" / "fundamentals_snapshot.json"
_TV_HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"),
    "Origin": "https://www.tradingview.com",
    "Referer": "https://www.tradingview.com/",
    "Content-Type": "application/json",
}


def _num(v):
    return float(v) if isinstance(v, (int, float)) and v == v else None



_OVERLAY_KEYS = ("roe", "roa", "debtToEquity", "currentRatio", "profitMargin", "operatingMargin", "grossMargin",
                 "payoutRatio", "dividendPerShare", "priceTarget", "priceTargetUpside", "analystConsensus",
                 "analystCount", "revenueGrowthForecast3y", "epsGrowthForecast3y", "beta", "revenue", "netIncome",
                 "forwardPe", "peg", "ps", "earningsDate", "exDividendDate", "freeCashFlow", "netCash")


def sa_overlay(sa, t: str, base: dict | None) -> dict | None:
    """Merge StockAnalysis stats, income statement and dividends into a fundamentals dict (None when no stats)."""
    st = sa.stats(t)
    if not st:
        return None
    keep = dict(base or {})
    for k in _OVERLAY_KEYS:
        if k in st:
            keep[k] = st[k]
    for k in ("eps", "bookValue", "shares", "dividendYield"):
        if keep.get(k) is None and st.get(k) is not None:
            keep[k] = st[k]
    keep["financials"] = sa.income_statement(t) or keep.get("financials")
    keep["dividends"] = sa.dividends(t) or keep.get("dividends")
    keep["extraSource"] = "stockanalysis"
    keep["extraAsOf"] = st.get("asOf")
    keep.setdefault("source", "stockanalysis")
    return keep

class YahooFundamentalsProvider:
    name = "yahoo-fundamentals"

    def __init__(self, client: YahooClient | None = None, http: httpx.Client | None = None):
        self.client = client or YahooClient()
        self.http = http or httpx.Client(timeout=25, headers=_TV_HEADERS)

    def fetch(self, tickers: list[str]) -> tuple[dict[str, dict], dict[str, str]]:
        symbols = {yahoo_symbol(t): t for t in tickers}
        quotes = self.client.quotes(list(symbols))
        out: dict[str, dict] = {}
        errors: dict[str, str] = {}
        for sym, t in symbols.items():
            q = quotes.get(sym)
            if not q:
                continue
            eps = _num(q.get("epsTrailingTwelveMonths"))
            book = _num(q.get("bookValue"))
            shares = _num(q.get("sharesOutstanding"))
            if eps is None and book is None and shares is None:
                continue
            out[t] = {"eps": round(eps, 2) if eps is not None else None,
                      "bookValue": round(book, 2) if book is not None else None,
                      "shares": shares, "dividendYield": _num(q.get("dividendYield")),
                      "currency": q.get("currency"), "source": "yahoo-quote"}

        yahoo_err = "" if quotes else (getattr(self.client, "last_quote_error", "") or "empty quote response")

        # Fallback (and gap filler) for hosts where Yahoo's quote endpoint returns nothing.
        missing = [t for t in tickers if t not in out]
        tv_err = ""
        if missing:
            tv, tv_err = self._tradingview(missing)
            for t, d in tv.items():
                out[t] = d

        # Last resort: the shipped snapshot of real Yahoo fundamentals.
        still_missing = [t for t in tickers if t not in out]
        if still_missing:
            snap = _load_snapshot()
            for t in still_missing:
                d = snap.get(t)
                if d:
                    out[t] = d
        # Overlay: ROE, debt/equity, margins, dividends, analyst targets from StockAnalysis (Yahoo has none for EGX).
        try:
            from ..config import get_settings
            if not get_settings().price_crosscheck or not isinstance(self.client, YahooClient):
                raise RuntimeError('overlay disabled')
            from .stockanalysis import StockAnalysis
            sa = StockAnalysis()
            extra_n = 0
            for t in tickers:
                merged = sa_overlay(sa, t, out.get(t))
                if merged:
                    out[t] = merged
                    extra_n += 1
            log.info("fundamentals overlay from stockanalysis: %d symbols", extra_n)
        except Exception as e:  # noqa: BLE001
            log.warning("stockanalysis overlay failed: %s", e)
        for t in tickers:
            if t not in out:
                errors[t] = f"no fundamentals (yahoo: {yahoo_err[:60] or 'empty'}; tradingview: {tv_err[:60] or 'empty'})"

        by_source = {}
        for d in out.values():
            by_source[d.get("source")] = by_source.get(d.get("source"), 0) + 1
        log.info("fundamentals: %d symbols %s (yahoo_err=%s tv_err=%s)", len(out), by_source, yahoo_err[:80], tv_err[:80])
        return out, errors

    def _tradingview(self, tickers: list[str]) -> tuple[dict[str, dict], str]:
        if not tickers:
            return {}, ""
        body = {
            "symbols": {"tickers": [f"EGX:{t}" for t in tickers]},
            "columns": ["price_earnings_ttm", "market_cap_basic", "earnings_per_share_basic_ttm"],
        }
        rows = []
        err = ""
        for attempt in range(2):
            try:
                r = self.http.post(_TV_URL, json=body)
                if r.status_code == 429 or r.status_code >= 500:
                    err = f"http {r.status_code}"
                    continue
                r.raise_for_status()
                rows = r.json().get("data") or []
                err = ""
                break
            except Exception as e:  # noqa: BLE001
                err = str(e)[:120]
                log.warning("tradingview fundamentals failed (attempt %d): %s", attempt + 1, e)
        if err:
            return {}, err
        out: dict[str, dict] = {}
        for row in rows:
            sym = str(row.get("s") or "")
            ticker = sym.split(":")[-1]
            vals = row.get("d") or []
            if len(vals) < 3:
                continue
            pe, cap, eps = _num(vals[0]), _num(vals[1]), _num(vals[2])
            if pe is None and cap is None and eps is None:
                continue
            out[ticker] = {"pe": round(pe, 2) if pe and pe > 0 else None,
                           "marketCap": cap, "eps": round(eps, 2) if eps is not None else None,
                           "source": "tradingview"}
        return out, ""


def _load_snapshot() -> dict[str, dict]:
    """Read the shipped fundamentals snapshot (real Yahoo numbers, dated)."""
    try:
        payload = json.loads(_SNAPSHOT_PATH.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        log.warning("fundamentals snapshot unreadable: %s", e)
        return {}
    as_of = payload.get("asOf")
    out: dict[str, dict] = {}
    for t, d in (payload.get("tickers") or {}).items():
        if not isinstance(d, dict):
            continue
        out[t] = {**d, "source": "snapshot", "asOf": as_of}
    return out
