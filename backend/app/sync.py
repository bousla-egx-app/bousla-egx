"""Sync jobs: prices (+indicators), news, macro. Each keeps the last cached data when a source fails."""
from __future__ import annotations

import json
import logging
import threading
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select

from . import deps
from .config import get_settings
from .db.models import FundamentalsRow, MacroNewsRow, MacroQuoteRow, MarketIndexRow, MarketRow, NewsRow, StockCache, utcnow
from .db.session import get_meta, record_health, session_scope, set_meta
from .engine.disclosure_analyzer import analyze_local
from .engine.indicators import compute_indicators
from .engine.linker import match_tickers, tag_macro
from .universe import UNIVERSE

log = logging.getLogger(__name__)
_lock = threading.Lock()  # one sync at a time (in-memory)
_last_manual = 0.0


def _iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sync_prices(provider=None) -> dict:
    provider = provider or deps.get_provider()
    tickers = [u["ticker"] for u in UNIVERSE]
    try:
        bars, errors = provider.fetch_histories(tickers)
    except Exception as e:  # noqa: BLE001
        bars, errors = {}, {t: f"provider failed: {e}" for t in tickers}
    quotes: dict = {}
    recon_report: dict = {}
    from .providers.market_data import YahooFinanceEGXProvider
    if isinstance(provider, YahooFinanceEGXProvider) and get_settings().price_crosscheck:
        try:
            from .providers.verified import reconcile
            rec = reconcile(tickers, bars, errors)
            quotes, recon_report = rec["quotes"], rec["report"]
            for t, rb in rec["bars"].items():
                if len(rb) >= 20:
                    bars[t] = rb[-260:]
                    errors.pop(t, None)
        except Exception as e:  # noqa: BLE001
            log.warning("price reconciliation failed, using yahoo only: %s", e)
    live, cached = 0, 0
    with session_scope() as s:
        for t in tickers:
            row = s.get(StockCache, t)
            if t in bars:
                b = bars[t]
                last, prev = b[-1], (b[-2] if len(b) > 1 else b[-1])
                if row is None:
                    row = StockCache(ticker=t)
                    s.add(row)
                row.bars = b
                row.price = last["close"]
                row.prev_close = prev["close"]
                row.change_pct = round((last["close"] / prev["close"] - 1) * 100, 2) if prev["close"] else 0.0
                row.volume = last["volume"]
                row.indicators = compute_indicators(b)
                q = quotes.get(t)
                if q and q.get("price"):
                    row.price = q["price"]
                    if q.get("prevClose"):
                        row.prev_close = q["prevClose"]
                    if q.get("changePct") is not None:
                        row.change_pct = q["changePct"]
                    if q.get("volume") is not None:
                        row.volume = q["volume"]
                    row.indicators = {**row.indicators, "marketCapTv": q.get("marketCap"), "verification": {k: q[k] for k in (
                        "sources", "verified", "maxDeviation", "yahooCheck", "historyFrom", "notes", "sessionDate")}}
                    row.source = "tradingview+yahoo+stockanalysis"
                row.source = row.source if (quotes.get(t) or {}).get("price") else provider.name
                row.last_bar_date = last["date"]
                row.fetched_at = utcnow()
                row.last_error = ""
                live += 1
            else:
                msg = errors.get(t, "no data")
                log.warning("price sync: %s fell back to cache (%s)", t, msg)
                if row is not None:
                    row.last_error = msg[:300]
                cached += 1
        ok = live > 0
        record_health(s, provider.name, "prices", ok, "" if ok else "; ".join(sorted(set(errors.values())))[:300])
        if ok:
            set_meta(s, "lastPriceSync", _iso())
        set_meta(s, "lastPriceSyncAttempt", _iso())
    if recon_report:
        with session_scope() as s:
            set_meta(s, "priceCheck", json.dumps(recon_report))
    return {"live": live, "fallback": cached, "check": recon_report, "errors": {k: v for k, v in list(errors.items())[:10]}}


