from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import deps, stocks as stocks_svc, sync as sync_svc
from ..config import get_settings
from ..db.models import FundamentalsRow, MarketIndexRow, MarketRow, NewsRow, SourceHealth, StockCache
from ..db.session import get_db, get_meta
from ..db.session import session_scope as session_scope_db
from ..engine.disclosure_analyzer import analyze
from ..universe import BY_TICKER, UNIVERSE

router = APIRouter(prefix="/api")

CHAT_SYSTEM = ("أنت محلل أسواق مساعد داخل تطبيق بوصلة السوق Pro للبورصة المصرية. أجب بالعربية المصرية المبسطة، "
               "واعتمد فقط على بيانات اللقطة المرفقة، ولا تقدّم نصيحة مالية مرخصة. اذكر الأرقام والأسباب باختصار.")


@router.get("/health")
def health(db: Session = Depends(get_db)):
    st = get_settings()
    caches = list(db.scalars(select(StockCache)))
    live = sum(1 for c in caches if c.bars and not c.last_error)
    cached = sum(1 for c in caches if c.bars and c.last_error)
    sources = [{"name": h.name, "kind": h.kind, "ok": h.ok_count, "fail": h.fail_count,
                "lastOkAt": h.last_ok_at.isoformat() if h.last_ok_at else None, "lastError": h.last_error}
               for h in db.scalars(select(SourceHealth))]
    provider = deps.get_provider().name
    funds = list(db.scalars(select(FundamentalsRow)))
    pe_count = sum(1 for f in funds if (f.data or {}).get("eps"))
    idx = db.get(MarketIndexRow, "egx30")
    return {
        "status": "ok", "db": "ok", "provider": provider,
        "lastPriceSync": get_meta(db, "lastPriceSync") or None, "lastNewsSync": get_meta(db, "lastNewsSync") or None,
        "lastMacroSync": get_meta(db, "lastMacroSync") or None, "lastFundamentalsSync": get_meta(db, "lastFundamentalsSync") or None, "lastSyncAt": get_meta(db, "lastSyncAt") or None,
        "syncStatus": get_meta(db, "syncStatus", "idle"),
        "liveTickers": live, "cachedTickers": cached, "unavailableTickers": len(UNIVERSE) - live - cached, "totalTickers": len(UNIVERSE),
        "llmEnabled": st.llm_enabled, "sources": sources,
        "priceCheck": json.loads(get_meta(db, "priceCheck") or "null"),
        "fundamentalsTickers": pe_count, "epsTickers": pe_count,
        "index": {"key": "egx30", "price": idx.price, "changePct": idx.change_pct, "asOf": idx.as_of} if idx else None,
    }


@router.get("/market/overview")
def market_overview(db: Session = Depends(get_db)):
    return stocks_svc.market_overview(db)


@router.get("/market/series")
def market_series(days: int = 120, db: Session = Depends(get_db)):
    """Computed equal-weighted market index built from the real daily closes we hold."""
    return stocks_svc.market_series(db, max(5, min(days, 400)))


@router.get("/compare")
def compare(tickers: str = "", days: int = 252, db: Session = Depends(get_db)):
    wanted = [t.strip().upper() for t in tickers.split(",") if t.strip()]
    wanted = [t for t in wanted if t in BY_TICKER][:6]
    return stocks_svc.compare(db, wanted, max(5, min(days, 400)))


@router.get("/analytics/correlation")
def analytics_correlation(tickers: str = "", days: int = 126, db: Session = Depends(get_db)):
    """Return correlation of daily returns. Without tickers, every tracked stock that has stored prices."""
    wanted = [t.strip().upper() for t in tickers.split(",") if t.strip()] or [u["ticker"] for u in UNIVERSE]
    return stocks_svc.correlation(db, wanted[:40], max(30, min(days, 400)))


