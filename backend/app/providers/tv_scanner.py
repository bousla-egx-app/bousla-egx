"""TradingView's public EGX scanner: the whole Egyptian market in one request.

Yahoo's EGX feed publishes a session a day late (its newest bar for the 29 Nov session
was still empty on 30 Nov), so the app was showing the previous session as "today".
The scanner returns the current session's close/change/volume for every listed stock,
which makes it the price of record; Yahoo and StockAnalysis are then used to check it.
"""
from __future__ import annotations

import logging
import threading
import time

import httpx

log = logging.getLogger(__name__)

_URL = "https://scanner.tradingview.com/egypt/scan"
_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
       "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")

COLUMNS = ["name", "description", "close", "change", "volume", "market_cap_basic", "sector",
           "change_abs", "open", "high", "low", "prev_close_price", "type", "currency"]


class TradingViewScanner:
    name = "tradingview"

    def __init__(self, timeout: float = 20.0, ttl: float = 60.0):
        self._client = httpx.Client(timeout=timeout, headers={"User-Agent": _UA, "Content-Type": "application/json",
                                                             "Accept": "application/json"})
        self.ttl = ttl
        self._cache: dict[str, dict] = {}
        self._at = 0.0
        self._lock = threading.Lock()
        self.last_error = ""

    def _fetch(self) -> dict[str, dict]:
        body = {
            "filter": [{"left": "exchange", "operation": "equal", "right": "EGX"}],
            "options": {"lang": "en"},
            "markets": ["egypt"],
            "columns": COLUMNS,
            "sort": {"sortBy": "market_cap_basic", "sortOrder": "desc"},
            "range": [0, 500],
        }
        r = self._client.post(_URL, json=body)
        r.raise_for_status()
        payload = r.json()
        out: dict[str, dict] = {}
        for row in payload.get("data") or []:
            d = row.get("d") or []
            if len(d) < len(COLUMNS):
                d = d + [None] * (len(COLUMNS) - len(d))
            rec = dict(zip(COLUMNS, d))
            ticker = (rec.get("name") or row.get("s", "").split(":")[-1]).upper()
            if not ticker:
                continue
            close = rec.get("close")
            if close is None:
                continue
            change_pct = rec.get("change")
            change_abs = rec.get("change_abs")
            prev = rec.get("prev_close_price")
            if prev is None and change_abs is not None:
                prev = close - change_abs
            out[ticker] = {
                "ticker": ticker,
                "name": rec.get("description") or ticker,
                "price": float(close),
                "changePct": float(change_pct) if change_pct is not None else None,
                "changeAbs": float(change_abs) if change_abs is not None else None,
                "prevClose": float(prev) if prev is not None else None,
                "volume": float(rec.get("volume") or 0.0),
                "marketCap": float(rec["market_cap_basic"]) if rec.get("market_cap_basic") else None,
                "sector": rec.get("sector") or "",
                "open": rec.get("open"), "high": rec.get("high"), "low": rec.get("low"),
                "type": rec.get("type") or "",
                "currency": rec.get("currency") or "EGP",
                "source": self.name,
            }
        return out

    def snapshot(self, force: bool = False) -> dict[str, dict]:
        """All EGX tickers keyed by symbol. Cached briefly so one page load is one request."""
        with self._lock:
            fresh = self._cache and (time.time() - self._at) < self.ttl
            if fresh and not force:
                return self._cache
            try:
                self._cache = self._fetch()
                self._at = time.time()
                self.last_error = ""
            except Exception as e:  # noqa: BLE001
                self.last_error = str(e)[:200]
                log.warning("tradingview scan failed: %s", e)
            return self._cache
