"""Arabic (and basic English) disclosure / news analyzer.

Local mode: lexicon scoring + regex number extraction. No API key needed.
LLM mode: optional, validated JSON, falls back to local mode on any error."""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field

from pydantic import BaseModel, ValidationError, field_validator

from .arabic import normalize

log = logging.getLogger(__name__)

POSITIVE = ("إيجابي", "سلبي", "محايد")

# term -> weight. Longest terms match first, matched spans are masked so "تحقيق أرباح" is not also "أرباح".
_LEXICON_RAW: dict[str, int] = {
    # positive
    "توزيع كوبون": 5, "توزيعات نقدية": 5, "توزيع أرباح": 4, "توزيع نقدي": 5, "كوبون": 3,
    "نمو صافي الربح": 7, "نمو الأرباح": 6, "نمو صافي الأرباح": 7, "ارتفاع صافي الربح": 7, "ارتفاع صافي الأرباح": 7,
    "ارتفاع الأرباح": 6, "زيادة الأرباح": 5, "زيادة صافي الربح": 6, "تحقيق أرباح": 5, "قفزة في الأرباح": 7,
    "ارتفاع الإيرادات": 4, "نمو الإيرادات": 4, "زيادة الإيرادات": 4, "نمو المبيعات": 4, "ارتفاع المبيعات": 4, "مبيعات قياسية": 6,
    "زيادة رأس المال": 3, "أسهم مجانية": 3, "سهم مجاني": 3, "استحواذ": 3, "ترسية": 5, "عقد جديد": 4, "توريد": 2,
    "توسع": 3, "توسعات": 3, "إعادة شراء": 4, "أسهم خزينة": 3, "موافقة": 2, "تحسن": 2, "نمو": 2, "أرباح": 2, "ارتفاع": 1, "قياسية": 2,
    "profit growth": 6, "profit jumps": 6, "profits rise": 5, "net profit rises": 6, "net profit up": 6, "dividend": 4, "record": 3,
    "acquisition": 3, "acquires": 3, "wins contract": 5, "new contract": 4, "expansion": 3, "buyback": 4, "upgrade": 3,
    "revenue growth": 4, "revenues rise": 4, "surge": 3, "beats": 3, "growth": 2,
    # negative
    "تراجع صافي الربح": -8, "انخفاض صافي الربح": -8, "تراجع صافي الأرباح": -8, "تراجع الأرباح": -6, "انخفاض الأرباح": -6,
    "صافي خسارة": -9, "خسائر": -7, "خسارة": -6, "وقف التداول": -8, "إيقاف التداول": -8, "شطب": -10, "إفلاس": -12, "تعثر": -8,
    "ديون متعثرة": -4, "مديونية": -3, "غرامة": -5, "مخالفة": -5, "تأجيل": -3, "انخفاض قيمة": -5, "مخصصات": -3,
    "ارتفاع التكلفة": -3, "زيادة التكلفة": -3, "ارتفاع المصروفات": -3, "عجز": -4, "إلغاء": -4, "تخفيض": -3,
    "تراجع المبيعات": -5, "انخفاض المبيعات": -5, "تراجع الإيرادات": -5, "انخفاض الإيرادات": -5, "توقف": -4,
    "تراجع": -3, "انخفاض": -3, "هبوط": -3, "ضغوط": -3, "ضغط": -2, "تحقيق": -2,
    "loss": -6, "losses": -6, "net loss": -8, "profit falls": -6, "profit drops": -6, "profit decline": -6, "plunge": -5, "plunges": -5,
    "default": -8, "suspend": -6, "suspension": -6, "fine": -4, "delisting": -10, "downgrade": -3, "decline": -3, "falls": -2,
    "bankruptcy": -12, "writedown": -5, "impairment": -5, "debt": -2,
}
# "تحقيق" alone is only an investigation signal when not followed by أرباح (handled by longest-match masking).
_LEXICON: list[tuple[str, str, int]] = sorted(
    ((normalize(k), k, v) for k, v in _LEXICON_RAW.items()), key=lambda x: len(x[0]), reverse=True
)

_NUM = r"\d[\d,]*(?:\.\d+)?"
_UNIT = r"(?:%|بالمائه|بالمئه|في المائه|في المئه|مليار|مليون|الف|ألف|billion|million|bn|mn|m\b|b\b|جنيه|ج\.م|دولار|usd|egp)"
_NUM_RE = re.compile(rf"({_NUM})\s*({_UNIT})", re.IGNORECASE)
_PCT_RE = re.compile(rf"({_NUM})\s*(?:%|بالمائه|بالمئه|في المائه|في المئه)")


@dataclass
class Analysis:
    impact: int
    direction: str
    key_metric: str
    valuation_impact: str
    mode: str = "local"
    terms: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {
            "direction": self.direction, "keyMetric": self.key_metric, "valuationImpact": self.valuation_impact,
            "impact": self.impact, "mode": self.mode, "matchedTerms": self.terms,
        }


def _direction(impact: int) -> str:
    return POSITIVE[0] if impact >= 2 else POSITIVE[1] if impact <= -2 else POSITIVE[2]


