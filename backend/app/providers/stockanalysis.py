"""StockAnalysis.com EGX pages: quote, daily history and the full statistics sheet.

Why this source: it publishes Egyptian Exchange quotes *and* a complete fundamentals
sheet (ROE, debt/equity, margins, dividends, analyst target, growth forecasts) that
Yahoo does not carry for EGX. Pages are server-rendered HTML, no key, no login.

Used for
  * a second opinion on every price (verification), and
  * history for symbols where Yahoo's feed is frozen (ORAS was stuck at 71.05 for weeks
    while the real price was ~780), and
  * fundamentals.
"""
from __future__ import annotations

import logging
import re
import time
from html import unescape

import httpx

log = logging.getLogger(__name__)

_BASE = "https://stockanalysis.com/quote/egx/{ticker}"
_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
       "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")

_MONTHS = {m: i for i, m in enumerate(
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], start=1)}

_SUFFIX = {"K": 1e3, "M": 1e6, "B": 1e9, "T": 1e12}


def parse_number(raw: str | None) -> float | None:
    """"140.33B" -> 140330000000.0, "35.69%" -> 35.69, "n/a" -> None, "8,909" -> 8909.0"""
    if raw is None:
        return None
    s = str(raw).strip().replace(",", "").replace("\u2212", "-")
    if not s or s.lower() in ("n/a", "na", "-", "--", "upgrade", "nan"):
        return None
    pct = s.endswith("%")
    if pct:
        s = s[:-1]
    mult = 1.0
    if s and s[-1].upper() in _SUFFIX:
        mult = _SUFFIX[s[-1].upper()]
        s = s[:-1]
    try:
        v = float(s) * mult
    except ValueError:
        return None
    return round(v, 6)


def _iso_date(raw: str) -> str | None:
    m = re.match(r"([A-Za-z]{3})\w*\s+(\d{1,2}),\s*(\d{4})", raw.strip())
    if not m:
        return None
    mon = _MONTHS.get(m.group(1)[:3].title())
    if not mon:
        return None
    return f"{m.group(3)}-{mon:02d}-{int(m.group(2)):02d}"


def _flatten(html: str) -> str:
    t = re.sub(r"<script.*?</script>", " ", html, flags=re.S)
    t = re.sub(r"<style.*?</style>", " ", t, flags=re.S)
    t = re.sub(r"<[^>]+>", " ", t)
    return re.sub(r"\s+", " ", unescape(t))


def _tables(html: str) -> list[list[list[str]]]:
    out = []
    for tb in re.findall(r"<table[^>]*>(.*?)</table>", html, re.S):
        rows = []
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", tb, re.S):
            cells = [re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", c))).strip()
                     for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S)]
            if cells:
                rows.append(cells)
        if rows:
            out.append(rows)
    return out


