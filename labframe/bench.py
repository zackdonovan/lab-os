"""The Bench: the one place instruments are controlled from.

Agents, scripts, the HTTP API, the MCP server, and people all act through a
Bench, which

1. checks every setting change against the instrument's safety envelope
   (range, max step, rate limit) and refuses what falls outside it;
2. holds changes in an approval-required region until a person approves them,
   granting a time-limited lease rather than a one-off exception;
3. writes every action, refusal, approval, alert, and protocol step to the
   active run's hash-chained ledger, attributed to whoever asked;
4. streams every reading through the analyzer, so alerts reach the ledger and
   the agent while the experiment is still running;
5. can build a simulated *twin* of itself, so a plan can be rehearsed before it
   runs on hardware.
"""

from __future__ import annotations

import copy
import importlib
import logging
import secrets
import tempfile
import threading
from collections.abc import Callable
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import yaml

from labframe.analysis import DEFAULT_SIM_RULES, StreamAnalyzer, rules_from_config
from labframe.instruments import Instrument, SafetyError
from labframe.runs import Run, RunStore
from labframe.sim import RealClock, SimClock, SimInstrument

APPROVAL_LEASE_S = 15 * 60

logger = logging.getLogger("labframe")


class ApprovalRequired(Exception):
    def __init__(self, approval: Approval):
        super().__init__(
            f"{approval.instrument}.{approval.setting}={approval.value} needs a person's approval "
            f"(request {approval.id}); ask them to approve it, then retry"
        )
        self.approval = approval


@dataclass
class Approval:
    id: str
    instrument: str
    setting: str
    value: float
    actor: str
    reason: str | None
    created_at: float
    status: str = "pending"  # pending | approved | denied | expired
    decided_by: str | None = None
    decided_at: float | None = None
    expires_at: float | None = None
    run_id: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class _Lease:
    instrument: str
    setting: str
    up_to: float
    expires_at: float
    approval_id: str


@dataclass
class Interlock:
    """Block a setting unless a condition on another instrument's reading holds.

    Example: keep the SMU's voltage at 0 unless the stage is within 2 C of its
    setpoint (``device=stage, metric=error_c, max_abs=2.0``).
    """

    block_device: str
    block_setting: str
    device: str
    metric: str
    above: float = 0.0  # values above this are blocked while the condition fails
    max_abs: float | None = None
    minimum: float | None = None
    maximum: float | None = None
    message: str = ""

    def condition_holds(self, value: float) -> bool:
        if self.max_abs is not None and abs(value) > self.max_abs:
            return False
        if self.minimum is not None and value < self.minimum:
            return False
        if self.maximum is not None and value > self.maximum:
            return False
        return True

    def describe(self) -> str:
        parts = []
        if self.max_abs is not None:
            parts.append(f"|{self.device}.{self.metric}| <= {self.max_abs}")
        if self.minimum is not None:
            parts.append(f"{self.device}.{self.metric} >= {self.minimum}")
        if self.maximum is not None:
            parts.append(f"{self.device}.{self.metric} <= {self.maximum}")
        return f"{self.block_device}.{self.block_setting} > {self.above} requires " + " and ".join(parts)


def default_sim_config(seed: int = 0) -> dict[str, Any]:
    return {
        "name": "sim-diode-bench",
        "clock": "sim",
        "seed": seed,
        "instruments": {
            "stage": {"driver": "labframe.sim:ThermalStage"},
            "smu": {"driver": "labframe.sim:SourceMeter", "links": {"thermal_link": "stage"}},
        },
        "rules": [asdict(r) for r in DEFAULT_SIM_RULES],
        "interlocks": [
            {
                "block_device": "smu",
                "block_setting": "voltage_v",
                "above": 0.0,
                "device": "stage",
                "metric": "error_c",
                "max_abs": 2.0,
                "message": "no bias on the diode while the stage is more than 2 C from its setpoint",
            }
        ],
    }


def _import(spec: str) -> Any:
    module, _, attr = spec.partition(":")
    if not attr:
        module, _, attr = spec.rpartition(".")
    return getattr(importlib.import_module(module), attr)


def build_instruments(config: dict[str, Any], clock: Any) -> dict[str, Instrument]:
    seed = int(config.get("seed", 0))
    out: dict[str, Instrument] = {}
    for idx, (name, spec) in enumerate(config.get("instruments", {}).items()):
        cls = _import(spec["driver"])
        options = dict(spec.get("options", {}))
        for arg, target in spec.get("links", {}).items():
            if target not in out:
                raise ValueError(f"{name}: link {arg} -> {target} must refer to an instrument defined above it")
            options[arg] = out[target]
        if isinstance(cls, type) and issubclass(cls, SimInstrument):
            options.setdefault("seed", seed + idx)
            options.setdefault("clock", clock)
        out[name] = cls(name, **options)
    return out


