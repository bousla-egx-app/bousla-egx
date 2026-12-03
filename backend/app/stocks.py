"""Build frontend-shaped Stock / NewsItem / MacroEvent payloads from the DB."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from .db.models import FundamentalsRow, MarketRow, MacroNewsRow, MacroQuoteRow, MarketIndexRow, NewsRow, StockCache
from .engine.technicals import summarize
from .universe import BY_TICKER, UNIVERSE


UNCLASSIFIED = "غير مصنف"


def news_dict(n: NewsRow) -> dict:
    return {"id": n.id, "ticker": n.ticker, "title": n.title, "date": n.date, "source": n.source, "kind": n.kind,
            "impact": n.impact, "url": n.url, "origin": n.origin,
            "points": {"direction": n.direction, "keyFigure": n.key_figure, "valuation": n.valuation},
            "analysis": {"direction": n.direction, "keyMetric": n.key_figure, "valuationImpact": n.valuation}}


def stock_dict(u: dict, c: StockCache, fund: dict | None = None) -> dict:
    fund = fund or {}
    ind = c.indicators or {}
    price = c.price
    rsi = ind.get("rsi") if ind.get("rsi") is not None else 50.0
    ma20 = ind.get("ma20") or price
    ma50 = ind.get("ma50") or ma20
    support = ind.get("support") or price * 0.97
    resistance = ind.get("resistance") or price * 1.03
    atr = ind.get("atr14")
    # Heuristic levels (support/resistance widened by ATR). They are not analyst targets.
    target = round(max(resistance * 1.06, price + 2 * atr) if atr else max(resistance, price) * 1.06, 2)
    stop = round(min(support * 0.985, price - 1.5 * atr) if atr else min(support * 0.985, price * 0.95), 2)

    # Multiples computed against the live price from the published EPS / book value,
    # so a stale Yahoo quote can never make P/E or P/B wrong.
    eps = fund.get("eps")
    book = fund.get("bookValue")
    # Yahoo's feed for this symbol was found frozen/wrong (see verification): its EPS/book are in the
    # same broken data set, so multiples built on them would be fiction. Hide rather than guess.
    broken = any("frozen" in n for n in ((ind.get("verification") or {}).get("notes") or []))
    if broken and fund.get("extraSource") != "stockanalysis":
        eps = book = None
        fund = {k: v for k, v in fund.items() if k not in ("pe", "eps", "bookValue", "shares", "dividendYield")}
    shares = fund.get("shares")
    pe = round(price / eps, 2) if eps and eps > 0 and price else fund.get("pe")
    pb = round(price / book, 2) if book and book > 0 and price else None
    market_cap = ind.get("marketCapTv") or (fund.get("marketCap") if fund.get("marketCap") is not None else (round(shares * price) if shares else None))

    return {
        "ticker": u["ticker"], "nameAr": u["nameAr"], "index": u["index"], "sector": u["sector"],
        "price": price, "prevClose": c.prev_close, "changePct": c.change_pct, "volume": c.volume,
        "avgVolume20": ind.get("avgVolume20") or c.volume, "volumeSpikeRatio": ind.get("volumeSpikeRatio"),
        "pe": pe, "pb": pb, "eps": eps, "dividendYield": fund.get("dividendYield"), "marketCap": market_cap,
        # Yahoo has no ROE / debt / growth for EGX. Null, never invented.
        "revenueGrowth": fund.get("revenueGrowthForecast3y"), "debtToEquity": fund.get("debtToEquity"), "roe": fund.get("roe"),
        "roa": fund.get("roa"), "profitMargin": fund.get("profitMargin"), "operatingMargin": fund.get("operatingMargin"),
        "payoutRatio": fund.get("payoutRatio"), "priceTarget": fund.get("priceTarget"), "priceTargetUpside": fund.get("priceTargetUpside"),
        "analystConsensus": fund.get("analystConsensus"), "analystCount": fund.get("analystCount"), "beta": fund.get("beta"),
        "epsGrowthForecast": fund.get("epsGrowthForecast3y"), "forwardPe": fund.get("forwardPe"),
        "earningsDate": fund.get("earningsDate"), "exDividendDate": fund.get("exDividendDate"),
        "rsi": rsi, "ma20": ma20, "ma50": ma50, "ma100": ind.get("ma100"), "ma200": ind.get("ma200"),
        "ema20": ind.get("ema20"), "support": support, "resistance": resistance,
        "target": target, "stopLoss": stop,
        "high52": ind.get("high52"), "low52": ind.get("low52"), "rangePos52": ind.get("rangePos52"),
        "atr14": atr, "volatility20": ind.get("volatility20"),
        "r1w": ind.get("r1w"), "r1m": ind.get("r1m"), "r3m": ind.get("r3m"), "r6m": ind.get("r6m"), "r1y": ind.get("r1y"),
        "macd": ind.get("macd"), "bollinger": ind.get("bollinger"), "stochastic": ind.get("stochastic"),
        "adx14": ind.get("adx14"), "williamsR": ind.get("williamsR"), "cci20": ind.get("cci20"),
        "technical": summarize(ind, price),
        "history": ind.get("history30") or [price],
        "barCount": ind.get("barCount"),
        "eventLabel": None, "eventDate": None,
        "dataSource": "live" if not c.last_error else "cached",
        "provider": c.source, "lastBarDate": c.last_bar_date,
        "verification": ind.get("verification"),
        "fetchedAt": c.fetched_at.isoformat() if c.fetched_at else None,
        "fundamentalsSource": _fund_source_label(fund, eps, book),
        "fundamentalsAsOf": fund.get("asOf"),
    }


def _fund_source_label(fund: dict, eps, book) -> str:
    src = fund.get("source")
    if src == "snapshot":
        return f"أساسيات آخر 12 شهر (تحديث {fund.get('asOf') or 'سابق'})"
    if src == "tradingview":
        return "TradingView (مباشر)"
    if src == "yahoo-quote" or eps is not None or book is not None:
        return "Yahoo (مباشر)"
    return "none"


def list_stocks(db: Session, index: str | None = None, sector: str | None = None, search: str | None = None) -> list[dict]:
    cache = {c.ticker: c for c in db.scalars(select(StockCache))}
    funds = {f.ticker: f.data for f in db.scalars(select(FundamentalsRow))}
    news: dict[str, list[dict]] = {}
    for n in db.scalars(select(NewsRow).order_by(NewsRow.date.desc(), NewsRow.created_at.desc())):
        news.setdefault(n.ticker, []).append(news_dict(n))
    q = (search or "").strip().lower()
    out = []
    for u in UNIVERSE:
        c = cache.get(u["ticker"])
        if c is None or not c.bars:
            continue
        if index and u["index"].lower() != index.lower():
            continue
        if sector and u["sector"] != sector:
            continue
        if q and q not in u["ticker"].lower() and q not in u["nameAr"].lower():
            continue
        d = stock_dict(u, c, funds.get(u["ticker"]))
        d["news"] = news.get(u["ticker"], [])[:10]
        out.append(d)
    from .sectors import load_map
    sector_map = load_map()
    # Listed stocks outside the hand-classified universe: full data once the coverage sync has built it.
    if not index or index.upper() == "EGX":
        names = {m.ticker: m.name for m in db.scalars(select(MarketRow))}
        for t, c in cache.items():
            if t in BY_TICKER or not c.bars or len(c.bars) < 20 or t not in names:
                continue
            sec = (sector_map.get(t) or {}).get("sector") or UNCLASSIFIED
            u = {"ticker": t, "nameAr": names[t], "index": "EGX", "sector": sec}
            if sector and sector != sec:
                continue
            if q and q not in t.lower() and q not in names[t].lower():
                continue
            d = stock_dict(u, c, funds.get(t))
            d["news"] = []
            out.append(d)
    return out


def market_overview(db: Session) -> dict:
    """Breadth, movers and sector heatmap computed from the same live records the tables use."""
    stocks = list_stocks(db)
    adv = sum(1 for s in stocks if s["changePct"] > 0.05)
    dec = sum(1 for s in stocks if s["changePct"] < -0.05)
    flat = len(stocks) - adv - dec
    by_change = sorted(stocks, key=lambda s: s["changePct"], reverse=True)
    movers = {
        "gainers": [_mover(s) for s in by_change[:5]],
        "losers": [_mover(s) for s in list(reversed(by_change))[:5]],
        "active": [_mover(s) for s in sorted(stocks, key=lambda s: s["volume"] * s["price"], reverse=True)[:5]],
    }
    sectors: dict[str, list[dict]] = {}
    for s in stocks:
        sectors.setdefault(s["sector"], []).append(s)
    sector_rows = []
    for name, rows in sectors.items():
        avg = sum(r["changePct"] for r in rows) / len(rows)
        best = max(rows, key=lambda r: r["changePct"])
        worst = min(rows, key=lambda r: r["changePct"])
        sector_rows.append({"sector": name, "count": len(rows), "avgChangePct": round(avg, 2),
                            "best": best["ticker"], "bestChangePct": best["changePct"],
                            "worst": worst["ticker"], "worstChangePct": worst["changePct"],
                            "avgRsi": round(sum(r["rsi"] for r in rows) / len(rows), 1),
                            "turnover": round(sum(r["volume"] * r["price"] for r in rows))})
    sector_rows.sort(key=lambda r: r["avgChangePct"], reverse=True)
    indices = [{"key": i.key, "nameAr": i.name_ar, "price": i.price, "prevClose": i.prev_close,
                "changePct": i.change_pct, "asOf": i.as_of} for i in db.scalars(select(MarketIndexRow))]
    return {"indices": indices, "breadth": {"advancers": adv, "decliners": dec, "flat": flat, "total": len(stocks)},
            "movers": movers, "sectors": sector_rows,
            "equalWeightChangePct": round(sum(s["changePct"] for s in stocks) / len(stocks), 2) if stocks else None,
            "totalTurnover": round(sum(s["volume"] * s["price"] for s in stocks)),
            "coverage": len(stocks)}


def _mover(s: dict) -> dict:
    return {"ticker": s["ticker"], "nameAr": s["nameAr"], "price": s["price"], "changePct": s["changePct"],
            "volume": s["volume"], "turnover": round(s["volume"] * s["price"]), "rsi": s["rsi"],
            "signal": (s.get("technical") or {}).get("label")}


def macro_payload(db: Session) -> dict:
    bench = [{"key": q.key, "symbol": q.symbol, "nameAr": q.name_ar, "price": q.price, "changePct": q.change_pct,
              "asOf": q.as_of, "fetchedAt": q.fetched_at.isoformat() if q.fetched_at else None}
             for q in db.scalars(select(MacroQuoteRow))]
    order = ["brent", "gold", "usdegp", "us10y", "sp500"]
    bench.sort(key=lambda b: order.index(b["key"]) if b["key"] in order else 99)
    events = []
    for m in db.scalars(select(MacroNewsRow).order_by(MacroNewsRow.timestamp.desc()).limit(40)):
        events.append({"id": m.id, "category": m.category, "title": m.title, "timestamp": m.timestamp, "direction": m.direction,
                       "summary": m.summary or m.title, "sectors": m.sectors, "tickers": m.tickers,
                       "scenarios": [], "source": m.source, "url": m.url, "origin": "live"})
    return {"benchmarks": bench, "events": events}


# --- computed market index and multi-stock comparison -------------------------------
# Yahoo publishes no history for the EGX 30 index, so the app builds its own equal-weighted
# index from the real daily closes it already holds. It is labelled as computed everywhere it
# appears: it is a real average of real prices, not the official index.

def _closes_by_ticker(db: Session) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = {}
    for c in db.scalars(select(StockCache)):
        if not c.bars:
            continue
        out[c.ticker] = {b["date"]: float(b["close"]) for b in c.bars if b.get("close")}
    return out


def _normalized(closes: dict[str, float], dates: list[str]) -> list[dict]:
    """Close series rebased to 100 at the first date in the window, carrying the last price forward.
    A stock that did not trade on the window's first day is seeded with its last close before it,
    so every series starts on the same date and the chart lines stay comparable."""
    series: list[dict] = []
    last: float | None = None
    base: float | None = None
    earlier = [d for d in closes if dates and d < dates[0]]
    if earlier:
        last = closes[max(earlier)]
    for d in dates:
        v = closes.get(d)
        if v is not None:
            last = v
        if last is None:
            continue
        if base is None:
            base = last
        series.append({"date": d, "value": round(last / base * 100, 2)})
    return series


def market_series(db: Session, days: int = 120) -> dict:
    closes = _closes_by_ticker(db)
    if not closes:
        return {"points": [], "changePct": None, "coverage": 0}
    all_dates = sorted({d for m in closes.values() for d in m})
    dates = all_dates[-days:] if days > 0 else all_dates
    per = {t: _normalized(m, dates) for t, m in closes.items()}
    by_date: dict[str, list[float]] = {}
    for t, ser in per.items():
        for p in ser:
            by_date.setdefault(p["date"], []).append(p["value"])
    points = [{"date": d, "value": round(sum(v) / len(v), 2)} for d, v in sorted(by_date.items())]
    change = round(points[-1]["value"] - points[0]["value"], 2) if len(points) > 1 else None
    return {"points": points, "changePct": change, "coverage": len(closes),
            "label": "مؤشر السوق المحسوب (متوسط متساوي الأوزان لأسهم الماسح)"}


def compare(db: Session, tickers: list[str], days: int = 252) -> dict:
    closes = _closes_by_ticker(db)
    if not closes:
        return {"series": [], "market": None}
    all_dates = sorted({d for m in closes.values() for d in m})
    dates = all_dates[-days:] if days > 0 else all_dates
    series = []
    for t in tickers:
        m = closes.get(t)
        u = BY_TICKER.get(t)
        if not m or not u:
            continue
        pts = _normalized(m, dates)
        if len(pts) < 2:
            continue
        series.append({"ticker": t, "nameAr": u["nameAr"], "sector": u["sector"], "points": pts,
                       "changePct": round(pts[-1]["value"] - 100, 2)})
    return {"series": series, "market": market_series(db, days), "days": days}


def correlation(db: Session, tickers: list[str], days: int = 126) -> dict:
    """Pearson correlation of daily returns over the last `days` sessions, from real stored closes.

    A pair only counts dates both stocks traded; pairs with fewer than 20 shared returns come back as null."""
    closes = _closes_by_ticker(db)
    names = [t for t in tickers if t in closes and t in BY_TICKER]
    all_dates = sorted({d for t in names for d in closes[t]})[-(days + 1):]
    rets: dict[str, dict[str, float]] = {}
    for t in names:
        m, prev, out = closes[t], None, {}
        for d in all_dates:
            c = m.get(d)
            if c is None:
                continue
            if prev:
                out[d] = c / prev - 1
            prev = c
        rets[t] = out

    def pearson(a: dict[str, float], b: dict[str, float]):
        ds = sorted(set(a) & set(b))
        n = len(ds)
        if n < 20:
            return None
        xs, ys = [a[d] for d in ds], [b[d] for d in ds]
        mx, my = sum(xs) / n, sum(ys) / n
        sxx = sum((x - mx) ** 2 for x in xs)
        syy = sum((y - my) ** 2 for y in ys)
        if sxx <= 0 or syy <= 0:
            return None
        return round(sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / (sxx * syy) ** 0.5, 3)

    matrix = [[1.0 if i == j else pearson(rets[a], rets[b]) for j, b in enumerate(names)] for i, a in enumerate(names)]
    return {"tickers": names, "names": [BY_TICKER[t]["nameAr"] for t in names], "matrix": matrix,
            "days": days, "from": all_dates[0] if all_dates else None, "to": all_dates[-1] if all_dates else None}
