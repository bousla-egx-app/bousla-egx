from __future__ import annotations

import logging
from typing import Callable

from .yahoo_util import download_bars, with_retry

log = logging.getLogger(__name__)

BENCHMARKS = [
    ("brent", "BZ=F", "خام برنت"),
    ("gold", "GC=F", "الذهب"),
    ("usdegp", "EGP=X", "الدولار/الجنيه"),
    ("us10y", "^TNX", "العائد الأمريكي 10 سنوات"),
    ("sp500", "^GSPC", "S&P 500"),
]


class MacroProvider:
    """Global benchmarks through yfinance (live/delayed)."""
    name = "yahoo-macro"

    def __init__(self, downloader: Callable[[list[str], str], dict] = download_bars):
        self.downloader = downloader

    def fetch(self) -> tuple[list[dict], str]:
        syms = [b[1] for b in BENCHMARKS]
        try:
            got = with_retry(lambda: self.downloader(syms, "1mo"), attempts=3)
        except Exception as e:  # noqa: BLE001
            return [], str(e)
        out = []
        for key, sym, ar in BENCHMARKS:
            rows = got.get(sym) or []
            if len(rows) < 2:
                continue
            last, prev = rows[-1], rows[-2]
            out.append({"key": key, "symbol": sym, "nameAr": ar, "price": round(last["close"], 4),
                        "changePct": round((last["close"] / prev["close"] - 1) * 100, 2) if prev["close"] else 0.0,
                        "asOf": last["date"]})
        return out, "" if out else "no benchmark data returned"
