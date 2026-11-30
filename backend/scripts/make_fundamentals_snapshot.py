"""Build app/data/fundamentals_snapshot.json from Yahoo's quote endpoint.

The hosted instance runs on an IP where Yahoo's crumb-protected quote endpoint returns 429,
so the app ships a snapshot of the real trailing fundamentals and uses it only when the live
sources return nothing. Regenerate and redeploy to refresh it.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.providers.yahoo_client import YahooClient  # noqa: E402
from app.universe import UNIVERSE, yahoo_symbol  # noqa: E402

TICKERS = [u['ticker'] for u in UNIVERSE]


def main() -> int:
    symbols = {yahoo_symbol(t): t for t in TICKERS}
    quotes = YahooClient().quotes(list(symbols))
    out: dict[str, dict] = {}
    for sym, t in symbols.items():
        q = quotes.get(sym) or {}
        eps = q.get("epsTrailingTwelveMonths")
        book = q.get("bookValue")
        shares = q.get("sharesOutstanding")
        if eps is None and book is None and shares is None:
            continue
        out[t] = {
            "eps": round(float(eps), 2) if isinstance(eps, (int, float)) else None,
            "bookValue": round(float(book), 2) if isinstance(book, (int, float)) else None,
            "shares": float(shares) if isinstance(shares, (int, float)) else None,
            "dividendYield": float(q["dividendYield"]) if isinstance(q.get("dividendYield"), (int, float)) else None,
        }
    payload = {"asOf": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
               "source": "yahoo-quote", "tickers": out}
    dest = Path(__file__).resolve().parents[1] / "app" / "data" / "fundamentals_snapshot.json"
    dest.write_text(json.dumps(payload, ensure_ascii=False, indent=1, sort_keys=True))
    print(f"wrote {dest} with {len(out)}/{len(TICKERS)} tickers")
    return 0 if out else 1


if __name__ == "__main__":
    raise SystemExit(main())
