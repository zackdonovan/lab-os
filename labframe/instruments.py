"""Instrument abstraction: typed channels, writable settings, and safety envelopes.

Every instrument, simulated or real, exposes the same small surface:

* ``channels()``  what can be measured (name, unit)
* ``settings()``  what can be changed, each with a safety envelope
* ``read()``      one measurement of every channel
* ``apply()``     change one setting (only ever called by the Bench, after checks)

Agents never call ``apply`` directly. The :class:`~labframe.bench.Bench` checks
every request against the setting's envelope first, so the limits hold no matter
what model, script, or person is driving.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass, field, fields, replace
from typing import Any


class SafetyError(Exception):
    """A requested action falls outside an instrument's safety envelope."""

    def __init__(self, message: str, *, rule: str, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.rule = rule
        self.details = details or {}


@dataclass(frozen=True)
class Channel:
    """A measurable quantity."""

    name: str
    unit: str = ""
    description: str = ""


@dataclass(frozen=True)
class Setting:
    """A writable parameter and the envelope it must stay inside.

    ``minimum``/``maximum`` bound the value. ``max_step`` bounds how far one
    request may move it from its current value (no slamming a heater from 10 to
    90 C in one go). ``approval_above`` marks the region where a person must
    approve before the change is applied. ``min_interval_s`` rate-limits changes.
    """

    name: str
    unit: str = ""
    minimum: float | None = None
    maximum: float | None = None
    max_step: float | None = None
    approval_above: float | None = None
    min_interval_s: float | None = None
    description: str = ""
    default: float | None = None

    def check(self, value: float, current: float | None) -> None:
        """Raise :class:`SafetyError` if ``value`` violates the envelope."""
        if not isinstance(value, (int, float)) or value != value:  # NaN check
            raise SafetyError(
                f"{self.name}: value must be a finite number, got {value!r}",
                rule="type",
            )
        if self.minimum is not None and value < self.minimum:
            raise SafetyError(
                f"{self.name}={value}{self.unit} is below the minimum {self.minimum}{self.unit}",
                rule="minimum",
                details={"minimum": self.minimum, "requested": value},
            )
        if self.maximum is not None and value > self.maximum:
            raise SafetyError(
                f"{self.name}={value}{self.unit} exceeds the maximum {self.maximum}{self.unit}",
                rule="maximum",
                details={"maximum": self.maximum, "requested": value},
            )
        if self.max_step is not None and current is not None and abs(value - current) > self.max_step + 1e-12:
            raise SafetyError(
                f"{self.name}: a change from {current}{self.unit} to {value}{self.unit} "
                f"exceeds the max step of {self.max_step}{self.unit}",
                rule="max_step",
                details={"max_step": self.max_step, "current": current, "requested": value},
            )

    def needs_approval(self, value: float) -> bool:
        return self.approval_above is not None and value > self.approval_above

    def to_dict(self) -> dict[str, Any]:
        return {k: v for k, v in asdict(self).items() if v not in (None, "")}


@dataclass
class InstrumentInfo:
    name: str
    kind: str
    model: str
    description: str
    channels: list[Channel] = field(default_factory=list)
    settings: list[Setting] = field(default_factory=list)
    simulated: bool = False


class Instrument(ABC):
    """Base class for anything the Bench can control or read."""

    kind: str = "instrument"
    model: str = "generic"
    description: str = ""
    simulated: bool = False

    def __init__(self, name: str):
        self.name = name
        self._values: dict[str, float] = {}

    # --- what drivers implement -------------------------------------------------
    @abstractmethod
    def channels(self) -> list[Channel]: ...

    def settings(self) -> list[Setting]:
        return []

    @abstractmethod
    def read(self) -> dict[str, float]:
        """Return one reading of every channel."""

    def apply(self, setting: str, value: float) -> None:
        """Change a setting on the device. Called only after safety checks."""
        raise NotImplementedError(f"{self.name} has no writable settings")

    def close(self) -> None:  # pragma: no cover - default no-op
        pass

    # --- shared behaviour ----------------------------------------------------------
    def envelope_settings(self) -> list[Setting]:
        """The settings with any envelope overrides from the bench config applied.

        A lab tightens a driver's envelope in config (``envelope:`` under an
        instrument) to encode what it knows about the device under test.
        """
        overrides = getattr(self, "envelope_overrides", None) or {}
        out = []
        for s in self.settings():
            o = overrides.get(s.name)
            out.append(replace(s, **o) if o else s)
        return out

    def set_envelope_overrides(self, overrides: dict[str, dict[str, Any]]) -> None:
        names = {s.name for s in self.settings()}
        allowed = {f.name for f in fields(Setting)} - {"name", "unit"}
        for setting, o in overrides.items():
            if setting not in names:
                raise KeyError(f"{self.name}: envelope override for unknown setting {setting!r}")
            bad = set(o) - allowed
            if bad:
                raise ValueError(f"{self.name}.{setting}: unknown envelope fields {sorted(bad)}")
        self.envelope_overrides = {k: dict(v) for k, v in overrides.items()}

    def setting(self, name: str) -> Setting:
        for s in self.envelope_settings():
            if s.name == name:
                return s
        known = ", ".join(s.name for s in self.settings()) or "none"
        raise KeyError(f"{self.name} has no setting {name!r} (settings: {known})")

    def current_settings(self) -> dict[str, float]:
        return dict(self._values)

    def info(self) -> InstrumentInfo:
        return InstrumentInfo(
            name=self.name,
            kind=self.kind,
            model=self.model,
            description=self.description,
            channels=self.channels(),
            settings=self.envelope_settings(),
            simulated=self.simulated,
        )

    def describe(self) -> dict[str, Any]:
        info = self.info()
        return {
            "name": info.name,
            "kind": info.kind,
            "model": info.model,
            "description": info.description,
            "simulated": info.simulated,
            "channels": [asdict(c) for c in info.channels],
            "settings": [s.to_dict() for s in info.settings],
            "current_settings": self.current_settings(),
        }
