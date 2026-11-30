"""Valuation inputs Yahoo really publishes for EGX: trailing EPS, book value per share,
shares outstanding and dividend yield. P/E and P/B are then computed against the live price
by the API, so a stale Yahoo quote can never make the multiple wrong.
"""
from __future__ import annotations

import logging

from ..universe import yahoo_symbol
from .yahoo_client import YahooClient

log = logging.getLogger(__name__)


def _num(v):
    return float(v) if isinstance(v, (int, float)) and v == v else None


class YahooFundamentalsProvider:
    name = "yahoo-fundamentals"

    def __init__(self, client: YahooClient | None = None):
        self.client = client or YahooClient()

    def fetch(self, tickers: list[str]) -> tuple[dict[str, dict], dict[str, str]]:
        symbols = {yahoo_symbol(t): t for t in tickers}
        quotes = self.client.quotes(list(symbols))
        out: dict[str, dict] = {}
        errors: dict[str, str] = {}
        for sym, t in symbols.items():
            q = quotes.get(sym)
            if not q:
                errors[t] = "no quote returned"
                continue
            eps = _num(q.get("epsTrailingTwelveMonths"))
            book = _num(q.get("bookValue"))
            shares = _num(q.get("sharesOutstanding"))
            data = {
                "eps": round(eps, 2) if eps is not None else None,
                "bookValue": round(book, 2) if book is not None else None,
                "shares": shares,
                "dividendYield": _num(q.get("dividendYield")),
                "currency": q.get("currency"),
                "source": "yahoo-quote",
            }
            if data["eps"] is None and data["bookValue"] is None and data["shares"] is None:
                errors[t] = "no fundamentals returned"
            else:
                out[t] = data
        return out, errors
