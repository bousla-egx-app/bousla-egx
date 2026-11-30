import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["ENABLE_SCHEDULER"] = "false"
os.environ["SYNC_ON_STARTUP"] = "false"
os.environ["PRICE_CROSSCHECK"] = "false"

import pytest
from fastapi.testclient import TestClient

from app import deps, sync
from app.db.session import init_db
from app.main import create_app


def make_bars(n=60, start=100.0, step=1.0, vol=1000.0):
    return [{"date": f"2026-{(i // 28) + 9:02d}-{(i % 28) + 1:02d}", "open": start + i * step, "high": start + i * step + 1,
             "low": start + i * step - 1, "close": start + i * step, "volume": vol} for i in range(n)]


class FakeProvider:
    name = "fake"

    def __init__(self, bars=None, errors=None, boom=False):
        self.bars, self.errors, self.boom = bars or {}, errors or {}, boom

    def fetch_histories(self, tickers):
        if self.boom:
            raise RuntimeError("upstream down")
        return {t: b for t, b in self.bars.items() if t in tickers}, self.errors


@pytest.fixture()
def client(monkeypatch):
    init_db("sqlite://")
    sync._last_manual = 0.0
    app = create_app()
    return TestClient(app)


@pytest.fixture()
def fake(monkeypatch):
    def install(p):
        monkeypatch.setattr(deps, "get_provider", lambda: p)
        return p
    return install
