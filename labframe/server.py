"""HTTP API and live dashboard for a Bench.

``create_app(bench)`` returns a FastAPI app that serves

* read-only views of the bench, its instruments, runs, ledgers, data tables,
  verification, context packages, and run comparisons;
* the human side of the approval flow (approve / deny pending requests) and
  the emergency stop (``POST /api/estop``; ``POST /api/reset``, people only);
* the agent tool surface (``GET /api/tools``, ``POST /api/tools/{name}``), with
  the same structured ``{"ok": ...}`` results as MCP;
* ``GET /api/stream``, Server-Sent Events of live telemetry and ledger events;
* ``GET /``, the single-file dashboard.

Blocking bench and store calls run in FastAPI's threadpool (plain ``def``
endpoints). If ``LABFRAME_TOKEN`` is set, every POST needs
``Authorization: Bearer <token>``. Use :func:`serve` (or pass
``timeout_graceful_shutdown`` to uvicorn yourself) so open event streams don't
block shutdown.
"""

from __future__ import annotations

import asyncio
import hmac
import json
import math
import os
import threading
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from labframe.agent.tools import ToolDispatcher
from labframe.bench import Bench
from labframe.context import export_context
from labframe.runs import RunNotFound, compare_runs

STATIC_DIR = Path(__file__).parent / "static"
DEFAULT_HUMAN = "human:dashboard"
DEFAULT_AGENT = "agent:http"
STREAM_QUEUE_MAX = 2000
HEARTBEAT_S = 15.0


class StopRequest(BaseModel):
    reason: str = "emergency stop from the dashboard"
    by: str = DEFAULT_HUMAN


class ResetRequest(BaseModel):
    by: str = DEFAULT_HUMAN


class Decision(BaseModel):
    by: str = DEFAULT_HUMAN
    reason: str | None = None
    lease_s: float | None = None