@router.get("/market/all")
def market_all(search: str = "", sort: str = "market_cap", limit: int = 400, db: Session = Depends(get_db)):
    """Whole EGX list. Rows that are also tracked (deep analytics) carry the checked price and a verified flag."""
    rows = list(db.scalars(select(MarketRow)))
    cache = {c.ticker: c for c in db.scalars(select(StockCache))}
    q = search.strip().lower()
    out = []
    for r in rows:
        c = cache.get(r.ticker)
        deep = bool(c and c.bars)
        ind = (c.indicators or {}) if c else {}
        price = c.price if deep else r.price
        chg = c.change_pct if deep else r.change_pct
        if q and q not in r.ticker.lower() and q not in r.name.lower():
            continue
        out.append({"ticker": r.ticker, "name": r.name, "price": price, "changePct": chg,
                    "marketCap": ind.get("marketCapTv") or r.market_cap,
                    "revenue": r.revenue, "deep": deep, "index": BY_TICKER[r.ticker]["index"] if r.ticker in BY_TICKER else None,
                    "sector": BY_TICKER[r.ticker]["sector"] if r.ticker in BY_TICKER else None,
                    "nameAr": BY_TICKER[r.ticker]["nameAr"] if r.ticker in BY_TICKER else None,
                    "verified": bool((ind.get("verification") or {}).get("verified")) if deep else None,
                    "asOf": (c.last_bar_date if deep else r.as_of)})
    key = {"market_cap": lambda x: x["marketCap"] or 0, "change": lambda x: x["changePct"] or 0,
           "price": lambda x: x["price"] or 0, "ticker": lambda x: x["ticker"]}.get(sort, lambda x: x["marketCap"] or 0)
    out.sort(key=key, reverse=sort != "ticker")
    return {"count": len(out), "rows": out[:max(1, min(limit, 400))]}


@router.get("/data/health")
def data_health(db: Session = Depends(get_db)):
    """Where every number comes from, when it was refreshed, and what disagrees."""
    caches = list(db.scalars(select(StockCache)))
    rows = []
    for c in caches:
        v = (c.indicators or {}).get("verification") or {}
        rows.append({"ticker": c.ticker, "price": c.price, "asOf": c.last_bar_date, "source": c.source,
                     "verified": v.get("verified"), "sources": v.get("sources") or [], "notes": v.get("notes") or [],
                     "error": c.last_error or None})
    rows.sort(key=lambda r: (bool(r["verified"]), r["ticker"]))
    return {"session": next((r["sources"][0]["date"] for r in rows if r["sources"]), None),
            "lastPriceSync": get_meta(db, "lastPriceSync"), "lastFundamentalsSync": get_meta(db, "lastFundamentalsSync"),
            "lastMarketListSync": get_meta(db, "lastMarketListSync"), "lastNewsSync": get_meta(db, "lastNewsSync"),
            "priceCheck": json.loads(get_meta(db, "priceCheck") or "null"),
            "marketRows": len(list(db.scalars(select(MarketRow)))),
            "tracked": len(rows), "verified": sum(1 for r in rows if r["verified"]),
            "issues": [r for r in rows if not r["verified"] or r["error"]],
            "sources": [{"name": h.name, "kind": h.kind, "ok": h.ok_count, "fail": h.fail_count,
                         "lastOkAt": h.last_ok_at.isoformat() if h.last_ok_at else None, "lastError": h.last_error}
                        for h in db.scalars(select(SourceHealth))]}


@router.get("/stocks")
def stocks(index: str | None = None, sector: str | None = None, search: str | None = None, db: Session = Depends(get_db)):
    return stocks_svc.list_stocks(db, index, sector, search)


