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
from ..db.models import FundamentalsRow, MarketIndexRow, NewsRow, SourceHealth, StockCache
from ..db.session import get_db, get_meta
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


@router.get("/stocks")
def stocks(index: str | None = None, sector: str | None = None, search: str | None = None, db: Session = Depends(get_db)):
    return stocks_svc.list_stocks(db, index, sector, search)


@router.get("/stocks/{ticker}")
def stock_detail(ticker: str, db: Session = Depends(get_db)):
    t = ticker.upper()
    u = BY_TICKER.get(t)
    if not u:
        raise HTTPException(404, "ticker not in universe")
    c = db.get(StockCache, t)
    if c is None or not c.bars:
        raise HTTPException(404, "no market data cached for this ticker yet")
    from ..db.models import FundamentalsRow
    f = db.get(FundamentalsRow, t)
    d = stocks_svc.stock_dict(u, c, f.data if f else None)
    d["bars"] = c.bars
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
