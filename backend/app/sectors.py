"""Sector classification for stocks outside the hand-made universe.

Source: the company profile page on StockAnalysis gives the company's SIC code (the US Standard Industrial
Classification, a public government scheme) and its industry text. We map the SIC code to an Arabic sector label.
Nothing is guessed: a stock whose profile has no usable SIC code or industry stays "غير مصنف".
"""
from __future__ import annotations

import json
import logging
import re

from .db.session import get_meta, session_scope, set_meta

log = logging.getLogger(__name__)

META_KEY = "sectorsMap"

# (first, last) 4-digit SIC ranges, checked in order; the first match wins.
_SIC_RANGES: list[tuple[int, int, str]] = [
    (2833, 2836, "رعاية صحية"), (3841, 3851, "رعاية صحية"), (5122, 5122, "رعاية صحية"), (8000, 8099, "رعاية صحية"),
    (2870, 2879, "أسمدة وكيماويات"), (2800, 2899, "أسمدة وكيماويات"),
    (1300, 1399, "طاقة وبتروكيماويات"), (2900, 2999, "طاقة وبتروكيماويات"), (4900, 4999, "صناعات وكهرباء"),
    (3241, 3299, "حديد ومواد بناء"), (3300, 3399, "حديد ومواد بناء"), (1400, 1499, "حديد ومواد بناء"), (3200, 3240, "حديد ومواد بناء"),
    (1500, 1799, "عقارات"), (6500, 6599, "عقارات"),
    (6000, 6199, "بنوك"), (6200, 6299, "خدمات مالية"), (6300, 6499, "خدمات مالية"), (6700, 6799, "خدمات مالية"),
    (4800, 4899, "اتصالات وتقنية"), (7370, 7379, "اتصالات وتقنية"), (3570, 3579, "اتصالات وتقنية"), (3660, 3679, "اتصالات وتقنية"),
    (100, 999, "أغذية ومشروبات"), (2000, 2199, "أغذية ومشروبات"), (5140, 5149, "أغذية ومشروبات"), (5400, 5499, "أغذية ومشروبات"),
    (2200, 2399, "سلع استهلاكية ونسيج"), (3100, 3199, "سلع استهلاكية ونسيج"), (5000, 5999, "سلع استهلاكية ونسيج"),
    (2400, 2799, "صناعات وكهرباء"), (3000, 3099, "صناعات وكهرباء"), (3400, 3999, "صناعات وكهرباء"),
    (4000, 4799, "نقل وخدمات"), (7000, 7369, "سياحة وخدمات"), (7380, 7999, "تعليم وخدمات"), (8100, 8999, "تعليم وخدمات"),
]


def sector_from_sic(code: str | int | None) -> str | None:
    try:
        n = int(str(code).strip())
    except (TypeError, ValueError):
        return None
    for lo, hi, label in _SIC_RANGES:
        if lo <= n <= hi:
            return label
    return None


def parse_profile(text: str) -> dict:
    """Pull the industry text and SIC code out of a flattened profile page."""
    out: dict = {}
    m = re.search(r"SIC Code\s*[:\s]\s*(\d{3,4})", text)
    if m:
        out["sic"] = m.group(1)
    m = re.search(r"Founded\s+\d{4}\s+Industry\s+(.+?)\s+(?:CEO|Employees|Website|Address|Ticker Symbol|Name Position)", text) \
        or re.search(r"Country\s+\w+\s+Industry\s+(.+?)\s+(?:CEO|Employees|Founded|Website|Address|Ticker Symbol|Name Position)", text)
    if m:
        out["industry"] = m.group(1).strip()[:120]
    return out


def load_map() -> dict:
    with session_scope() as s:
        raw = get_meta(s, META_KEY, "{}")
    try:
        m = json.loads(raw)
    except ValueError:
        return {}
    for v in m.values():  # an early parser read the site menu as the industry: never show that
        if "Stock Lists" in (v.get("industry") or ""):
            v.pop("industry", None)
    return m


def sync_sectors(limit: int = 30) -> dict:
    """Fetch the profile for up to `limit` stocks that have no sector yet. Safe to call every sync cycle."""
    from . import stocks as stocks_svc  # noqa: F401 - keeps import order explicit
    from .db.models import MarketRow
    from .providers.stockanalysis import StockAnalysis
    from .universe import BY_TICKER
    from sqlalchemy import select

    current = load_map()
    with session_scope() as s:
        tickers = [m.ticker for m in s.scalars(select(MarketRow)) if m.ticker not in BY_TICKER]
    todo = [t for t in tickers if t not in current][:limit]
    if not todo:
        return {"fetched": 0, "pending": 0, "total": len(current)}
    prov = StockAnalysis()
    got = failed = 0
    for t in todo:
        try:
            text = prov.company_profile_text(t)
            info = parse_profile(text)
            info["sector"] = sector_from_sic(info.get("sic"))
            current[t] = info
            got += 1
        except Exception as e:  # noqa: BLE001
            failed += 1
            log.warning("sector profile failed for %s: %s", t, e)
            if failed >= 5 and not got:
                break  # source unreachable: stop early, retry next cycle
    with session_scope() as s:
        set_meta(s, META_KEY, json.dumps(current, ensure_ascii=False))
    return {"fetched": got, "failed": failed, "pending": max(0, len(tickers) - len(current)), "total": len(current)}