@router.get("/stocks/{ticker}")
def stock_detail(ticker: str, db: Session = Depends(get_db)):
    t = ticker.upper()
    u = BY_TICKER.get(t)
    c = db.get(StockCache, t)
    if u is None:
        # Not in the tracked universe: build it on demand from the same sources (cached 10 minutes).
        mr = db.get(MarketRow, t)
        if mr is None:
            raise HTTPException(404, "ticker not listed")
        u = {"ticker": t, "nameAr": mr.name, "index": "EGX", "sector": ""}
        stale = c is None or not c.bars or (c.fetched_at and (datetime.now(timezone.utc) - c.fetched_at.replace(tzinfo=timezone.utc)).total_seconds() > 600)
        if stale:
            try:
                from ..engine.indicators import compute_indicators
                from ..providers.yahoo_client import YahooClient
                from ..providers.stockanalysis import StockAnalysis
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
                    raise HTTPException(404, "no usable history for this ticker")
                with session_scope_db() as s2:
                    row = s2.get(StockCache, t) or StockCache(ticker=t)
                    row.bars = bars[-260:]
                    row.price = q.get("price") or bars[-1]["close"]
                    row.prev_close = (q["price"] - q["change"]) if q.get("change") is not None else bars[-2]["close"]
                    row.change_pct = q.get("changePct") or 0.0
                    row.volume = bars[-1].get("volume") or 0.0
                    row.indicators = compute_indicators(row.bars)
                    row.source, row.last_bar_date, row.fetched_at, row.last_error = "on-demand", bars[-1]["date"], datetime.now(timezone.utc), ""
                    s2.merge(row)
                try:
                    from ..providers.fundamentals_provider import sa_overlay
                    merged = sa_overlay(sa, t, ((db.get(FundamentalsRow, t) or FundamentalsRow(ticker=t)).data or {}))
                    if merged:
                        with session_scope_db() as s3:
                            fr = s3.get(FundamentalsRow, t) or FundamentalsRow(ticker=t)
                            fr.data = merged
                            fr.fetched_at = datetime.now(timezone.utc)
                            s3.merge(fr)
                except Exception:  # noqa: BLE001  fundamentals are optional for on-demand tickers
                    pass
                db.expire_all()
                c = db.get(StockCache, t)
            except HTTPException:
                raise
            except Exception as e:  # noqa: BLE001
                raise HTTPException(503, f"could not load this ticker now: {e}") from e
    if c is None or not c.bars:
        raise HTTPException(404, "no market data cached for this ticker yet")
    f = db.get(FundamentalsRow, t)
    d = stocks_svc.stock_dict(u, c, f.data if f else None)
    d["bars"] = c.bars
    d["financials"] = (f.data or {}).get("financials") if f else None
    d["dividends"] = (f.data or {}).get("dividends") if f else None
    d["news"] = [stocks_svc.news_dict(n) for n in db.scalars(
        select(NewsRow).where(NewsRow.ticker == t).order_by(NewsRow.date.desc(), NewsRow.created_at.desc()))]
    return d


class DisclosureIn(BaseModel):
    ticker: str
    title: str = Field(default="", max_length=500)
    rawText: str = Field(default="", max_length=20000)
    source: str = Field(default="إدخال يدوي", max_length=120)


@router.post("/disclosures/analyze")
def analyze_disclosure(body: DisclosureIn, db: Session = Depends(get_db)):
    t = body.ticker.strip().upper()
    if t not in BY_TICKER:
        raise HTTPException(422, "unknown ticker")
    if not body.title.strip() and not body.rawText.strip():
        raise HTTPException(422, "title or rawText is required")
    title = body.title.strip() or body.rawText.strip().split("\n")[0][:140]
    a = analyze(title, body.rawText, deps.get_llm())
    now = datetime.now(timezone.utc)
    nid = "m-" + hashlib.sha1(f"{t}{title}{now.isoformat()}".encode("utf8")).hexdigest()[:16]
    row = NewsRow(id=nid, ticker=t, title=title, date=now.strftime("%Y-%m-%d"), source=body.source or "إدخال يدوي",
                  kind="إفصاح" if body.rawText.strip() else "خبر", impact=a.impact, direction=a.direction,
                  key_figure=a.key_metric, valuation=a.valuation_impact, origin="manual")
    db.add(row)
    db.flush()
    out = stocks_svc.news_dict(row)
    out["analysis"]["mode"] = a.mode
    out["analysis"]["impact"] = a.impact
    return out


@router.get("/macro")
def macro(db: Session = Depends(get_db)):
    return stocks_svc.macro_payload(db)


@router.post("/sync/now")
def sync_now():
    payload, retry = sync_svc.manual_sync()
    if retry:
        return JSONResponse(status_code=429, content={**payload, "retryAfterSeconds": retry}, headers={"Retry-After": str(retry)})
    if payload.get("status") == "busy":
        return JSONResponse(status_code=409, content=payload)
    return payload


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    contextSnapshot: dict = Field(default_factory=dict)


@router.post("/chat")
def chat(body: ChatIn):
    llm = deps.get_llm()
    if llm is None:
        return {"mode": "local", "reply": None, "reason": "LLM not configured on server"}
    ctx = json.dumps(body.contextSnapshot, ensure_ascii=False)
    if len(ctx) > 300_000:
        raise HTTPException(413, "contextSnapshot too large")
    try:
        reply = llm.complete(CHAT_SYSTEM, f"بيانات التطبيق (JSON):\n{ctx}\n\nالسؤال: {body.message}")
        return {"mode": "llm", "reply": reply}
    except Exception as e:  # noqa: BLE001
        return {"mode": "local", "reply": None, "reason": f"LLM error: {e}"[:200]}