def _clean(value: Any) -> Any:
    """Make a value strict-JSON safe (NaN/inf become null)."""
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {str(k): _clean(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_clean(v) for v in value]
    return value


def _require_token(authorization: str | None = Header(default=None)) -> None:
    token = os.environ.get("LABFRAME_TOKEN")
    if not token:
        return
    scheme, _, given = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not hmac.compare_digest(given.strip().encode(), token.encode()):
        raise HTTPException(status_code=401, detail="missing or invalid bearer token", headers={"WWW-Authenticate": "Bearer"})


def create_app(bench: Bench, dispatcher: ToolDispatcher | None = None) -> FastAPI:
    tools = dispatcher or ToolDispatcher(bench)
    store = bench.store
    app = FastAPI(title="Labframe", version="0.1.0", summary=f"Control plane for {bench.name}")
    app.state.bench = bench
    app.state.dispatcher = tools

    # Last reading per device, so a fresh dashboard has numbers before the next read.
    latest: dict[str, dict[str, Any]] = {}
    latest_lock = threading.Lock()

    def _track(record: dict[str, Any]) -> None:
        if record.get("kind") == "telemetry":
            with latest_lock:
                latest[record["device"]] = {"ts": record["ts"], "values": record["values"]}

    bench.subscribe(_track)

    def latest_readings() -> dict[str, Any]:
        with latest_lock:
            return dict(latest)

    @app.exception_handler(RunNotFound)
    async def _run_not_found(request: Request, exc: RunNotFound) -> JSONResponse:
        return JSONResponse({"detail": exc.args[0] if exc.args else "run not found"}, status_code=404)

    # --- bench and instruments -----------------------------------------------------
    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {"ok": True, "bench": bench.name}

    @app.get("/api/bench")
    def bench_view() -> Any:
        run = bench.active_run
        return _clean(
            {
                **bench.snapshot(),
                "active_run": run.run_id if run else None,
                "active_experiment": run.experiment if run else None,
                "pending_approvals": bench.approvals("pending"),
                "alerts": bench.alerts(),
                "latest": latest_readings(),
            }
        )

    @app.get("/api/instruments")
    def instruments() -> Any:
        readings = latest_readings()
        return _clean([{**i, "latest": readings.get(i["name"])} for i in bench.list_instruments()])

    @app.get("/api/instruments/{name}")
    def instrument(name: str) -> Any:
        if name not in bench.instruments:
            raise HTTPException(404, f"no instrument {name!r} (instruments: {', '.join(bench.instruments)})")
        return _clean({**bench.describe(name), "latest": latest_readings().get(name)})

    # --- runs ----------------------------------------------------------------------
    @app.get("/api/runs")
    def runs(experiment: str | None = None, limit: int = Query(200, ge=1, le=5000)) -> Any:
        return _clean([r.summary() for r in store.list(experiment=experiment)[:limit]])

    @app.get("/api/runs/{run_id}")
    def run_detail(run_id: str) -> Any:
        run = store.get(run_id)
        return _clean(
            {
                **run.summary(),
                "notes": run.notes,
                "tags": run.tags,
                "protocols": run.protocols,
                "files": run.files,
                "active": bench.active_run is not None and bench.active_run.run_id == run.run_id,
            }
        )

    @app.get("/api/runs/{run_id}/events")
    def run_events(run_id: str, type: str | None = Query(None, description="Event type prefix")) -> Any:
        return _clean(store.events(run_id, type_prefix=type))

    @app.get("/api/runs/{run_id}/telemetry")
    def run_telemetry(run_id: str, device: str | None = None, limit: int | None = Query(None, ge=1)) -> Any:
        return _clean(store.telemetry(run_id, device=device, limit=limit))

    @app.get("/api/runs/{run_id}/data/{file:path}")
    def run_data(run_id: str, file: str) -> Any:
        try:
            rows = store.read_table(run_id, file)
        except FileNotFoundError:
            raise HTTPException(404, f"no data file {file!r} in run {run_id}") from None
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        columns: list[str] = []
        for row in rows:
            columns.extend(k for k in row if k not in columns)
        return _clean({"file": file, "columns": columns, "count": len(rows), "rows": rows})

    @app.get("/api/runs/{run_id}/verify")
    def run_verify(run_id: str) -> Any:
        return store.verify(store.resolve(run_id))

    @app.get("/api/runs/{run_id}/context")
    def run_context(run_id: str, compare_to: str | None = None) -> Any:
        return _clean(export_context(store, run_id, compare_to=compare_to))

    @app.get("/api/compare")
    def compare(a: str, b: str) -> Any:
        return _clean(compare_runs(store.get(a), store.get(b)))

    # --- approvals (human actions) -----------------------------------------------------
    @app.get("/api/approvals")
    def approvals(status: str | None = Query("pending", description="pending, approved, denied, expired, or all")) -> Any:
        return bench.approvals(None if status in (None, "", "all") else status)

    def _decide(approval_id: str, body: Decision | None, approve: bool) -> Any:
        body = body or Decision()
        by = body.by.strip() or DEFAULT_HUMAN
        if by.split(":")[0] in bench.approval_actors:
            raise HTTPException(403, f"approvals are decided by a person, not by {by!r}")
        try:
            if approve:
                kwargs = {"lease_s": body.lease_s} if body.lease_s else {}
                return bench.approve(approval_id, by=by, **kwargs)
            return bench.deny(approval_id, by=by, reason=body.reason)
        except KeyError:
            raise HTTPException(404, f"no approval {approval_id!r}") from None
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from None

    @app.post("/api/approvals/{approval_id}/approve", dependencies=[Depends(_require_token)])
    def approve(approval_id: str, body: Decision | None = None) -> Any:
        return _decide(approval_id, body, approve=True)

    @app.post("/api/approvals/{approval_id}/deny", dependencies=[Depends(_require_token)])
    def deny(approval_id: str, body: Decision | None = None) -> Any:
        return _decide(approval_id, body, approve=False)

    # --- emergency stop -------------------------------------------------------------------
    @app.post("/api/estop", dependencies=[Depends(_require_token)])
    def estop(body: StopRequest | None = None) -> Any:
        """Anyone may stop the bench: every setting goes to its safe default and
        further changes are refused until a person resets it."""
        body = body or StopRequest()
        return _clean(bench.emergency_stop(actor=body.by.strip() or DEFAULT_HUMAN, reason=body.reason or "emergency stop"))

    @app.post("/api/reset", dependencies=[Depends(_require_token)])
    def reset(body: ResetRequest | None = None) -> Any:
        body = body or ResetRequest()
        try:
            return _clean(bench.reset(by=body.by.strip() or DEFAULT_HUMAN))
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from None

    @app.post("/api/instruments/{name}/reconnect", dependencies=[Depends(_require_token)])
    def reconnect(name: str, body: ResetRequest | None = None) -> Any:
        """A person reconnects a faulted instrument after checking the hardware."""
        from labframe.bench import InstrumentFault

        body = body or ResetRequest()
        by = body.by.strip() or DEFAULT_HUMAN
        if not by.startswith("human"):
            raise HTTPException(403, "only a person can reconnect an instrument")
        if name not in bench.instruments:
            raise HTTPException(404, f"no instrument {name!r}")
        try:
            return _clean(bench.reconnect(name, by=by))
        except InstrumentFault as exc:
            raise HTTPException(503, str(exc)) from None

    # --- agent tools ---------------------------------------------------------------------
    @app.get("/api/tools")
    def tool_list() -> Any:
        return tools.schemas("mcp")

    @app.post("/api/tools/{name}", dependencies=[Depends(_require_token)])
    async def tool_call(name: str, request: Request, x_labframe_actor: str | None = Header(default=None)) -> Any:
        raw = await request.body()
        try:
            args = json.loads(raw) if raw.strip() else {}
        except json.JSONDecodeError as exc:
            raise HTTPException(400, f"body must be a JSON object of tool arguments: {exc}") from None
        if not isinstance(args, dict):
            raise HTTPException(400, "body must be a JSON object of tool arguments")
        actor = (x_labframe_actor or "").strip() or DEFAULT_AGENT
        result = await run_in_threadpool(tools.call, name, args, actor)
        return _clean(result)

    # --- live stream -----------------------------------------------------------------------
    @app.get("/api/stream")
    async def stream(request: Request, max_events: int | None = Query(None, ge=0)) -> StreamingResponse:
        """Server-Sent Events: one ``hello`` with the bench state, then every
        telemetry record and ledger event as it happens (``event: telemetry`` /
        ``event: event``). ``max_events`` closes the stream after that many."""
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=STREAM_QUEUE_MAX)

        def _put(record: dict[str, Any]) -> None:
            if queue.full():  # slow client: drop rather than grow without bound
                return
            queue.put_nowait(record)

        def on_record(record: dict[str, Any]) -> None:  # may run on any thread
            try:
                loop.call_soon_threadsafe(_put, record)
            except RuntimeError:  # loop closed
                pass

        unsubscribe = bench.subscribe(on_record)
        hello = await run_in_threadpool(bench_view)

        def frame(event: str, data: Any) -> str:
            return f"event: {event}\ndata: {json.dumps(_clean(data), default=str)}\n\n"

        async def gen():
            sent = 0
            try:
                yield "retry: 3000\n\n" + frame("hello", hello)
                while max_events is None or sent < max_events:
                    try:
                        record = await asyncio.wait_for(queue.get(), timeout=HEARTBEAT_S)
                    except asyncio.TimeoutError:
                        if await request.is_disconnected():
                            break
                        yield ": keepalive\n\n"
                        continue
                    yield frame(record.get("kind", "event"), record)
                    sent += 1
            finally:
                try:
                    unsubscribe()
                except ValueError:
                    pass

        return StreamingResponse(
            gen(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
        )

    # --- dashboard -------------------------------------------------------------------------
    @app.get("/", include_in_schema=False)
    def dashboard() -> FileResponse:
        return FileResponse(STATIC_DIR / "dashboard.html", media_type="text/html")

    return app


def serve(
    bench: Bench,
    host: str = "127.0.0.1",
    port: int = 8765,
    dispatcher: ToolDispatcher | None = None,
    log_level: str = "warning",
) -> None:
    """Run the API and dashboard with uvicorn (blocking).

    Open ``/api/stream`` connections never finish on their own, so uvicorn's
    graceful shutdown would wait on them forever; a short grace period lets
    Ctrl-C / SIGTERM actually stop the server.
    """
    import uvicorn

    uvicorn.run(create_app(bench, dispatcher), host=host, port=port, log_level=log_level, timeout_graceful_shutdown=3)
