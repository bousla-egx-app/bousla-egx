from __future__ import annotations

import logging
import time
from typing import Callable

log = logging.getLogger(__name__)


def download_bars(symbols: list[str], period: str = "6mo") -> dict[str, list[dict]]:
    """Download daily OHLCV for Yahoo symbols. Returns {symbol: [bar,...]} oldest -> newest.
    Symbols with no usable rows are simply absent. Raises on whole-request failure."""
    import yfinance as yf

    df = yf.download(symbols, period=period, interval="1d", group_by="ticker", threads=False,
                     progress=False, auto_adjust=False)
    out: dict[str, list[dict]] = {}
    if df is None or df.empty:
        return out
    multi = hasattr(df.columns, "levels") and df.columns.nlevels > 1
    for sym in symbols:
        try:
            sub = df[sym] if multi else df
            sub = sub.dropna(subset=["Close"])
        except KeyError:
            continue
        bars = []
        for idx, row in sub.iterrows():
            try:
                bars.append({
                    "date": idx.strftime("%Y-%m-%d"),
                    "open": float(row["Open"]), "high": float(row["High"]), "low": float(row["Low"]),
                    "close": float(row["Close"]), "volume": float(row["Volume"]) if row["Volume"] == row["Volume"] else 0.0,
                })
            except (TypeError, ValueError):
                continue
        if bars:
            out[sym] = bars
    return out


def with_retry(fn: Callable, attempts: int = 3, base_delay: float = 1.5, sleep: Callable[[float], None] = time.sleep):
    last: Exception | None = None
    for i in range(attempts):
        try:
            return fn()
        except Exception as e:  # noqa: BLE001
            last = e
            log.warning("attempt %d/%d failed: %s", i + 1, attempts, e)
            if i < attempts - 1:
                sleep(base_delay * (2 ** i))
    assert last is not None
    raise last
