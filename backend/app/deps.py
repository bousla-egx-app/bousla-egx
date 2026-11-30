from __future__ import annotations

from .config import get_settings
from .providers.llm_provider import build_llm
from .providers.market_data import MarketDataProvider, build_provider
from .providers.macro_provider import MacroProvider
from .providers.news_provider import RssNewsProvider

_provider: MarketDataProvider | None = None


def get_provider() -> MarketDataProvider:
    global _provider
    if _provider is None:
        _provider = build_provider(get_settings())
    return _provider


def get_news_provider() -> RssNewsProvider:
    return RssNewsProvider()


def get_macro_provider() -> MacroProvider:
    return MacroProvider()


def get_fundamentals_provider():
    from .providers.fundamentals_provider import YahooFundamentalsProvider
    return YahooFundamentalsProvider()


def get_llm():
    return build_llm(get_settings())
