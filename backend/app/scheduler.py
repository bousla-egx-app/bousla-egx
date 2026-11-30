from __future__ import annotations

import logging

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from . import sync
from .config import Settings

log = logging.getLogger(__name__)
DAYS = "sun,mon,tue,wed,thu"  # EGX trading week


def intraday_minutes(interval: int) -> dict[int, list[int]]:
    """Fire times 10:00..14:45 every `interval` minutes, grouped by hour."""
    out: dict[int, list[int]] = {}
    m = 10 * 60
    while m <= 14 * 60 + 45:
        out.setdefault(m // 60, []).append(m % 60)
        m += max(5, interval)
    return out


def build_scheduler(st: Settings) -> BackgroundScheduler:
    sch = BackgroundScheduler(timezone=st.timezone)
    kw = dict(coalesce=True, max_instances=1, misfire_grace_time=300)
    for hour, mins in intraday_minutes(st.sync_interval_minutes).items():
        sch.add_job(sync.run_sync, CronTrigger(day_of_week=DAYS, hour=hour, minute=",".join(map(str, mins)), timezone=st.timezone),
                    args=["prices"], id=f"intraday-{hour}", **kw)
    sch.add_job(sync.sync_fundamentals, CronTrigger(day_of_week=DAYS, hour=15, minute=20, timezone=st.timezone), id="fundamentals", **kw)
    sch.add_job(sync.run_sync, CronTrigger(day_of_week=DAYS, hour=15, minute=15, timezone=st.timezone), args=["prices"], id="post-close", **kw)
    sch.add_job(sync.run_sync, IntervalTrigger(minutes=30, timezone=st.timezone), args=["news"], id="news-macro", **kw)
    from .coverage import sync_coverage
    sch.add_job(sync_coverage, CronTrigger(day_of_week=DAYS, hour=15, minute=40, timezone=st.timezone), id="coverage-close", **kw)
    sch.add_job(sync_coverage, IntervalTrigger(hours=6, timezone=st.timezone), id="coverage-6h", **kw)
    return sch
