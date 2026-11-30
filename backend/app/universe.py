"""EGX stock universe: ticker, Arabic name, index tier and sector.

These classifications are maintained by hand (Yahoo has no sector data for EGX); verify before relying on them.
No prices or fundamentals live here: those come from the data providers.
EKHO, ESRS and VALU are excluded because Yahoo Finance has no data for them (checked 2026-11-29)."""
from __future__ import annotations

UNIVERSE = [
    dict(ticker='COMI', nameAr='البنك التجاري الدولي', index='EGX30', sector='بنوك'),
    dict(ticker='TMGH', nameAr='مجموعة طلعت مصطفى القابضة', index='EGX30', sector='عقارات'),
    dict(ticker='EFID', nameAr='إيديتا للصناعات الغذائية', index='EGX30', sector='أغذية ومشروبات'),
    dict(ticker='ORAS', nameAr='أوراسكوم كونستراكشون', index='EGX30', sector='صناعات وكهرباء'),
    dict(ticker='SWDY', nameAr='السويدي إليكتريك', index='EGX30', sector='صناعات وكهرباء'),
    dict(ticker='FWRY', nameAr='فوري لتكنولوجيا البنوك', index='EGX30', sector='اتصالات وتقنية'),
    dict(ticker='HRHO', nameAr='إي إف جي القابضة', index='EGX30', sector='خدمات مالية'),
    dict(ticker='ABUK', nameAr='أبوقير للأسمدة', index='EGX30', sector='أسمدة وكيماويات'),
    dict(ticker='MFPC', nameAr='مصر لإنتاج الأسمدة (موبكو)', index='EGX30', sector='أسمدة وكيماويات'),
    dict(ticker='ETEL', nameAr='المصرية للاتصالات', index='EGX30', sector='اتصالات وتقنية'),
    dict(ticker='EAST', nameAr='الشرقية - إيسترن كومباني', index='EGX30', sector='سلع استهلاكية ونسيج'),
    dict(ticker='HELI', nameAr='مصر الجديدة للإسكان والتعمير', index='EGX70', sector='عقارات'),
    dict(ticker='PHDC', nameAr='بالم هيلز للتعمير', index='EGX30', sector='عقارات'),
    dict(ticker='EMFD', nameAr='إعمار مصر للتنمية', index='EGX30', sector='عقارات'),
    dict(ticker='ORWE', nameAr='النساجون الشرقيون', index='EGX30', sector='سلع استهلاكية ونسيج'),
    dict(ticker='JUFO', nameAr='جهينة للصناعات الغذائية', index='EGX70', sector='أغذية ومشروبات'),
    dict(ticker='ISPH', nameAr='ابن سينا فارما', index='EGX70', sector='رعاية صحية'),
    dict(ticker='SKPC', nameAr='سيدي كرير للبتروكيماويات', index='EGX30', sector='طاقة وبتروكيماويات'),
    dict(ticker='AMOC', nameAr='الإسكندرية للزيوت المعدنية (أموك)', index='EGX30', sector='طاقة وبتروكيماويات'),
    dict(ticker='ADIB', nameAr='مصرف أبوظبي الإسلامي - مصر', index='EGX70', sector='بنوك'),
    dict(ticker='CIEB', nameAr='بنك كريدي أجريكول مصر', index='EGX70', sector='بنوك'),
    dict(ticker='FAIT', nameAr='بنك فيصل الإسلامي المصري', index='EGX100', sector='بنوك'),
    dict(ticker='MASR', nameAr='مدينة مصر للإسكان والتعمير', index='EGX70', sector='عقارات'),
    dict(ticker='GBCO', nameAr='جي بي أوتو', index='EGX100', sector='سلع استهلاكية ونسيج'),
    dict(ticker='CIRA', nameAr='القاهرة للاستثمار والتنمية العقارية', index='EGX100', sector='تعليم وخدمات'),
    dict(ticker='TALM', nameAr='تعليم للخدمات الإدارية', index='EGX100', sector='تعليم وخدمات'),
    dict(ticker='RMDA', nameAr='العاشر من رمضان للصناعات الدوائية', index='EGX100', sector='رعاية صحية'),
    dict(ticker='BINV', nameAr='بي إنفستمنتس القابضة', index='EGX100', sector='خدمات مالية'),
    dict(ticker='ORHD', nameAr='أوراسكوم للتنمية مصر', index='EGX70', sector='عقارات'),
    dict(ticker='EFIH', nameAr='إي فاينانس للاستثمارات المالية', index='EGX30', sector='خدمات مالية'),
    dict(ticker='OCDI', nameAr='السادس من أكتوبر للتنمية (سوديك)', index='EGX70', sector='عقارات'),
    dict(ticker='ATQA', nameAr='مصر الوطنية للصلب - عتاقة', index='EGX100', sector='حديد ومواد بناء'),
]

BY_TICKER = {u["ticker"]: u for u in UNIVERSE}


def yahoo_symbol(ticker: str) -> str:
    return f"{ticker}.CA"
