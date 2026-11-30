from __future__ import annotations

import hashlib
import html
import logging
import re
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable

import feedparser
import httpx
from bs4 import BeautifulSoup

log = logging.getLogger(__name__)
UA = {"User-Agent": "Mozilla/5.0 (compatible; BouslaEGXPro/2.0)"}


@dataclass
class RawItem:
    id: str
    title: str
    summary: str
    url: str
    published: datetime
    source: str


def _clean(s: str) -> str:
    if not s:
        return ""
    txt = BeautifulSoup(html.unescape(s), "html.parser").get_text(" ")
    return re.sub(r"\s+", " ", txt).strip()


def parse_feed(content: bytes | str, fallback_source: str = "") -> list[RawItem]:
    d = feedparser.parse(content)
    src = (d.feed.get("title") if getattr(d, "feed", None) else "") or fallback_source
    items = []
    for e in d.entries:
        title = _clean(e.get("title", ""))
        if not title:
            continue
        link = e.get("link", "")
        t = e.get("published_parsed") or e.get("updated_parsed")
        pub = datetime(*t[:6], tzinfo=timezone.utc) if t else datetime.now(timezone.utc)
        rid = hashlib.sha1((link or title).encode("utf8")).hexdigest()[:24]
        items.append(RawItem(rid, title, _clean(e.get("summary", ""))[:1500], link, pub, src))
    return items


class RssNewsProvider:
    name = "rss"

    def __init__(self, fetcher: Callable[[str], bytes] | None = None, timeout: float = 15.0):
        self.timeout = timeout
        self.fetcher = fetcher or self._http_get

    def _http_get(self, url: str) -> bytes:
        r = httpx.get(url, headers=UA, timeout=self.timeout, follow_redirects=True)
        r.raise_for_status()
        return r.content

    def fetch_all(self, urls: list[str]) -> tuple[list[RawItem], dict[str, str]]:
        """Fetch every feed. One bad feed never stops the others. Returns (items, errors_by_url)."""
        items: list[RawItem] = []
        errors: dict[str, str] = {}
        for u in urls:
            try:
                got = parse_feed(self.fetcher(u), u)
                if not got:
                    errors[u] = "feed parsed but contained no entries"
                items.extend(got)
            except Exception as e:  # noqa: BLE001
                errors[u] = str(e)[:300]
        return items, errors