class StockAnalysis:
    name = "stockanalysis"

    def __init__(self, timeout: float = 20.0, pause: float = 0.4):
        self._client = httpx.Client(timeout=timeout, headers={"User-Agent": _UA, "Accept-Language": "en-US,en;q=0.9"},
                                    follow_redirects=True)
        self.pause = pause
        self._last = 0.0
        self.last_error = ""

    # -- plumbing ---------------------------------------------------------
    def _get(self, ticker: str, path: str = "") -> str:
        gap = time.time() - self._last
        if gap < self.pause:
            time.sleep(self.pause - gap)
        url = _BASE.format(ticker=ticker.upper()) + path
        try:
            r = self._client.get(url)
            self._last = time.time()
            if r.status_code == 404:
                raise RuntimeError(f"not listed on stockanalysis: {ticker}")
            r.raise_for_status()
            return r.text
        except Exception as e:  # noqa: BLE001
            self.last_error = f"{ticker}: {e}"[:200]
            raise

    def company_profile_text(self, ticker: str) -> str:
        """Flattened text of the company profile page (industry, SIC code)."""
        return _flatten(self._get(ticker, "/company/"))

    # -- quote ------------------------------------------------------------
    def quote(self, ticker: str) -> dict | None:
        """Last price, change and session date from the overview page."""
        try:
            text = _flatten(self._get(ticker))
        except Exception:  # noqa: BLE001
            return None
        m = re.search(r"([\d,]+\.\d+)\s*([+\-][\d,]+\.\d+)\s*\(([+\-]?\d+\.\d+)%\)\s*At close:\s*([A-Za-z]{3}\w*\s+\d{1,2},\s*\d{4})", text)
        if not m:
            return None
        return {"price": parse_number(m.group(1)), "change": parse_number(m.group(2)),
                "changePct": parse_number(m.group(3)), "date": _iso_date(m.group(4)), "source": self.name}

    # -- history ----------------------------------------------------------
    def history(self, ticker: str, pages: int = 1) -> list[dict]:
        """Daily bars oldest -> newest. One page is about a month of sessions."""
        bars: dict[str, dict] = {}
        for p in range(1, max(1, pages) + 1):
            path = "/history/" if p == 1 else f"/history/?p={p}"
            try:
                html = self._get(ticker, path)
            except Exception:  # noqa: BLE001
                break
            tables = _tables(html)
            rows = next((t for t in tables if t and t[0] and t[0][0].strip().lower() == "date"), [])
            if not rows:
                break
            for cells in rows[1:]:
                if len(cells) < 6:
                    continue
                d = _iso_date(cells[0])
                if not d:
                    continue
                bars[d] = {"date": d, "open": parse_number(cells[1]) or 0.0, "high": parse_number(cells[2]) or 0.0,
                           "low": parse_number(cells[3]) or 0.0, "close": parse_number(cells[4]) or 0.0,
                           "volume": parse_number(cells[-1]) or 0.0}
        out = [bars[d] for d in sorted(bars)]
        return [b for b in out if b["close"]]


    def history_json(self, ticker: str) -> list[dict]:
        """About 125 daily bars from the page's embedded data feed. Oldest -> newest."""
        import json as _json
        try:
            r = self._get(ticker, "/history/__data.json")
            nodes = _json.loads(r).get("nodes") or []
        except Exception:  # noqa: BLE001
            return []
        for n in nodes:
            dat = (n or {}).get("data")
            if not isinstance(dat, list):
                continue
            for x in dat:
                if isinstance(x, list) and len(x) > 20 and all(isinstance(i, int) for i in x[:5]):
                    try:
                        rows = [dat[i] for i in x]
                        out = []
                        for row in rows:
                            g = lambda k: dat[row[k]] if isinstance(row.get(k), int) and row[k] < len(dat) else None  # noqa: E731
                            d = g("t")
                            if not isinstance(d, str) or len(d) != 10:
                                continue
                            c = g("c")
                            if not isinstance(c, (int, float)):
                                continue
                            out.append({"date": d, "open": float(g("o") or c), "high": float(g("h") or c), "low": float(g("l") or c),
                                        "close": float(c), "volume": float(g("v") or 0)})
                        if len(out) > 20:
                            return sorted(out, key=lambda b: b["date"])
                    except Exception:  # noqa: BLE001
                        continue
        return []


    # -- whole market ------------------------------------------------------
    def list_market(self) -> list[dict]:
        """Every EGX stock on one page: symbol, name, market cap, price, % change, revenue."""
        try:
            html = self._get("", "")  # unused; keeps the throttle helper warm
        except Exception:  # noqa: BLE001
            pass
        try:
            r = self._client.get("https://stockanalysis.com/list/egyptian-stock-exchange/")
            r.raise_for_status()
            html = r.text
        except Exception as e:  # noqa: BLE001
            self.last_error = f"market list: {e}"[:200]
            return []
        rows = next((t for t in _tables(html) if t and t[0] and t[0][0].strip().lower() == "no."), [])
        out = []
        for cells in rows[1:]:
            if len(cells) < 6:
                continue
            ticker = cells[1].strip().upper()
            if not ticker or not re.match(r"^[A-Z]{2,6}$", ticker):
                continue
            out.append({"ticker": ticker, "name": cells[2].strip(), "marketCap": parse_number(cells[3]),
                        "price": parse_number(cells[4]), "changePct": parse_number(cells[5]),
                        "revenue": parse_number(cells[6]) if len(cells) > 6 else None, "source": self.name})
        return out

    # -- dividends ---------------------------------------------------------
    def dividends(self, ticker: str) -> dict | None:
        try:
            html = self._get(ticker, "/dividend/")
        except Exception:  # noqa: BLE001
            return None
        text = _flatten(html)
        out: dict = {"source": self.name}
        for label, key in (("Dividend Yield", "yield"), ("Annual Dividend", "annual"),
                           ("Payout Frequency", "frequency"), ("Payout Ratio", "payoutRatio")):
            m = re.search(re.escape(label) + r"\s+(\S+)", text)
            if m:
                out[key] = m.group(1) if key == "frequency" else parse_number(m.group(1))
        m = re.search(r"Ex-Dividend Date\s+([A-Z][a-z]{2} \d{1,2}, \d{4})", text)
        if m:
            out["nextExDate"] = _iso_date(m.group(1))
        rows = next((t for t in _tables(html) if t and t[0] and t[0][0].strip().lower().replace(" ", "").startswith("ex-div")), [])
        hist = []
        for cells in rows[1:]:
            if len(cells) < 2:
                continue
            amount = parse_number(cells[1].split()[0]) if cells[1].split() else None
            if amount is not None:
                hist.append({"exDate": _iso_date(cells[0]) or cells[0], "amount": amount,
                             "payDate": _iso_date(cells[3]) if len(cells) > 3 else None})
        out["history"] = hist[:12]
        return out if (hist or out.get("yield") is not None) else None

    # -- financial statements ----------------------------------------------
    def income_statement(self, ticker: str) -> dict | None:
        try:
            html = self._get(ticker, "/financials/")
        except Exception:  # noqa: BLE001
            return None
        table = next((t for t in _tables(html) if t and t[0] and t[0][0].strip().lower() == "fiscal year"), None)
        if not table:
            return None
        years = [c for c in table[0][1:]]
        ending = [c for c in (table[1][1:] if len(table) > 1 else [])]
        def row(prefix: str):
            for cells in table[2:]:
                if cells[0].strip().lower().startswith(prefix):
                    return [parse_number(c) for c in cells[1:]]
            return []
        data = {"years": years, "periodEnding": ending,
                "revenue": row("revenue"), "revenueGrowth": row("revenue growth"),
                "netIncome": row("net income"), "eps": row("earnings per share"), "epsGrowth": row("eps growth"),
                "source": self.name, "asOf": time.strftime("%Y-%m-%d")}
        return data if data["revenue"] or data["netIncome"] else None

    # -- fundamentals -----------------------------------------------------
    def stats(self, ticker: str) -> dict | None:
        """The statistics sheet as a flat label -> value dict plus the headline numbers we use."""
        try:
            html = self._get(ticker, "/statistics/")
        except Exception:  # noqa: BLE001
            return None
        raw: dict[str, str] = {}
        for table in _tables(html):
            for cells in table:
                if len(cells) == 2:
                    raw[cells[0]] = cells[1]
        if not raw:
            return None
        g = raw.get
        out = {
            "asOf": time.strftime("%Y-%m-%d"),
            "source": self.name,
            "marketCap": parse_number(g("Market Cap")),
            "enterpriseValue": parse_number(g("Enterprise Value")),
            "shares": parse_number(g("Shares Outstanding")),
            "float": parse_number(g("Float")),
            "earningsDate": g("Earnings Date"),
            "exDividendDate": g("Ex-Dividend Date"),
            "pe": parse_number(g("PE Ratio")),
            "forwardPe": parse_number(g("Forward PE")),
            "ps": parse_number(g("PS Ratio")),
            "pb": parse_number(g("PB Ratio")),
            "peg": parse_number(g("PEG Ratio")),
            "debtToEquity": parse_number(g("Debt / Equity")),
            "currentRatio": parse_number(g("Current Ratio")),
            "roe": parse_number(g("Return on Equity (ROE)")),
            "roa": parse_number(g("Return on Assets (ROA)")),
            "beta": parse_number(g("Beta (5Y)")),
            "week52Change": parse_number(g("52-Week Price Change")),
            "revenue": parse_number(g("Revenue")),
            "netIncome": parse_number(g("Net Income")),
            "eps": parse_number(g("Earnings Per Share (EPS)")),
            "ebitda": parse_number(g("EBITDA")),
            "bookValue": parse_number(g("Book Value Per Share")),
            "equity": parse_number(g("Equity (Book Value)")),
            "totalDebt": parse_number(g("Total Debt")),
            "netCash": parse_number(g("Net Cash")),
            "operatingCashFlow": parse_number(g("Operating Cash Flow")),
            "freeCashFlow": parse_number(g("Free Cash Flow")),
            "grossMargin": parse_number(g("Gross Margin")),
            "operatingMargin": parse_number(g("Operating Margin")),
            "profitMargin": parse_number(g("Profit Margin")),
            "dividendPerShare": parse_number(g("Dividend Per Share")),
            "dividendYield": parse_number(g("Dividend Yield")),
            "payoutRatio": parse_number(g("Payout Ratio")),
            "earningsYield": parse_number(g("Earnings Yield")),
            "priceTarget": parse_number(g("Price Target")),
            "priceTargetUpside": parse_number(g("Price Target Difference")),
            "analystConsensus": g("Analyst Consensus"),
            "analystCount": parse_number(g("Analyst Count")),
            "revenueGrowthForecast3y": parse_number(g("Revenue Growth Forecast (3Y)")),
            "epsGrowthForecast3y": parse_number(g("EPS Growth Forecast (3Y)")),
            "piotroski": parse_number(g("Piotroski F-Score")),
        }
        return {k: v for k, v in out.items() if v not in (None, "")}

    def financials(self, ticker: str) -> dict | None:
        """Annual revenue / net income series, newest first (as published)."""
        try:
            html = self._get(ticker, "/financials/")
        except Exception:  # noqa: BLE001
            return None
        rows = None
        for table in _tables(html):
            if table and table[0] and table[0][0].strip().lower() == "fiscal year":
                rows = table
                break
        if not rows:
            return None
        years = [c for c in rows[0][1:]]
        series = {}
        for cells in rows[1:]:
            label = cells[0].strip().lower()
            if label in ("revenue", "net income", "operating income", "eps (diluted)"):
                series[label] = cells[1:]
        return {"years": years, "series": series} if series else None
