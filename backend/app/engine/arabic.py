from __future__ import annotations

import re

_AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩٫٬٪", "0123456789.,%")
_TASHKEEL = re.compile(r"[\u064B-\u0652\u0640]")


def normalize(text: str) -> str:
    """Lowercase, Arabic-Indic digits -> ASCII, strip diacritics, unify alef / ya / ta marbuta."""
    t = (text or "").translate(_AR_DIGITS)
    t = _TASHKEEL.sub("", t)
    t = re.sub("[أإآ]", "ا", t)
    t = t.replace("ى", "ي").replace("ة", "ه")
    return t.lower()
