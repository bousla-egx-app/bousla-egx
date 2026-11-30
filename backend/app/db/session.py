from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from .models import Base, Meta, SourceHealth

_engine: Engine | None = None
_Session: sessionmaker | None = None


def init_db(url: str) -> Engine:
    """Create (or re-create) the engine. Safe to call again, e.g. from tests with an in-memory DB."""
    global _engine, _Session
    kwargs: dict = {"connect_args": {"check_same_thread": False}}
    if url in ("sqlite://", "sqlite:///:memory:"):
        kwargs["poolclass"] = StaticPool
    _engine = create_engine(url, **kwargs)
    Base.metadata.create_all(_engine)
    _Session = sessionmaker(_engine, expire_on_commit=False)
    return _engine


@contextmanager
def session_scope() -> Iterator[Session]:
    if _Session is None:
        raise RuntimeError("init_db() has not been called")
    s = _Session()
    try:
        yield s
        s.commit()
    except Exception:
        s.rollback()
        raise
    finally:
        s.close()


def get_db() -> Iterator[Session]:
    with session_scope() as s:
        yield s


def set_meta(s: Session, key: str, value: str) -> None:
    row = s.get(Meta, key)
    if row is None:
        s.add(Meta(key=key, value=value))
    else:
        row.value = value


def get_meta(s: Session, key: str, default: str = "") -> str:
    row = s.get(Meta, key)
    return row.value if row else default


def record_health(s: Session, name: str, kind: str, ok: bool, error: str = "") -> None:
    row = s.get(SourceHealth, name)
    if row is None:
        row = SourceHealth(name=name, kind=kind, ok_count=0, fail_count=0)
        s.add(row)
    now = datetime.now(timezone.utc)
    if ok:
        row.ok_count = (row.ok_count or 0) + 1
        row.last_ok_at = now
    else:
        row.fail_count = (row.fail_count or 0) + 1
        row.last_error = error[:500]
        row.last_error_at = now
