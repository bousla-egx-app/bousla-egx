"""Match news text to EGX tickers (codes, Arabic names, English names) and tag global macro news."""
from __future__ import annotations

import re

from ..universe import UNIVERSE
from .arabic import normalize

# Extra short aliases. Generic words (e.g. just "أوراسكوم" or "فوري") are avoided on purpose: they match several companies or normal words.
_ALIASES: dict[str, list[str]] = {
    "COMI": ["التجاري الدولي", "CIB", "Commercial International Bank"],
    "TMGH": ["طلعت مصطفى", "Talaat Moustafa", "TMG Holding"],
    "EFID": ["ايديتا", "Edita"],
    "ORAS": ["اوراسكوم كونستراكشون", "Orascom Construction"],
    "SWDY": ["السويدي", "Elsewedy", "El Sewedy"],
    "FWRY": ["شركة فوري", "فوري لتكنولوجيا", "Fawry"],
    "HRHO": ["اي اف جي", "هيرميس", "EFG Hermes", "EFG Holding"],
    "ABUK": ["ابوقير للاسمده", "ابو قير للاسمده", "Abu Qir"],
    "MFPC": ["موبكو", "Misr Fertilizers", "MOPCO"],
    "ETEL": ["المصريه للاتصالات", "Telecom Egypt"],
    "EAST": ["الشرقيه للدخان", "ايسترن كومباني", "Eastern Company"],
    "HELI": ["مصر الجديده للاسكان", "Heliopolis Housing"],
    "PHDC": ["بالم هيلز", "Palm Hills"],
    "EMFD": ["اعمار مصر", "Emaar Misr"],
    "EKHO": ["القابضه المصريه الكويتيه", "Egypt Kuwait Holding"],
    "ORWE": ["النساجون الشرقيون", "Oriental Weavers"],
    "JUFO": ["جهينه", "Juhayna"],
    "ISPH": ["ابن سينا فارما", "Ibnsina Pharma"],
    "ESRS": ["حديد عز", "عز الدخيله", "Ezz Steel"],
    "SKPC": ["سيدي كرير", "Sidi Kerir"],
    "AMOC": ["اموك", "الاسكندريه للزيوت المعدنيه", "Alexandria Mineral Oils"],
    "ADIB": ["مصرف ابوظبي الاسلامي", "Abu Dhabi Islamic Bank Egypt"],
    "CIEB": ["كريدي اجريكول", "Credit Agricole Egypt"],
    "FAIT": ["بنك فيصل الاسلامي", "Faisal Islamic Bank"],
    "MASR": ["مدينه مصر للاسكان", "Madinet Masr", "Madinet Nasr", "City Edge"],
    "GBCO": ["جي بي اوتو", "GB Auto", "GB Corp"],
    "CIRA": ["القاهره للاستثمار والتنميه العقاريه", "Cairo Investment and Real Estate", "CIRA Education"],
    "TALM": ["تعليم للخدمات"],
    "RMDA": ["العاشر من رمضان للصناعات الدوائيه", "رميدا", "Rameda"],
    "BINV": ["بي انفستمنتس", "B Investments"],
    "ORHD": ["اوراسكوم للتنميه", "Orascom Development"],
    "EFIH": ["اي فاينانس", "e-finance", "E-Finance"],
    "VALU": ["فاليو للتمويل", "valU"],
    "OCDI": ["سوديك", "السادس من اكتوبر للتنميه", "SODIC"],
    "ATQA": ["عتاقه", "مصر الوطنيه للصلب", "Ataqa", "Egyptian National Steel"],
}


def _build() -> list[tuple[str, re.Pattern]]:
    out: list[tuple[str, re.Pattern]] = []
    for u in UNIVERSE:
        t = u["ticker"]
        names = [normalize(re.sub(r"\(.*?\)", "", u["nameAr"]).strip())]
        pats = [r"(?<![A-Za-z])" + re.escape(t) + r"(?![A-Za-z])"]  # case-sensitive ticker code
        out.append((t, re.compile("|".join(pats))))
    return out


_CODE_PATS = _build()
_NAME_PATS: list[tuple[str, re.Pattern]] = []
for _u in UNIVERSE:
    _full = normalize(re.sub(r"\(.*?\)", "", _u["nameAr"]).strip())
    _alts = [_full] + [normalize(a) for a in _ALIASES.get(_u["ticker"], [])]
    _alts = [a for a in dict.fromkeys(_alts) if len(a) >= 3]
    _parts = [(r"(?<![a-z])" + re.escape(a) + r"(?![a-z])") if re.search(r"[a-z]", a) else re.escape(a) for a in _alts]
    _NAME_PATS.append((_u["ticker"], re.compile("|".join(_parts))))


def match_tickers(text: str) -> list[str]:
    """Tickers mentioned in text, in order of the universe. Code match is case-sensitive; names are normalized."""
    if not text:
        return []
    n = normalize(text)
    found: list[str] = []
    for (t, code_re), (_, name_re) in zip(_CODE_PATS, _NAME_PATS):
        if code_re.search(text) or name_re.search(n):
            found.append(t)
    return found


# keyword group -> (Arabic category, sectors, tickers)
MACRO_RULES: list[dict] = [
    {"key": "oil", "category": "خام برنت", "words": ["نفط", "برنت", "بترول", "oil", "brent", "crude", "opec", "أوبك", "اوبك"],
     "sectors": ["طاقة وبتروكيماويات", "أسمدة وكيماويات"], "tickers": ["ABUK", "MFPC", "SKPC", "AMOC"]},
    {"key": "fx_rates", "category": "الدولار/الجنيه والفائدة", "words": ["الدولار", "الجنيه", "سعر الصرف", "الصرف", "فائده", "الفيدرالي", "عوائد", "اذون الخزانه", "egp", "egyptian pound", "dollar", "interest rate", "rate cut", "rate hike", "fed ", "federal reserve", "treasury yield", "central bank"],
     "sectors": ["بنوك", "سلع استهلاكية ونسيج"], "tickers": ["COMI", "ADIB", "CIEB", "SWDY", "ORWE"]},
    {"key": "gold", "category": "الذهب", "words": ["الذهب", "ذهب", "gold"],
     "sectors": ["خدمات مالية"], "tickers": ["HRHO", "EFIH"]},
    {"key": "inflation", "category": "التضخم العالمي", "words": ["التضخم", "inflation", "cpi"],
     "sectors": ["عقارات", "خدمات مالية"], "tickers": ["TMGH", "VALU", "HRHO"]},
    {"key": "tech", "category": "التكنولوجيا", "words": ["رقائق", "اشباه الموصلات", "semiconductor", "chip", "artificial intelligence", "الذكاء الاصطناعي", "nvidia"],
     "sectors": ["اتصالات وتقنية"], "tickers": ["ETEL", "FWRY", "EFIH"]},
]
_MACRO_NORM = [(r, [normalize(w) for w in r["words"]]) for r in MACRO_RULES]


def tag_macro(text: str) -> list[dict]:
    """Return the macro rules whose keywords appear in the text."""
    n = " " + normalize(text) + " "
    hits = []
    for rule, words in _MACRO_NORM:
        for w in words:
            if (re.search(r"[a-z]", w) and re.search(r"(?<![a-z])" + re.escape(w.strip()) + r"(?![a-z])", n)) or (not re.search(r"[a-z]", w) and w in n):
                hits.append(rule)
                break
    return hits
