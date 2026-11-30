"""Pluggable price providers. To use a paid/real-time EGX feed, implement MarketDataProvider (or fill in
CustomFeedProvider) and set MARKET_PROVIDER=custom."""
from __future__ import annotations

import logging
import time
from abc import ABC, abstractmethod

import httpx

from ..universe import yahoo_symbol
from .yahoo_client import YahooClient

log = logging.getLogger(__name__)

MIN_BARS = 20  # fewer than this is treated as incomplete data
KEEP_BARS = 260  # about one trading year, so charts and 52-week stats are real


class ProviderError(RuntimeError):
    pass


class MarketDataProvider(ABC):
    name: str = "base"

    @abstractmethod
    def fetch_histories(self, tickers: list[str]) -> tuple[dict[str, list[dict]], dict[str, str]]:
        """Return (bars_by_ticker, errors_by_ticker). Bars are oldest -> newest dicts with
        date/open/high/low/close/volume, at most 260 trading days. Must not raise for a single bad ticker."""


class YahooFinanceEGXProvider(MarketDataProvider):
    """Default, no API key. EGX tickers map to Yahoo's Cairo symbols (COMI -> COMI.CA).
    Yahoo data for EGX is delayed and can be incomplete; the sync job keeps the last cached record on failure."""
    name = "yahoo-finance"

    def __init__(self, client: YahooClient | None = None, sleep=time.sleep, pause: float = 0.12):
        self.client = client or YahooClient()
        self.sleep = sleep
        self.pause = pause

    def fetch_histories(self, tickers):
        bars: dict[str, list[dict]] = {}
        errors: dict[str, str] = {}
        for i, t in enumerate(tickers):
            try:
                got = self.client.chart(yahoo_symbol(t), range_="1y", interval="1d")
                rows = got.get("bars") or []
                if len(rows) < MIN_BARS:
                    errors[t] = f"incomplete data ({len(rows)} bars)"
                else:
                    bars[t] = rows[-KEEP_BARS:]
            except Exception as e:  # noqa: BLE001
                errors[t] = str(e)[:200]
            if self.pause and i < len(tickers) - 1:
                self.sleep(self.pause)
        return bars, errors


class CustomFeedProvider(MarketDataProvider):
    """Stub for an official / real-time EGX feed (EODHD, TwelveData, broker API...).

    Contract used here (adapt `_map` to your vendor):
        GET {CUSTOM_MARKET_API_URL}/history/{TICKER}?days=260   Authorization: Bearer {CUSTOM_MARKET_API_KEY}
        -> {"bars": [{"date": "YYYY-MM-DD", "open": .., "high": .., "low": .., "close": .., "volume": ..}, ...]}
    """
    name = "custom-feed"

    def __init__(self, url: str, key: str = "", client: httpx.Client | None = None):
        if not url:
            raise ProviderError("CUSTOM_MARKET_API_URL is empty")
        self.url = url.rstrip("/")
        self.key = key
        self.client = client or httpx.Client(timeout=15)

    def _map(self, payload: dict) -> list[dict]:
        return [{k: b[k] for k in ("date", "open", "high", "low", "close", "volume")} for b in payload.get("bars", [])]

    def fetch_histories(self, tickers):
        bars, errors = {}, {}
        headers = {"Authorization": f"Bearer {self.key}"} if self.key else {}
        for t in tickers:
            try:
                r = self.client.get(f"{self.url}/history/{t}", params={"days": KEEP_BARS}, headers=headers)
                r.raise_for_status()
                rows = self._map(r.json())
                if len(rows) < MIN_BARS:
                    errors[t] = f"incomplete data ({len(rows)} bars)"
                else:
                    bars[t] = rows[-KEEP_BARS:]
            except Exception as e:  # noqa: BLE001
                errors[t] = str(e)
        return bars, errors


def build_provider(settings) -> MarketDataProvider:
    if settings.market_provider.lower() == "custom":
        return CustomFeedProvider(settings.custom_market_api_url, settings.custom_market_api_key)
    return YahooFinanceEGXProvider()
