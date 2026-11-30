from app.providers.stockanalysis import parse_number
from app.providers.verified import latest_session_date
from datetime import datetime, timezone


def test_parse_number():
    assert parse_number("140.33B") == 140.33e9
    assert parse_number("35.69%") == 35.69
    assert parse_number("n/a") is None
    assert parse_number("8,909") == 8909.0
    assert parse_number("Upgrade") is None


def test_latest_session_weekend_and_morning():
    # Mon 30 Nov 2026 09:00 Cairo (before open) -> previous trading day Sun 29 Nov
    assert latest_session_date(datetime(2026, 11, 30, 7, 0, tzinfo=timezone.utc)) == "2026-11-29"
    # Mon 30 Nov 2026 12:00 Cairo (open) -> same day
    assert latest_session_date(datetime(2026, 11, 30, 10, 0, tzinfo=timezone.utc)) == "2026-11-30"
    # Friday -> Thursday 26 Nov
    assert latest_session_date(datetime(2026, 11, 27, 10, 0, tzinfo=timezone.utc)) == "2026-11-26"
