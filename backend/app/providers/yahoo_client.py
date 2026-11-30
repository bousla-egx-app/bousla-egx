"""Direct Yahoo Finance HTTP client.

We talk to Yahoo's public chart and quote endpoints ourselves instead of going through
yfinance. Two reasons:
  * yfinance crashes on Cairo dates around the DST switch ("NonExistentTimeError") whenever a
    range crosses late April, which made 1-year history impossible.
  * we need the raw payload (bars + meta) and one batched quote call, nothing more.

Both endpoints are free and keyless. Chart data for EGX is delayed (~15 min) and occasionally
missing for a symbol; callers keep the last cached record in that case.
"""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timedelta, timezone

import httpx

log = logging.getLogger(__name__)

_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
       "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")
_CHART = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
_QUOTE_HOSTS = ("https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com")
_QUOTE_PATH = "/v7/finance/quote"


class YahooError(RuntimeError):
    pass


class YahooClient:
    def __init__(self, timeout: float = 20.0):
        self._client = httpx.Client(timeout=timeout, headers={"User-Agent": _UA, "Accept": "*/*", "Accept-Language": "en-US,en;q=0.9"},
                                    follow_redirects=True)
        self._crumb: str | None = None
        self._crumb_at = 0.0
        self.last_quote_error = ""
        self._lock = threading.Lock()

    # -- session ---------------------------------------------------------
    def crumb(self, force: bool = False) -> str:
        with self._lock:
            fresh = self._crumb and (time.time() - self._crumb_at) < 3600
            if fresh and not force:
                return self._crumb  # type: ignore[return-value]
            try:
                self._client.get("https://fc.yahoo.com")  # sets the consent cookies
            except Exception:  # noqa: BLE001 - the cookie call is best effort
                pass
            r = self._client.get("https://query1.finance.yahoo.com/v1/test/getcrumb")
            r.raise_for_status()
            crumb = r.text.strip()
            if not crumb or "<" in crumb:
                raise YahooError("no crumb returned by Yahoo")
            self._crumb, self._crumb_at = crumb, time.time()
            return crumb

    # -- data ------------------------------------------------------------
    def chart(self, symbol: str, range_: str = "1y", interval: str = "1d") -> dict:
        """Return {'bars': [...oldest first...], 'meta': {...}} for one symbol."""
        last_err: Exception | None = None
        for attempt in range(3):
            try:
                r = self._client.get(_CHART.format(symbol=symbol), params={"range": range_, "interval": interval,
                                                                          "includePrePost": "false", "events": "div,split"})
                if r.status_code == 404:
                    raise YahooError(f"symbol not found: {symbol}")
                r.raise_for_status()
                payload = r.json().get("chart", {})
                if payload.get("error"):
                    raise YahooError(str(payload["error"])[:160])
                result = (payload.get("result") or [None])[0]
                if not result:
                    raise YahooError("empty chart result")
                return {"bars": _parse_bars(result), "meta": result.get("meta") or {}}
            except Exception as e:  # noqa: BLE001
                last_err = e
                time.sleep(0.6 * (2 ** attempt))
        raise YahooError(f"{symbol}: {last_err}")

    def quotes(self, symbols: list[str]) -> dict[str, dict]:
        """Batched quote metadata (EPS, book value, shares, dividend yield) for many symbols at once."""
        out: dict[str, dict] = {}
        self.last_quote_error = ""
        if not symbols:
            return out
        for attempt in range(4):
            host = _QUOTE_HOSTS[attempt % len(_QUOTE_HOSTS)]
            try:
                r = self._client.get(host + _QUOTE_PATH, params={"symbols": ",".join(symbols), "crumb": self.crumb()})
                if r.status_code in (401, 403, 429):
                    # 429 on a datacenter IP is usually the crumb being refused: mint a new one and retry.
                    self.crumb(force=True)
                    raise YahooError(f"quote auth {r.status_code}")
                r.raise_for_status()
                for q in r.json().get("quoteResponse", {}).get("result", []):
                    sym = q.get("symbol")
                    if sym:
                        out[sym] = q
                return out
            except Exception as e:  # noqa: BLE001
                self.last_quote_error = f"{type(e).__name__}: {e}"[:200]
                log.warning("quote batch failed (attempt %d, %s): %s", attempt + 1, host, e)
                time.sleep(0.8 * (2 ** attempt))
        return out


def _parse_bars(result: dict) -> list[dict]:
    stamps = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    tz_off = int((result.get("meta") or {}).get("gmtoffset") or 0)
    opens, highs, lows, closes, vols = (quote.get(k) or [] for k in ("open", "high", "low", "close", "volume"))
    bars: list[dict] = []
    for i, ts in enumerate(stamps):
        try:
            close = closes[i]
        except IndexError:
            break
        if close is None:
            continue
        day = datetime.fromtimestamp(ts + tz_off, tz=timezone.utc).strftime("%Y-%m-%d")
        bars.append({
            "date": day,
            "open": _f(opens, i, close),
            "high": _f(highs, i, close),
            "low": _f(lows, i, close),
            "close": float(close),
            "volume": _f(vols, i, 0.0),
        })
    # de-duplicate the same trading day (Yahoo sometimes repeats the last bar)
    dedup: dict[str, dict] = {}
    for b in bars:
        dedup[b["date"]] = b
    return [dedup[d] for d in sorted(dedup)]


def _f(seq: list, i: int, fallback: float) -> float:
    try:
        v = seq[i]
        return float(v) if v is not None else float(fallback)
    except (IndexError, TypeError, ValueError):
        return float(fallback)


def iso_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def days_ago(n: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=n)).strftime("%Y-%m-%d")