class Bench:
    def __init__(
        self,
        instruments: dict[str, Instrument],
        store: RunStore | str | Path = ".labframe",
        *,
        clock: Any = None,
        analyzer: StreamAnalyzer | None = None,
        config: dict[str, Any] | None = None,
        name: str = "bench",
        approval_actors: tuple[str, ...] = ("agent",),
        approval_mode: str = "enforce",
        interlocks: list[Interlock] | None = None,
    ):
        self.instruments = instruments
        self.store = store if isinstance(store, RunStore) else RunStore(store)
        self.clock = clock or RealClock()
        self.analyzer = analyzer or StreamAnalyzer()
        self.config = config
        self.name = name
        self.approval_actors = approval_actors
        self.approval_mode = approval_mode  # "enforce", or "record" on rehearsal twins
        self.active_run: Run | None = None
        self._approvals: dict[str, Approval] = {}
        self._leases: list[_Lease] = []
        self._last_set: dict[tuple[str, str], float] = {}
        self._alerts: list[dict[str, Any]] = []
        self._subscribers: list[Callable[[dict[str, Any]], None]] = []
        self._lock = threading.RLock()
        self.interlocks = list(interlocks or [])
        self.stopped: dict[str, Any] | None = None  # set by emergency_stop until reset
        self._last_reading: dict[str, dict[str, float]] = {}

    # --- construction ---------------------------------------------------------
    @classmethod
    def from_config(cls, config: dict[str, Any] | str | Path, store: RunStore | str | Path | None = None) -> Bench:
        if not isinstance(config, dict):
            config = yaml.safe_load(Path(config).read_text())
        config = copy.deepcopy(config)
        clock = SimClock() if config.get("clock", "real") == "sim" else RealClock()
        instruments = build_instruments(config, clock)
        rules = rules_from_config(config.get("rules", []))
        return cls(
            instruments,
            store if store is not None else config.get("store", ".labframe"),
            clock=clock,
            analyzer=StreamAnalyzer(rules=rules),
            interlocks=[Interlock(**i) for i in config.get("interlocks", [])],
            config=config,
            name=config.get("name", "bench"),
        )

    @classmethod
    def simulated(cls, store: RunStore | str | Path = ".labframe", seed: int = 0) -> Bench:
        return cls.from_config(default_sim_config(seed), store=store)

    def twin(self, store: RunStore | str | Path | None = None) -> Bench:
        """A simulated copy of this bench in its current state, for rehearsals.

        Simulated instruments are rebuilt from config; real ones are replaced by
        the ``twin:`` driver their config names. Faults are not copied: the twin
        shows what *should* happen.
        """
        if self.config is None:
            raise ValueError("this bench was not built from a config, so it has no twin")
        cfg = copy.deepcopy(self.config)
        for name, spec in cfg.get("instruments", {}).items():
            driver = _import(spec["driver"])
            if not (isinstance(driver, type) and issubclass(driver, SimInstrument)):
                if "twin" not in spec:
                    raise ValueError(f"instrument {name!r} is real and its config names no twin")
                cfg["instruments"][name] = {**spec["twin"], "links": spec["twin"].get("links", spec.get("links", {}))}
        cfg["clock"] = "sim"
        twin = Bench.from_config(cfg, store=store or tempfile.mkdtemp(prefix="labframe-twin-"))
        twin.clock.sleep(self.clock.now() - twin.clock.now())
        for name, inst in self.instruments.items():
            target = twin.instruments[name]
            if isinstance(target, SimInstrument):
                target.sync_from(inst)
        twin.name = f"{self.name} (twin)"
        return twin

    # --- instruments ------------------------------------------------------------
    def instrument(self, name: str) -> Instrument:
        try:
            return self.instruments[name]
        except KeyError:
            raise KeyError(f"no instrument {name!r} (instruments: {', '.join(self.instruments)})") from None

    def list_instruments(self) -> list[dict[str, Any]]:
        return [
            {"name": n, "kind": i.kind, "model": i.model, "simulated": i.simulated, "description": i.description}
            for n, i in self.instruments.items()
        ]

    def describe(self, name: str) -> dict[str, Any]:
        return self.instrument(name).describe()

    def snapshot(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "simulated_clock": bool(getattr(self.clock, "simulated", False)),
            "stopped": self.stopped,
            "interlocks": [i.describe() for i in self.interlocks],
            "instruments": {n: i.describe() for n, i in self.instruments.items()},
        }

    def subscribe(self, callback: Callable[[dict[str, Any]], None]) -> Callable[[], None]:
        self._subscribers.append(callback)

        def unsubscribe() -> None:
            if callback in self._subscribers:
                self._subscribers.remove(callback)

        return unsubscribe

    def _emit(self, record: dict[str, Any]) -> None:
        for cb in list(self._subscribers):
            try:
                cb(record)
            except Exception:  # a broken subscriber must not stop the experiment
                logger.exception("telemetry/event subscriber %r failed", cb)

    def _log(self, type: str, data: dict[str, Any], actor: str = "system") -> None:
        if self.active_run is not None:
            self.store.append_event(self.active_run.run_id, type, data, actor=actor, ts=self.clock.now())
        run_id = self.active_run.run_id if self.active_run is not None else None
        self._emit({"kind": "event", "type": type, "actor": actor, "data": data, "ts": self.clock.now(), "run_id": run_id})

    def read(self, name: str, actor: str = "script") -> dict[str, float]:
        with self._lock:
            values = self.instrument(name).read()
            self._last_reading[name] = values
            ts = self.clock.now()
            record = {"ts": ts, "device": name, "values": values}
            if self.active_run is not None:
                record["run_id"] = self.active_run.run_id
                self.store.append_telemetry(self.active_run.run_id, record)
            self._emit({"kind": "telemetry", **record})
            for alert in self.analyzer.observe(name, values, ts):
                self._raise_alert(alert)
            return values

    def _raise_alert(self, alert: dict[str, Any]) -> None:
        if self.active_run is not None:
            alert["run_id"] = self.active_run.run_id
            self.active_run.alerts += 1
            self.store.save(self.active_run)
        self._alerts.append(alert)
        self._log("alert", alert, actor="analyzer")

    def sample(self, name: str, n: int = 5, interval_s: float = 0.2, actor: str = "script") -> list[dict[str, float]]:
        out = []
        for i in range(n):
            out.append(self.read(name, actor=actor))
            if i < n - 1:
                self.clock.sleep(interval_s)
        return out

    def wait(self, seconds: float, actor: str = "script", reason: str | None = None) -> None:
        if seconds < 0 or seconds > 24 * 3600:
            raise ValueError("wait must be between 0 s and 24 h")
        self._log("action.wait", {"seconds": seconds, "reason": reason}, actor=actor)
        self.clock.sleep(seconds)

    # --- control -------------------------------------------------------------------
    def set(self, name: str, setting: str, value: float, actor: str = "script", reason: str | None = None) -> dict[str, Any]:
        """Change a setting, enforcing its safety envelope and approval policy.

        Raises :class:`SafetyError` if refused, :class:`ApprovalRequired` if a
        person must approve first. Either way the attempt is in the ledger.
        """
        with self._lock:
            inst = self.instrument(name)
            spec = inst.setting(setting)
            current = inst.current_settings().get(setting)
            now = self.clock.now()
            attempt = {"instrument": name, "setting": setting, "value": value, "previous": current, "reason": reason}
            try:
                if self.stopped is not None:
                    raise SafetyError(
                        f"the bench is emergency-stopped ({self.stopped['reason']}); a person must reset it first",
                        rule="emergency_stop",
                        details=self.stopped,
                    )
                spec.check(value, current)
                self._check_interlocks(name, setting, float(value))
                last = self._last_set.get((name, setting))
                if spec.min_interval_s and last is not None and now - last < spec.min_interval_s:
                    raise SafetyError(
                        f"{name}.{setting} was changed {now - last:.1f}s ago; wait {spec.min_interval_s}s between changes",
                        rule="rate_limit",
                    )
            except SafetyError as exc:
                self._log("action.refused", {**attempt, "rule": exc.rule, "message": str(exc)}, actor=actor)
                raise
            if spec.needs_approval(float(value)) and actor.split(":")[0] in self.approval_actors:
                if not self._lease_allows(name, setting, float(value), now):
                    if self.approval_mode == "record":
                        self._log("approval.would_require", attempt, actor=actor)
                    else:
                        approval = self._request_approval(name, setting, float(value), actor, reason, now)
                        raise ApprovalRequired(approval)
            inst.apply(setting, float(value))
            self._last_set[(name, setting)] = now
            self.analyzer.setting_changed(name, now)
            self._log("action.set", attempt, actor=actor)
            return {"status": "applied", **attempt, "unit": spec.unit}

    def _lease_allows(self, name: str, setting: str, value: float, now: float) -> bool:
        return any(
            lease.instrument == name and lease.setting == setting and value <= lease.up_to + 1e-12 and now < lease.expires_at
            for lease in self._leases
        )

    def _request_approval(self, name: str, setting: str, value: float, actor: str, reason: str | None, now: float) -> Approval:
        for a in self._approvals.values():
            if a.status == "pending" and (a.instrument, a.setting) == (name, setting) and value <= a.value:
                return a
        approval = Approval(
            id=f"apr-{secrets.token_hex(3)}",
            instrument=name,
            setting=setting,
            value=value,
            actor=actor,
            reason=reason,
            created_at=now,
            run_id=self.active_run.run_id if self.active_run else None,
        )
        self._approvals[approval.id] = approval
        self._log("approval.requested", approval.to_dict(), actor=actor)
        return approval

    def approvals(self, status: str | None = "pending") -> list[dict[str, Any]]:
        return [a.to_dict() for a in self._approvals.values() if status is None or a.status == status]

    def approve(self, approval_id: str, by: str = "human", lease_s: float = APPROVAL_LEASE_S) -> dict[str, Any]:
        with self._lock:
            self._require_person(by)
            a = self._approvals[approval_id]
            if a.status != "pending":
                raise ValueError(f"approval {approval_id} is already {a.status}")
            now = self.clock.now()
            a.status, a.decided_by, a.decided_at, a.expires_at = "approved", by, now, now + lease_s
            self._leases.append(_Lease(a.instrument, a.setting, a.value, a.expires_at, a.id))
            self._log("approval.granted", a.to_dict(), actor=by)
            return a.to_dict()

    def deny(self, approval_id: str, by: str = "human", reason: str | None = None) -> dict[str, Any]:
        with self._lock:
            self._require_person(by)
            a = self._approvals[approval_id]
            if a.status != "pending":
                raise ValueError(f"approval {approval_id} is already {a.status}")
            a.status, a.decided_by, a.decided_at = "denied", by, self.clock.now()
            self._log("approval.denied", {**a.to_dict(), "why": reason}, actor=by)
            return a.to_dict()

    def _check_interlocks(self, name: str, setting: str, value: float) -> None:
        for lock in self.interlocks:
            if (lock.block_device, lock.block_setting) != (name, setting) or value <= lock.above:
                continue
            reading = self.instrument(lock.device).read()  # fresh reading: never trust a stale one for safety
            self._last_reading[lock.device] = reading
            observed = reading.get(lock.metric)
            if observed is None or not lock.condition_holds(float(observed)):
                raise SafetyError(
                    f"interlock: {lock.message or lock.describe()} ({lock.device}.{lock.metric} is {observed})",
                    rule="interlock",
                    details={"interlock": lock.describe(), "observed": observed},
                )

    def emergency_stop(self, actor: str = "human", reason: str = "emergency stop") -> dict[str, Any]:
        """Drive every instrument to its safe defaults and refuse all changes until :meth:`reset`.

        Anyone (including an agent) may stop the bench; only a person may reset it.
        """
        with self._lock:
            applied = self.safe_state(actor=actor, reason=reason)
            self.stopped = {"by": actor, "reason": reason, "at": self.clock.now()}
            self._log("bench.emergency_stop", {**self.stopped, "applied": applied}, actor=actor)
            return {"stopped": True, **self.stopped, "applied": applied}

    def reset(self, by: str = "human") -> dict[str, Any]:
        with self._lock:
            self._require_person(by, "reset an emergency stop")
            was = self.stopped
            self.stopped = None
            self._log("bench.reset", {"was": was}, actor=by)
            return {"stopped": False, "was": was}

    def _require_person(self, by: str, what: str = "decide approvals") -> None:
        """Approvals and resets are decisions for people, never for the actors they gate."""
        if by.split(":")[0] in self.approval_actors or not by.startswith("human"):
            raise PermissionError(f"only a person (actor 'human:<name>') can {what}; got {by!r}")

    def safe_state(self, actor: str = "system", reason: str = "safe state") -> list[dict[str, Any]]:
        """Return every setting to its declared default (e.g. after an abort)."""
        applied = []
        with self._lock:
            for name, inst in self.instruments.items():
                for spec in inst.settings():
                    if spec.default is None:
                        continue
                    inst.apply(spec.name, spec.default)
                    self.analyzer.setting_changed(name, self.clock.now())
                    applied.append({"instrument": name, "setting": spec.name, "value": spec.default})
            self._log("action.safe_state", {"reason": reason, "applied": applied}, actor=actor)
        return applied

    # --- faults (simulation only) --------------------------------------------------
    def inject_fault(self, name: str, kind: str, actor: str = "human", **params: Any) -> dict[str, Any]:
        inst = self.instrument(name)
        if not isinstance(inst, SimInstrument):
            raise ValueError(f"{name} is a real instrument; faults can only be injected into simulations")
        fault = inst.inject_fault(kind, **params)
        self._log("sim.fault_injected", {"instrument": name, **fault.to_dict()}, actor=actor)
        return fault.to_dict()

    def clear_faults(self) -> None:
        for inst in self.instruments.values():
            if isinstance(inst, SimInstrument):
                inst.clear_faults()

    # --- runs ------------------------------------------------------------------------
    def start_run(
        self,
        experiment: str,
        *,
        params: dict[str, Any] | None = None,
        project: str | None = None,
        notes: list[str] | None = None,
        tags: list[str] | None = None,
        parent_run_id: str | None = None,
        rerun_of: str | None = None,
        actor: str = "script",
    ) -> Run:
        with self._lock:
            if self.active_run is not None:
                raise RuntimeError(f"run {self.active_run.run_id} is still active; end it first")
            run = self.store.create(
                experiment,
                params=params,
                project=project,
                notes=notes or [],
                tags=tags or [],
                parent_run_id=parent_run_id,
                rerun_of=rerun_of,
                bench=self.snapshot(),
                now=self.clock.now(),
            )
            self.active_run = run
            self._log("run.started", {"experiment": experiment, "params": params or {}, "project": project}, actor=actor)
            return run

    def end_run(
        self,
        status: str | None = None,
        results: dict[str, Any] | None = None,
        actor: str = "script",
        note: str | None = None,
    ) -> Run:
        with self._lock:
            run = self._require_run()
            if results:
                run.results.update(results)
            if note:
                run.notes.append(note)
            run.status = status or ("flagged" if run.alerts else "completed")
            run.ended_at = self.clock.now()
            self.store.save(run)
            self._log("run.ended", {"status": run.status, "results": run.results}, actor=actor)
            self.active_run = None
            return run

    def annotate(self, text: str, actor: str = "human") -> None:
        with self._lock:
            run = self._require_run()
            run.notes.append(text)
            self.store.save(run)
            self._log("note", {"text": text}, actor=actor)

    def record_results(self, results: dict[str, Any], actor: str = "script") -> None:
        with self._lock:
            run = self._require_run()
            run.results.update(results)
            self.store.save(run)
            self._log("results", results, actor=actor)

    def record_table(self, name: str, rows: list[dict[str, Any]], actor: str = "script") -> str:
        with self._lock:
            run = self._require_run()
            rel = self.store.write_table(run.run_id, name, rows)
            run.files = self.store.get(run.run_id).files
            self._log("data.table", {"file": rel, "rows": len(rows)}, actor=actor)
            return rel

    def alerts(self, since_run_start: bool = True) -> list[dict[str, Any]]:
        if since_run_start and self.active_run is not None:
            return [a for a in self._alerts if a.get("run_id") == self.active_run.run_id]
        return list(self._alerts)

    def _require_run(self) -> Run:
        if self.active_run is None:
            raise RuntimeError("no active run; start one with start_run")
        return self.active_run

    def run_protocol(self, name: str, args: dict[str, Any] | None = None, actor: str = "script") -> dict[str, Any]:
        """Run a named protocol (see :mod:`labframe.protocols`) inside the active run.

        If no run is active, one is started for the protocol and ended after it.
        """
        from labframe.protocols import get_protocol

        proto = get_protocol(name)
        args = dict(args or {})
        own_run = self.active_run is None
        if own_run:
            self.start_run(proto.experiment, params=args, actor=actor)
        run = self._require_run()
        entry = {"name": name, "args": args, "started": self.clock.now(), "status": "running"}
        run.protocols.append(entry)
        self.store.save(run)
        self._log("protocol.started", {"name": name, "args": args}, actor=actor)
        try:
            result = proto.fn(self, actor=actor, **args)
        except Exception as exc:
            entry.update(status="failed", ended=self.clock.now(), error=str(exc))
            self.store.save(run)
            self._log("protocol.failed", {"name": name, "error": str(exc), "error_type": type(exc).__name__}, actor=actor)
            if own_run:
                self.end_run(status="failed", actor=actor, note=f"{name} failed: {exc}")
            raise
        entry.update(status="completed", ended=self.clock.now())
        self.store.save(run)
        self._log("protocol.completed", {"name": name, "results": result.get("results", {})}, actor=actor)
        if own_run:
            self.end_run(results=result.get("results"), actor=actor)
        result["run_id"] = run.run_id
        return result

    def close(self) -> None:
        for inst in self.instruments.values():
            inst.close()

