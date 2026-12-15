"""Bench state that survives restarts: approvals, leases, and emergency stops.

Safety decisions must not live only in a process's memory. A bench that was
emergency-stopped has to come back stopped after a crash; an approval a person
granted shouldn't vanish when the server restarts; and two processes sharing a
store (say ``labframe serve`` and ``labframe mcp``) must see the same approvals.

All of it is kept in ``<store>/bench/ledger.ndjson``, a hash-chained ledger of
its own. The in-memory view is rebuilt by replaying it, and re-synced before
every safety decision, so a person can approve from any process (including
``labframe approve --store``) and the bench serving the agent sees it at once.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, fields
from pathlib import Path
from typing import Any

from labframe.ledger import Ledger


@dataclass
class Approval:
    id: str
    instrument: str
    setting: str
    value: float
    actor: str
    reason: str | None
    created_at: float
    status: str = "pending"  # pending | approved | denied
    decided_by: str | None = None
    decided_at: float | None = None
    expires_at: float | None = None
    run_id: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> Approval:
        names = {f.name for f in fields(cls)}
        return cls(**{k: v for k, v in d.items() if k in names})


class BenchState:
    def __init__(self, root: str | Path):
        self.ledger = Ledger(Path(root) / "bench" / "ledger.ndjson")
        self.approvals: dict[str, Approval] = {}
        self.stopped: dict[str, Any] | None = None
        self._offset = 0
        self.sync()

    def sync(self) -> None:
        events, self._offset = self.ledger.read_from(self._offset)
        for e in events:
            self._apply(e)

    def record(self, type: str, data: dict[str, Any], actor: str, ts: float) -> dict[str, Any]:
        event = self.ledger.append(type, data, actor=actor, ts=ts)
        self.sync()
        return event

    def _apply(self, e: dict[str, Any]) -> None:
        t, d = e["type"], e["data"]
        if t == "approval.requested":
            self.approvals[d["id"]] = Approval.from_dict(d)
        elif t in ("approval.granted", "approval.denied") and d.get("id") in self.approvals:
            a = self.approvals[d["id"]]
            a.status = "approved" if t == "approval.granted" else "denied"
            a.decided_by, a.decided_at, a.expires_at = d.get("decided_by"), d.get("decided_at"), d.get("expires_at")
        elif t == "bench.emergency_stop":
            self.stopped = {k: d.get(k) for k in ("by", "reason", "at")}
        elif t == "bench.reset":
            self.stopped = None

    def lease_allows(self, instrument: str, setting: str, value: float, now: float) -> bool:
        return any(
            a.status == "approved"
            and (a.instrument, a.setting) == (instrument, setting)
            and value <= a.value + 1e-12
            and a.expires_at is not None
            and now < a.expires_at
            for a in self.approvals.values()
        )


def decide_offline(root: str | Path, approval_id: str, by: str, approve: bool, lease_s: float = 15 * 60, reason: str | None = None) -> dict[str, Any]:
    """Approve or deny a request straight in the store, with no server running.

    The bench serving the agent picks the decision up on its next safety check.
    Lease times use the wall clock.
    """
    import time

    if not by.startswith("human"):
        raise PermissionError(f"only a person (actor 'human:<name>') can decide approvals; got {by!r}")
    state = BenchState(root)
    a = state.approvals.get(approval_id)
    if a is None:
        raise KeyError(f"no approval {approval_id!r}")
    if a.status != "pending":
        raise ValueError(f"approval {approval_id} is already {a.status}")
    now = time.time()
    if approve:
        data = {**a.to_dict(), "status": "approved", "decided_by": by, "decided_at": now, "expires_at": now + lease_s}
        state.record("approval.granted", data, actor=by, ts=now)
    else:
        data = {**a.to_dict(), "status": "denied", "decided_by": by, "decided_at": now, "why": reason}
        state.record("approval.denied", data, actor=by, ts=now)
    return state.approvals[approval_id].to_dict()
