"""Full-market coverage: builds the same price history, indicators and fundamentals for every listed EGX stock
(not only the tracked universe), one at a time and gently, from the same sources the tracked stocks use.

A field that no source has stays empty. Nothing is estimated."""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from .db.models import FundamentalsRow, MarketRow, StockCache
from .db.session import get_meta, session_scope, set_meta
from .universe import BY_TICKER

log = logging.getLogger(__name__)
_lock = threading.Lock()
FRESH_HOURS = 6


class NoHistory(RuntimeError):
    pass


def build_on_demand(t: str) -> None:
    """Fetch one ticker from Yahoo (.CA) with StockAnalysis as quote check and history fallback, then store it."""
    from .engine.indicators import compute_indicators
    from .providers.fundamentals_provider import sa_overlay
    from .providers.stockanalysis import StockAnalysis
    from .providers.yahoo_client import YahooClient

    sa = StockAnalysis()
    try:
        bars = YahooClient().chart(f"{t}.CA", range_="1y", interval="1d")["bars"]
    except Exception:  # noqa: BLE001  Yahoo does not list every EGX symbol
        bars = []
    q = sa.quote(t) or {}
    if (not bars) or (q.get("price") and abs(bars[-1]["close"] / q["price"] - 1) * 100 > 5):
        bars = sa.history_json(t) or bars
    if bars and q.get("price") and bars[-1].get("date") != q.get("date"):
        bars = bars + [{"date": q.get("date"), "open": q["price"], "high": q["price"], "low": q["price"],
                        "close": q["price"], "volume": 0}]
    if len(bars) < 20:
        raise NoHistory("no usable history for this ticker")
    with session_scope() as s:
        row = s.get(StockCache, t) or StockCache(ticker=t)
        row.bars = bars[-260:]
        row.price = q.get("price") or bars[-1]["close"]
        row.prev_close = (q["price"] - q["change"]) if q.get("change") is not None else bars[-2]["close"]
        row.change_pct = q.get("changePct") or 0.0
        row.volume = bars[-1].get("volume") or 0.0
        row.indicators = compute_indicators(row.bars)
        row.source, row.last_bar_date, row.fetched_at, row.last_error = "on-demand", bars[-1]["date"], datetime.now(timezone.utc), ""
        s.merge(row)
    try:
        with session_scope() as s:
            base = (s.get(FundamentalsRow, t) or FundamentalsRow(ticker=t)).data or {}
        merged = sa_overlay(sa, t, base)
        if merged:
            with session_scope() as s:
                fr = s.get(FundamentalsRow, t) or FundamentalsRow(ticker=t)
                fr.data, fr.fetched_at = merged, datetime.now(timezone.utc)
                s.merge(fr)
    except Exception:  # noqa: BLE001  fundamentals are optional
        pass


def sync_coverage(sleep_s: float = 0.7, max_fail_streak: int = 8) -> dict:
    """Refresh every listed ticker outside the tracked universe whose data is older than FRESH_HOURS."""
    if not _lock.acquire(blocking=False):
        return {"status": "busy"}
    try:
        with session_scope() as s:
            tickers = [r.ticker for r in s.scalars(select(MarketRow)) if r.ticker not in BY_TICKER]
            fresh = {c.ticker for c in s.scalars(select(StockCache))
                     if c.fetched_at and c.bars and (datetime.now(timezone.utc) - c.fetched_at.replace(tzinfo=timezone.utc)) < timedelta(hours=FRESH_HOURS)}
        todo = [t for t in tickers if t not in fresh]
        done, failed, streak = 0, {}, 0
        for t in todo:
            try:
                build_on_demand(t)
                done += 1
                streak = 0
            except Exception as e:  # noqa: BLE001
                failed[t] = str(e)[:120]
                streak += 1
                if streak >= max_fail_streak:
                    log.warning("coverage sync stopping after %d failures in a row (source may be blocking)", streak)
                    break
            time.sleep(sleep_s)
        with session_scope() as s:
            set_meta(s, "lastCoverageSync", datetime.now(timezone.utc).isoformat(timespec="seconds"))
        return {"status": "ok", "listed": len(tickers), "refreshed": done, "skippedFresh": len(tickers) - len(todo), "failed": failed}
    finally:
        _lock.release()


FIELDS = [
    ("price", "السعر"), ("bars", "تاريخ الأسعار"), ("sector", "القطاع"), ("marketCap", "القيمة السوقية"),
    ("pe", "P/E"), ("pb", "P/B"), ("eps", "ربحية السهم"), ("roe", "ROE"), ("dividendYield", "عائد التوزيعات"),
    ("financials", "القوائم المالية"), ("dividends", "سجل التوزيعات"), ("beta", "بيتا"), ("analyst", "توقعات المحللين"),
]


def coverage_matrix(db) -> dict:
    """Per listed ticker: which fields have real data and which do not."""
    from .stocks import stock_dict
    from .sectors import load_map

    _SMAP = load_map()
    caches = {c.ticker: c for c in db.scalars(select(StockCache))}
    funds = {f.ticker: f.data or {} for f in db.scalars(select(FundamentalsRow))}
    rows = []
    for mr in db.scalars(select(MarketRow)):
        t = mr.ticker
        u = BY_TICKER.get(t) or {"ticker": t, "nameAr": mr.name, "index": "EGX", "sector": ""}
        c = caches.get(t)
        has_bars = bool(c and c.bars and len(c.bars) >= 20)
        f = funds.get(t, {})
        d = stock_dict(u, c, f) if has_bars else {}
        present = {
            "price": has_bars or bool(mr.price), "bars": has_bars, "sector": bool(u.get("sector")) or bool((_SMAP.get(t) or {}).get("sector")),
            "marketCap": bool(d.get("marketCap") or mr.market_cap),
            "pe": d.get("pe") is not None, "pb": d.get("pb") is not None, "eps": d.get("eps") is not None, "roe": d.get("roe") is not None,
            "dividendYield": d.get("dividendYield") is not None, "financials": bool(f.get("financials")), "dividends": bool(f.get("dividends")),
            "beta": d.get("beta") is not None, "analyst": d.get("priceTarget") is not None,
        }
        rows.append({"ticker": t, "name": u["nameAr"], "tracked": t in BY_TICKER, "barCount": len(c.bars) if has_bars else 0,
                     "asOf": c.last_bar_date if has_bars else mr.as_of, "present": present,
                     "missing": [lbl for k, lbl in FIELDS if not present[k]]})
    rows.sort(key=lambda r: (not r["tracked"], r["ticker"]))
    totals = {k: sum(1 for r in rows if r["present"][k]) for k, _ in FIELDS}
    return {"count": len(rows), "fields": [{"key": k, "label": lbl} for k, lbl in FIELDS], "totals": totals, "rows": rows,
            "lastCoverageSync": get_meta(db, "lastCoverageSync")}