def sync_market_list() -> dict:
    """The whole EGX list in one request; the wide screener reads this table."""
    from .providers.stockanalysis import StockAnalysis
    rows = StockAnalysis().list_market()
    if not rows:
        return {"rows": 0, "error": "market list unavailable"}
    as_of = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")
    with session_scope() as s:
        for r in rows:
            row = s.get(MarketRow, r["ticker"]) or MarketRow(ticker=r["ticker"])
            row.name = r["name"][:160]
            row.price = r["price"] or 0.0
            row.change_pct = r["changePct"] or 0.0
            row.market_cap = r["marketCap"]
            row.revenue = r.get("revenue")
            row.as_of, row.source, row.fetched_at = as_of, r["source"], utcnow()
            s.merge(row)
        record_health(s, "stockanalysis-list", "market", True, "")
        set_meta(s, "lastMarketListSync", _iso())
    return {"rows": len(rows), "asOf": as_of}


def sync_fundamentals(fp=None) -> dict:
    fp = fp or deps.get_fundamentals_provider()
    tickers = [u["ticker"] for u in UNIVERSE]
    data, errors = fp.fetch(tickers)
    with session_scope() as s:
        for t, d in data.items():
            row = s.get(FundamentalsRow, t) or FundamentalsRow(ticker=t)
            row.data, row.fetched_at = d, utcnow()
            s.merge(row)
        record_health(s, fp.name, "fundamentals", bool(data), "" if data else "; ".join(sorted(set(errors.values())))[:300])
        if data:
            set_meta(s, "lastFundamentalsSync", _iso())
    return {"updated": len(data), "missing": sorted(errors)}


def sync_indices() -> dict:
    """Official EGX 30 level. Yahoo gives the latest level and the previous close, no daily history."""
    from .providers.yahoo_client import YahooClient
    client = YahooClient()
    out = []
    for key, symbol, name in (("egx30", "^CASE30", "مؤشر EGX 30"),):
        try:
            got = client.chart(symbol, range_="5d", interval="1d")
            meta = got.get("meta") or {}
            price = meta.get("regularMarketPrice")
            prev = meta.get("chartPreviousClose") or meta.get("previousClose")
            if price is None:
                raise RuntimeError("no index level")
            change = round((price / prev - 1) * 100, 2) if prev else None
            with session_scope() as s:
                row = s.get(MarketIndexRow, key) or MarketIndexRow(key=key)
                row.symbol, row.name_ar = symbol, name
                row.price, row.prev_close, row.change_pct = float(price), float(prev) if prev else None, change
                row.as_of = (got.get("bars") or [{}])[-1].get("date", "")
                row.fetched_at = utcnow()
                s.merge(row)
                record_health(s, f"index:{key}", "index", True, "")
            out.append({"key": key, "price": price, "changePct": change})
        except Exception as e:  # noqa: BLE001
            log.warning("index sync failed for %s: %s", symbol, e)
            with session_scope() as s:
                record_health(s, f"index:{key}", "index", False, str(e)[:200])
    return {"indices": out}


def sync_macro(macro=None) -> dict:
    macro = macro or deps.get_macro_provider()
    quotes, err = macro.fetch()
    with session_scope() as s:
        for q in quotes:
            row = s.get(MacroQuoteRow, q["key"]) or MacroQuoteRow(key=q["key"])
            row.symbol, row.name_ar, row.price, row.change_pct, row.as_of, row.fetched_at = q["symbol"], q["nameAr"], q["price"], q["changePct"], q["asOf"], utcnow()
            s.merge(row)
        record_health(s, macro.name, "macro", bool(quotes), err)
        if quotes:
            set_meta(s, "lastMacroSync", _iso())
    return {"benchmarks": len(quotes), "error": err}


