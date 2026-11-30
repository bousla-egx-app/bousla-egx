from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_NEWS_FEEDS = [
    "https://www.dailynewsegypt.com/feed/",
    "https://www.egyptindependent.com/feed/",
    "https://www.youm7.com/rss/SectionRss?SectionID=297",
    "https://feeds.bbci.co.uk/arabic/business/rss.xml",
]
DEFAULT_GLOBAL_FEEDS = [
    "https://feeds.bbci.co.uk/news/business/rss.xml",
    "https://www.cnbc.com/id/10000664/device/rss/rss.html",
    "https://feeds.content.dowjones.io/public/rss/mw_marketpulse",
    "https://www.aljazeera.net/aljazeerarss/a7c186be-1baa-4bd4-9d80-a84db769f779/73d0e1b4-532f-45ef-b135-bfdb1d6a9a1b",
]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    sync_interval_minutes: int = 15
    enable_scheduler: bool = True
    sync_on_startup: bool = True
    database_url: str = "sqlite:///./bousla.db"
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
    market_provider: str = "yahoo"
    custom_market_api_url: str = ""
    custom_market_api_key: str = ""
    llm_provider: str = "none"
    llm_api_key: str = ""
    llm_model: str = ""
    llm_base_url: str = "https://api.openai.com/v1"
    news_feeds: str = ""
    global_feeds: str = ""
    timezone: str = "Africa/Cairo"
    manual_sync_cooldown_seconds: int = 60
    # Public trial mode: no login. POST endpoints are rate limited per client IP.
    write_rate_limit_per_minute: int = 20
    # Folder with the built React app (npm run build -> dist). When it exists FastAPI serves it, so one URL does everything.
    static_dir: str = ""
    # Private mode: when set, every /api call except /api/health and /api/auth/check needs this code in the X-Access-Code header.
    access_code: str = ""
    # Cross-check prices against TradingView and StockAnalysis (set PRICE_CROSSCHECK=false to disable).
    price_crosscheck: bool = True

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def news_feed_urls(self) -> list[str]:
        return [u.strip() for u in self.news_feeds.split(",") if u.strip()] or DEFAULT_NEWS_FEEDS

    @property
    def global_feed_urls(self) -> list[str]:
        return [u.strip() for u in self.global_feeds.split(",") if u.strip()] or DEFAULT_GLOBAL_FEEDS

    @property
    def llm_enabled(self) -> bool:
        return self.llm_provider.lower() in ("openai", "gemini") and bool(self.llm_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