def _valuation_sentence(impact: int, terms: list[str]) -> str:
    drivers = f" (أبرز الإشارات: {'، '.join(terms[:3])})" if terms else ""
    a = abs(impact)
    if impact >= 2:
        s = ("يدعم رفع التقييم العادل بشكل ملحوظ ويحسن توقعات الأرباح" if a >= 7
             else "يدعم التقييم بشكل محدود ويحسن النظرة على الأرباح")
    elif impact <= -2:
        s = ("يضغط على التقييم ويستدعي مراجعة السعر المستهدف" if a >= 7
             else "ضغط محدود على التقييم ويستحق المتابعة")
    else:
        s = "لا أثر مباشر واضح على التقييم من النص المتاح"
    return s + drivers


def extract_key_metric(text: str, matched: list[str]) -> str:
    """Pick the most informative figure: a number near a matched financial term, else the first number, else the core event."""
    t = (text or "").translate(str.maketrans("٠١٢٣٤٥٦٧٨٩٫٬٪", "0123456789.,%"))
    sentences = re.split(r"[\n\.،؛!؟?]\s+|[\n]", t)
    best = None
    for sent in sentences:
        n = normalize(sent)
        has_term = any(normalize(m) in n for m in matched)
        for m in _NUM_RE.finditer(sent):
            score = (2 if has_term else 0) + (1 if m.group(2) in ("%",) or "المائ" in m.group(2) or "المئ" in m.group(2) else 0)
            if best is None or score > best[0]:
                words = sent[: m.end()].split()
                snippet = " ".join(words[-7:]).strip(" :-،,")
                best = (score, snippet)
    if best:
        return best[1]
    if matched:
        return matched[0]
    return "غير محدد"


def analyze_local(title: str, raw_text: str = "") -> Analysis:
    text = f"{title or ''}\n{raw_text or ''}".strip()
    n = normalize(text)
    masked = list(n)
    total = 0
    found: list[tuple[str, int]] = []
    for norm_term, orig, w in _LEXICON:
        start = 0
        while True:
            i = n.find(norm_term, start)
            if i < 0:
                break
            j = i + len(norm_term)
            latin = bool(re.search(r"[a-z]", norm_term))
            if latin and ((i > 0 and n[i - 1].isalpha() and n[i - 1].isascii()) or (j < len(n) and n[j].isalpha() and n[j].isascii())):
                start = j
                continue
            if all(masked[k] != "\0" for k in range(i, j)):
                for k in range(i, j):
                    masked[k] = "\0"
                total += w
                found.append((orig, w))
            start = j
    # A large percentage next to a sentiment term strengthens the signal.
    pcts = [float(p.replace(",", "")) for p in _PCT_RE.findall(text.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩٫٬٪", "0123456789.,%")))
            if re.fullmatch(r"\d+(?:\.\d+)?", p.replace(",", ""))]
    if pcts and total != 0 and max(pcts) >= 20:
        total += 2 if total > 0 else -2
    impact = max(-15, min(15, total))
    terms = [t for t, _ in sorted(found, key=lambda x: -abs(x[1]))]
    return Analysis(
        impact=impact, direction=_direction(impact), key_metric=extract_key_metric(text, terms),
        valuation_impact=_valuation_sentence(impact, terms), mode="local", terms=terms,
    )


class LlmAnalysis(BaseModel):
    direction: str
    keyMetric: str
    valuationImpact: str
    impact: int

    @field_validator("direction")
    @classmethod
    def _dir(cls, v: str) -> str:
        if v not in POSITIVE:
            raise ValueError("direction must be إيجابي/سلبي/محايد")
        return v

    @field_validator("impact")
    @classmethod
    def _imp(cls, v: int) -> int:
        if not -15 <= v <= 15:
            raise ValueError("impact out of range")
        return v

    @field_validator("keyMetric", "valuationImpact")
    @classmethod
    def _nonempty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("empty")
        return v.strip()


LLM_SYSTEM = (
    "أنت محلل إفصاحات للبورصة المصرية. لخّص النص في 3 نقاط وأعطِ درجة أثر على السهم من -15 إلى +15. "
    "أعد JSON فقط بدون أي شرح، بهذا الشكل بالضبط: "
    '{"direction":"إيجابي|سلبي|محايد","keyMetric":"الرقم أو الحدث الأهم","valuationImpact":"جملة عربية قصيرة عن الأثر على التقييم","impact":عدد صحيح}. '
    "لا تخترع أرقاما غير موجودة في النص."
)


def parse_llm_json(raw: str) -> LlmAnalysis:
    import json
    s = raw.strip()
    m = re.search(r"\{.*\}", s, re.DOTALL)
    if not m:
        raise ValueError("no JSON object in LLM reply")
    data = json.loads(m.group(0))
    return LlmAnalysis.model_validate(data)


def analyze(title: str, raw_text: str = "", llm=None) -> Analysis:
    """Local analysis, upgraded by the LLM when one is configured. Any LLM problem -> local result."""
    local = analyze_local(title, raw_text)
    if llm is None:
        return local
    try:
        reply = llm.complete(LLM_SYSTEM, f"العنوان: {title}\nالنص: {raw_text[:6000]}", json_mode=True)
        v = parse_llm_json(reply)
        return Analysis(impact=v.impact, direction=v.direction, key_metric=v.keyMetric, valuation_impact=v.valuationImpact, mode="llm", terms=local.terms)
    except (ValidationError, ValueError, Exception) as e:  # noqa: BLE001 - deliberate: never fail the request because of the LLM
        log.warning("LLM analysis failed, using local mode: %s", e)
        return local