def sync_news(news=None) -> dict:
    news = news or deps.get_news_provider()
    st = get_settings()
    stock_items, e1 = news.fetch_all(st.news_feed_urls)
    glob_items, e2 = news.fetch_all(st.global_feed_urls)
    errors = {**e1, **e2}
    added_stock = added_macro = 0
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    with session_scope() as s:
        for url in st.news_feed_urls + st.global_feed_urls:
            record_health(s, url, "rss", url not in errors, errors.get(url, ""))
        for it in stock_items:
            if it.published < cutoff:
                continue
            text = f"{it.title}. {it.summary}"
            for t in match_tickers(text):
                rid = f"{it.id}-{t}"
                if s.get(NewsRow, rid):
                    continue
                a = analyze_local(it.title, it.summary)
                s.add(NewsRow(id=rid, ticker=t, title=it.title, date=it.published.strftime("%Y-%m-%d"), source=it.source, kind="خبر",
                              impact=a.impact, direction=a.direction, key_figure=a.key_metric, valuation=a.valuation_impact, url=it.url, origin="rss"))
                added_stock += 1
        seen = set()
        for it in stock_items + glob_items:
            if it.published < cutoff or it.id in seen:
                continue
            seen.add(it.id)
            text = f"{it.title}. {it.summary}"
            rules = tag_macro(text)
            if not rules or s.get(MacroNewsRow, it.id):
                continue
            a = analyze_local(it.title, it.summary)
            sectors = list(dict.fromkeys(x for r in rules for x in r["sectors"]))
            tickers = list(dict.fromkeys(x for r in rules for x in r["tickers"]))
            s.add(MacroNewsRow(id=it.id, category=rules[0]["category"], title=it.title, summary=it.summary[:400],
                               timestamp=it.published.strftime("%Y-%m-%d %H:%M"),
                               direction="positive" if a.impact >= 2 else "negative" if a.impact <= -2 else "mixed",
                               sectors=sectors, tickers=tickers, source=it.source, url=it.url))
            added_macro += 1
        s.execute(delete(NewsRow).where(NewsRow.origin == "rss", NewsRow.date < cutoff.strftime("%Y-%m-%d")))
        s.execute(delete(MacroNewsRow).where(MacroNewsRow.timestamp < cutoff.strftime("%Y-%m-%d")))
        ok = len(errors) < len(st.news_feed_urls) + len(st.global_feed_urls)
        if ok:
            set_meta(s, "lastNewsSync", _iso())
        set_meta(s, "lastNewsSyncAttempt", _iso())
    return {"stockNewsAdded": added_stock, "macroNewsAdded": added_macro, "failedFeeds": errors}


def run_sync(kind: str = "all") -> dict:
    """kind: prices | news | all. Skips (returns status=busy) when another sync is running."""
    if not _lock.acquire(blocking=False):
        return {"status": "busy"}
    try:
        out: dict = {"status": "ok"}
        with session_scope() as s:
            set_meta(s, "syncStatus", "running")
        if kind in ("prices", "all"):
            out["prices"] = sync_prices()
            with session_scope() as s:
                last = get_meta(s, "lastFundamentalsSync")
            stale = (not last) or (datetime.now(timezone.utc) - datetime.fromisoformat(last)) > timedelta(hours=20)
            if not stale and get_settings().price_crosscheck:
                with session_scope() as s2:
                    rows = [f.data or {} for f in s2.scalars(select(FundamentalsRow))]
                stale = not any(r.get("extraSource") for r in rows)  # new sources not pulled yet
            if stale:
                out["fundamentals"] = sync_fundamentals()
        if kind in ("prices", "all"):
            out["indices"] = sync_indices()
            try:
                out["marketList"] = sync_market_list()
            except Exception as e:  # noqa: BLE001
                log.warning("market list sync failed: %s", e)
                out["marketList"] = {"error": str(e)[:120]}
            try:
                from .sectors import sync_sectors
                out["sectors"] = sync_sectors()
            except Exception as e:  # noqa: BLE001
                log.warning("sector sync failed: %s", e)
                out["sectors"] = {"error": str(e)[:120]}
        if kind in ("news", "all"):
            out["macro"] = sync_macro()
            out["news"] = sync_news()
        with session_scope() as s:
            set_meta(s, "syncStatus", "idle")
            set_meta(s, "lastSyncAt", _iso())
        return out
    except Exception as e:  # noqa: BLE001
        log.exception("sync failed")
        with session_scope() as s:
            set_meta(s, "syncStatus", f"error: {e}"[:200])
        return {"status": "error", "error": str(e)}
    finally:
        _lock.release()


def manual_sync() -> tuple[dict, int]:
    """Rate limited to once per cooldown. Returns (payload, retry_after_seconds_or_0)."""
    global _last_manual
    cd = get_settings().manual_sync_cooldown_seconds
    now = time.monotonic()
    if _last_manual and now - _last_manual < cd:
        return {"status": "rate_limited"}, int(cd - (now - _last_manual)) + 1
    _last_manual = now
    return run_sync("all"), 0
