from __future__ import annotations

import hmac
import logging
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from . import sync
from .config import get_settings
from .db.session import init_db
from .routes.api import router
from .scheduler import build_scheduler

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("bousla")


@asynccontextmanager
async def lifespan(app: FastAPI):
    st = get_settings()
    init_db(st.database_url)
    sch = None
    if st.enable_scheduler:
        sch = build_scheduler(st)
        sch.start()
        log.info("scheduler started (%s)", st.timezone)
    if st.sync_on_startup:
        def _boot():
            sync.run_sync("all")
            from .coverage import sync_coverage
            sync_coverage()
        threading.Thread(target=_boot, daemon=True).start()
    yield
    if sch:
        sch.shutdown(wait=False)


class WriteRateLimit(BaseHTTPMiddleware):
    """Tiny in-memory per-IP limit on POST requests (disclosure analysis, sync, chat). Reads stay open."""

    def __init__(self, app, per_minute: int):
        super().__init__(app)
        self.per_minute = per_minute
        self.hits: dict[str, deque] = defaultdict(deque)

    async def dispatch(self, request, call_next):
        if request.method == "POST" and self.per_minute > 0:
            fwd = request.headers.get("x-forwarded-for", "")
            ip = fwd.split(",")[0].strip() or (request.client.host if request.client else "?")
            now = time.monotonic()
            q = self.hits[ip]
            while q and now - q[0] > 60:
                q.popleft()
            if len(q) >= self.per_minute:
                return JSONResponse(status_code=429, content={"status": "rate_limited", "retryAfterSeconds": 30}, headers={"Retry-After": "30"})
            q.append(now)
            if len(self.hits) > 5000:
                self.hits.clear()
        return await call_next(request)


OPEN_PATHS = {"/api/health", "/api/auth/check"}


class AccessGate(BaseHTTPMiddleware):
    """Single-user private mode. No code configured means the gate is off (trial mode)."""

    def __init__(self, app, code: str):
        super().__init__(app)
        self.code = code

    async def dispatch(self, request, call_next):
        path = request.url.path
        if self.code and path.startswith("/api/") and path not in OPEN_PATHS and request.method != "OPTIONS":
            given = request.headers.get("x-access-code", "")
            if not hmac.compare_digest(given.encode(), self.code.encode()):
                return JSONResponse(status_code=401, content={"detail": "access code required"})
        return await call_next(request)


def create_app() -> FastAPI:
    st = get_settings()
    app = FastAPI(title="Bousla EGX Pro backend", version="2.0.0", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=st.origins, allow_methods=["*"], allow_headers=["*"])
    app.add_middleware(WriteRateLimit, per_minute=st.write_rate_limit_per_minute)
    app.add_middleware(AccessGate, code=st.access_code)
    app.include_router(router)
    static = Path(st.static_dir) if st.static_dir else None
    if static and (static / "index.html").exists():
        index = static / "index.html"

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            if path.startswith("api/"):
                return JSONResponse(status_code=404, content={"detail": "Not Found"})
            f = (static / path).resolve()
            if path and f.is_file() and static.resolve() in f.parents:
                return FileResponse(f)
            return FileResponse(index)
    return app


app = create_app()
