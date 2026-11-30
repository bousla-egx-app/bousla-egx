"""Valuation inputs for EGX.

Primary source: Yahoo's batched quote endpoint (trailing EPS, book value per share, shares
outstanding). Yahoo blocks that endpoint from some datacenter IPs, so there is a second,
keyless source: TradingView's public scanner, which publishes the trailing P/E, market cap
and EPS for EGX symbols. P/E and P/B from Yahoo inputs are computed against the live price in
stocks.py, so a stale Yahoo quote can never make the multiple wrong.
"""
from __future__ import annotations

import logging

import httpx

from ..universe import yahoo_symbol
from .yahoo_client import YahooClient

log = logging.getLogger(__name__)

_TV_URL = "https://scanner.tradingview.com/egypt/scan"
_TV_HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"),
    "Origin": "https://www.tradingview.com",
    "Referer": "https://www.tradingview.com/",
    "Content-Type": "application/json",
}


def _num(v):
    return float(v) if isinstance(v, (int, float)) and v == v else None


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

        # Fallback (and gap filler) for hosts where Yahoo's quote endpoint returns nothing.
        missing = [t for t in tickers if t not in out]
        if missing:
            tv = self._tradingview(missing)
            for t, d in tv.items():
                out[t] = d
            for t in missing:
                if t not in tv:
                    errors[t] = "no fundamentals from yahoo or tradingview"
        tv_count = sum(1 for d in out.values() if d.get("source") == "tradingview")
        log.info("fundamentals: %d symbols (tradingview fallback used for %d)", len(out), tv_count)
        return out, errors

    def _tradingview(self, tickers: list[str]) -> dict[str, dict]:
        if not tickers:
            return {}
        body = {
            "symbols": {"tickers": [f"EGX:{t}" for t in tickers]},
            "columns": ["price_earnings_ttm", "market_cap_basic", "earnings_per_share_basic_ttm"],
        }
        try:
            r = self.http.post(_TV_URL, json=body)
            r.raise_for_status()
            rows = r.json().get("data") or []
        except Exception as e:  # noqa: BLE001
            log.warning("tradingview fundamentals failed: %s", e)
            return {}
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
        return out
