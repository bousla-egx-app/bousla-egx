"""Price reconciliation across three independent EGX sources.

Why this exists: on 30 Nov the app showed ORAS at 71.05 EGP. The real price was 780.02.
Two separate faults were found:

1. Yahoo's EGX feed publishes a session late. On the morning of 30 Nov its newest bar for
   the 29 Nov session was still empty, so every price in the app was one session old.
2. ORAS.CA on Yahoo is frozen: the same 71.05 close with zero volume for weeks. The real
   stock trades around 780 EGP.

So TradingView's scanner (whole market, current session) is the price of record, Yahoo and
StockAnalysis are used to check it, and StockAnalysis supplies history when Yahoo's series
is broken. Every quote carries the sources that were compared and whether they agree.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

log = logging.getLogger(__name__)

CAIRO = timezone(timedelta(hours=2))  # Egypt has no DST since 2023
# EGX trading days: Sunday..Thursday. Python weekday(): Mon=0 .. Sun=6
_TRADING_DAYS = {6, 0, 1, 2, 3}
OPEN_HHMM = (10, 0)
TOLERANCE = 0.5  # percent; two sources closer than this are "in agreement"
BROKEN = 5.0     # percent; a source this far off is not a stale session, it is broken data


def latest_session_date(now: datetime | None = None) -> str:
    """Date (Cairo) of the most recent EGX session, open or closed."""
    now = (now or datetime.now(timezone.utc)).astimezone(CAIRO)
    d = now.date()
    if now.weekday() in _TRADING_DAYS and (now.hour, now.minute) >= OPEN_HHMM:
        return d.isoformat()
    for _ in range(8):
        d -= timedelta(days=1)
        if d.weekday() in _TRADING_DAYS:
            return d.isoformat()
    return d.isoformat()


def _pct(a: float | None, b: float | None) -> float | None:
    if not a or not b:
        return None
    return round((a / b - 1) * 100, 3)


def reconcile(tickers: list[str], yahoo_bars: dict[str, list[dict]], yahoo_errors: dict[str, str] | None = None,
              check_stockanalysis: bool = True, max_sa_checks: int = 60) -> dict:
    """Return {'quotes': {ticker: quote}, 'bars': {ticker: bars}, 'report': {...}}.

    yahoo_bars is mutated copies only; the caller's dict is left alone.
    """
    from .stockanalysis import StockAnalysis
    from .tv_scanner import TradingViewScanner

    yahoo_errors = yahoo_errors or {}
    session = latest_session_date()
    _tvc = TradingViewScanner()
    tv = _tvc.snapshot()
    tv_err = _tvc.last_error
    sa = StockAnalysis() if check_stockanalysis else None

    quotes: dict[str, dict] = {}
    bars_out: dict[str, list[dict]] = {}
    sa_used = 0

    for t in tickers:
        ybars = [dict(b) for b in (yahoo_bars.get(t) or [])]
        tq = tv.get(t)
        sa_q = None
        if sa is not None:
            try:
                sa_q = sa.quote(t)
            except Exception:  # noqa: BLE001
                sa_q = None
        sa_stale_fix = False
        if sa_q and sa_q.get("price") and ybars and sa_q.get("date") and ybars[-1].get("date") and ybars[-1]["date"] < sa_q["date"]:
            # StockAnalysis stamps today's date on yesterday's price until it updates: if it equals Yahoo's last close,
            # it is that session's price, not the newer one.
            dd = _pct(sa_q["price"], ybars[-1].get("close"))
            if dd is not None and abs(dd) < 0.02:
                sa_q = {**sa_q, "date": ybars[-1]["date"]}
                sa_stale_fix = True
        tv_missing = tq is None
        if tq is None and sa_q and sa_q.get("price"):
            # TradingView unreachable from this host: StockAnalysis becomes the reference quote.
            lastbar = {}
            try:
                hb = sa.history_json(t)
                lastbar = hb[-1] if hb and hb[-1].get("date") == sa_q.get("date") else {}
            except Exception:  # noqa: BLE001
                lastbar = {}
            tq = {"price": sa_q["price"], "changePct": sa_q.get("changePct"),
                  "prevClose": round(sa_q["price"] - sa_q["change"], 4) if sa_q.get("change") is not None else None,
                  "volume": lastbar.get("volume"), "open": lastbar.get("open"), "high": lastbar.get("high"), "low": lastbar.get("low"),
                  "marketCap": None, "sector": "", "name": "", "ref": "stockanalysis"}
        sources: list[dict] = []
        notes: list[str] = []
        fixed_history_from = None
        tq_date = session
        if tq and tq.get("ref") == "stockanalysis" and sa_q and sa_q.get("date"):
            tq_date = sa_q["date"]
        if sa_stale_fix:
            notes.append(f"stockanalysis still shows the {sa_q['date']} close; the {session} close is not available from hosted sources yet")

        # --- is Yahoo's series usable? -------------------------------------
        yahoo_ok = bool(ybars)
        if ybars and tq and tq.get("price"):
            dev = _pct(ybars[-1].get("close"), tq["price"])
            if dev is not None and abs(dev) > BROKEN:
                yahoo_ok = False
                notes.append(f"yahoo series off by {dev:.1f}% vs tradingview (frozen feed)")
        elif not ybars:
            yahoo_ok = False

        # --- history: keep Yahoo, or rebuild from StockAnalysis ------------
        if yahoo_ok:
            bars = ybars
        elif sa is not None and sa_used < max_sa_checks:
            try:
                bars = sa.history_json(t) or sa.history(t, pages=1)
                sa_used += 1
                if bars:
                    fixed_history_from = "stockanalysis"
                    notes.append(f"history rebuilt from stockanalysis ({len(bars)} sessions)")
                else:
                    bars = ybars
            except Exception as e:  # noqa: BLE001
                notes.append(f"stockanalysis history failed: {e}")
                bars = ybars
        else:
            bars = ybars

        if tq and tq.get("price"):
            sources.append({"name": tq.get("ref") or "tradingview", "price": round(tq["price"], 3), "date": tq_date})
            # append the current session if the history stops earlier
            if not bars or bars[-1].get("date") != tq_date:
                bars = bars + [{
                    "date": tq_date,
                    "open": tq.get("open") or tq["price"],
                    "high": tq.get("high") or tq["price"],
                    "low": tq.get("low") or tq["price"],
                    "close": tq["price"],
                    "volume": tq.get("volume") or 0.0,
                }]
            elif bars and bars[-1].get("close") != tq["price"]:
                bars[-1] = {**bars[-1], "close": tq["price"],
                            "high": max(bars[-1].get("high") or 0, tq["price"]),
                            "low": min(bars[-1].get("low") or tq["price"], tq["price"])}

        if ybars:
            sources.append({"name": "yahoo", "price": round(ybars[-1]["close"], 3), "date": ybars[-1].get("date", ""),
                            "ok": yahoo_ok})

        # --- third opinion: StockAnalysis, same session --------------------
        if sa_q and sa_q.get("price") and not (tq and tq.get("ref") == "stockanalysis"):
            sources.append({"name": "stockanalysis", "price": round(sa_q["price"], 3), "date": sa_q.get("date") or ""})
            if sa_q.get("date") and sa_q["date"] != session:
                notes.append(f"stockanalysis session {sa_q['date']} != expected {session}")

        # --- pick the price of record -------------------------------------
        price = prev = change = volume = None
        if tq and tq.get("price"):
            price = tq["price"]
            prev = tq.get("prevClose")
            change = tq.get("changePct")
            volume = tq.get("volume")
        elif bars:
            price = bars[-1]["close"]
            prev = bars[-2]["close"] if len(bars) > 1 else price
            change = round((price / prev - 1) * 100, 2) if prev else 0.0
            volume = bars[-1].get("volume") or 0.0

        # agreement: same-session values from different sources
        same_session = [s for s in sources if s.get("date") == session and s.get("price")]
        deviations = []
        if len(same_session) >= 2:
            base = same_session[0]["price"]
            for s in same_session[1:]:
                d = _pct(s["price"], base)
                if d is not None:
                    deviations.append(abs(d))
        # Yahoo is a session behind by design; compare it with TradingView's previous close
        yahoo_note = ""
        if ybars and tq and tq.get("prevClose"):
            d = _pct(ybars[-1]["close"], tq["prevClose"])
            if d is not None:
                if abs(d) <= TOLERANCE:
                    yahoo_note = f"yahoo agrees on the {ybars[-1].get('date')} close ({d:+.2f}%)"
                else:
                    yahoo_note = f"yahoo close for {ybars[-1].get('date')} is {d:+.2f}% off tradingview's previous close"
        if not yahoo_note and ybars and prev and ybars[-1].get("date") != session:
            d = _pct(ybars[-1]["close"], prev)
            if d is not None:
                yahoo_note = (f"yahoo agrees on the {ybars[-1].get('date')} close ({d:+.2f}%)" if abs(d) <= TOLERANCE
                              else f"yahoo close for {ybars[-1].get('date')} is {d:+.2f}% off the previous close")
        verified = bool(same_session and len(same_session) >= 2 and deviations and max(deviations) <= TOLERANCE)

        quotes[t] = {
            "ticker": t,
            "price": round(price, 4) if price is not None else None,
            "prevClose": round(prev, 4) if prev else None,
            "changePct": round(change, 2) if change is not None else None,
            "volume": volume,
            "marketCap": tq.get("marketCap") if tq else None,
            "sector": tq.get("sector") if tq else "",
            "name": tq.get("name") if tq else "",
            "sessionDate": session,
            "priceDate": tq_date,
            "stale": tq_date != session,
            "sources": sources,
            "verified": verified,
            "maxDeviation": round(max(deviations), 3) if deviations else None,
            "yahooCheck": yahoo_note,
            "historyFrom": fixed_history_from or ("yahoo" if ybars else "none"),
            "notes": notes,
        }
        bars_out[t] = bars

    verified_count = sum(1 for q in quotes.values() if q["verified"])
    report = {
        "session": session,
        "tickers": len(quotes),
        "verified": verified_count,
        "unverified": len(quotes) - verified_count,
        "historyRebuilt": [t for t, q in quotes.items() if q["historyFrom"] == "stockanalysis"],
        "yahooErrors": {k: v for k, v in list(yahoo_errors.items())[:10]},
        "stale": sum(1 for q in quotes.values() if q.get("stale")),
        "tvRows": len(tv),
        "tvError": tv_err,
    }
    return {"quotes": quotes, "bars": bars_out, "report": report}
