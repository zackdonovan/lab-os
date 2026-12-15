"""Real hardware over SCPI: describe any pyvisa instrument declaratively.

Most bench instruments (power supplies, meters, SMUs, scopes) speak SCPI over
VISA. Rather than a driver class per model, :class:`ScpiInstrument` takes the
commands from config::

    psu:
      driver: labframe.scpi:ScpiInstrument
      options:
        resource: "TCPIP0::192.168.1.20::5025::SOCKET"
        channels:
          voltage_v: {query: ":MEAS:VOLT?", unit: V}
          current_ma: {query: ":MEAS:CURR?", unit: mA, scale: 1000}
        settings:
          voltage_v:
            write: ":SOUR:VOLT {value}"
            query: ":SOUR:VOLT?"
            unit: V
            minimum: 0
            maximum: 12
            max_step: 2
      twin: {driver: labframe.sim_psu:SimPowerSupply}

The safety envelope in ``settings`` is enforced by the Bench before
:meth:`ScpiInstrument.apply` is ever called; this class only talks to the
device. The VISA resource is opened lazily on first use, so a bench can be
built (and described) on a machine where the instrument is switched off.

Needs pyvisa (``pip install "labframe[visa]"``); pass
``backend="path/to/device.yaml@sim"`` to run against a pyvisa-sim definition.
"""

from __future__ import annotations

import os
import re
import threading
from typing import Any

from labframe.instruments import Channel, Instrument, Setting

_INSTALL_HINT = 'install it with `pip install "labframe[visa]"` (or `pip install pyvisa pyvisa-sim`)'
_NUMBER = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")
_SETTING_FIELDS = ("unit", "minimum", "maximum", "max_step", "approval_above", "min_interval_s", "description", "default")


def parse_number(text: str) -> float:
    """Parse a SCPI numeric response such as ``+1.234E+00``, ``1.5,V`` or ``VOLT 1.5``."""
    s = text.strip()
    try:
        return float(s.split(",")[0].strip())
    except ValueError:
        pass
    match = _NUMBER.search(s)
    if match is None:
        raise ValueError(f"no number in instrument response {text!r}")
    return float(match.group(0))


def _resolve_backend(backend: str | None) -> str | None:
    """Make a relative pyvisa-sim file path absolute (relative to the working directory)."""
    if not backend or not backend.endswith("@sim"):
        return backend
    path = backend[: -len("@sim")]
    if not path or os.path.isabs(path):
        return backend  # "@sim" alone means pyvisa-sim's built-in default.yaml
    if not os.path.exists(path):
        raise FileNotFoundError(
            f"pyvisa-sim definition {path!r} not found relative to the working directory {os.getcwd()!r}; "
            "use an absolute path or run from the directory the config's paths are relative to"
        )
    return os.path.abspath(path) + "@sim"


class ScpiInstrument(Instrument):
    """Any SCPI instrument reachable through pyvisa, described by its commands."""

    def __init__(
        self,
        name: str,
        resource: str,
        backend: str | None = None,
        kind: str = "scpi",
        model: str | None = None,
        channels: dict[str, dict[str, Any]] | None = None,
        settings: dict[str, dict[str, Any]] | None = None,
        idn_query: str | None = "*IDN?",
        timeout_ms: int = 2000,
        write_termination: str | None = None,
        read_termination: str | None = None,
        description: str = "",
    ):
        super().__init__(name)
        self.resource_name = resource
        self.backend = backend
        self.kind = kind
        self._model = model
        self.description = description or f"SCPI instrument at {resource}"
        self.idn_query = idn_query
        self.timeout_ms = timeout_ms
        self.write_termination = write_termination
        self.read_termination = read_termination
        self._channel_specs = self._validate_channels(channels or {})
        self._setting_specs = self._validate_settings(settings or {})
        self._settings = [
            Setting(name=s, **{k: spec[k] for k in _SETTING_FIELDS if k in spec})
            for s, spec in self._setting_specs.items()
        ]
        self._channels = [
            Channel(c, spec.get("unit", ""), spec.get("description", "")) for c, spec in self._channel_specs.items()
        ]
        self._rm: Any = None
        self._inst: Any = None
        self._synced = False
        self._lock = threading.RLock()

    # --- config validation ------------------------------------------------------
    def _validate_channels(self, channels: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
        for cname, spec in channels.items():
            if not isinstance(spec, dict) or not spec.get("query"):
                raise ValueError(f"{self.name}: channel {cname!r} needs a 'query' command (e.g. ':MEAS:VOLT?')")
        return {k: dict(v) for k, v in channels.items()}

    def _validate_settings(self, settings: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
        for sname, spec in settings.items():
            if not isinstance(spec, dict) or not spec.get("write"):
                raise ValueError(f"{self.name}: setting {sname!r} needs a 'write' command (e.g. ':SOUR:VOLT {{value}}')")
            if "{value" not in spec["write"]:
                raise ValueError(f"{self.name}: setting {sname!r} write command must contain '{{value}}'")
            unknown = set(spec) - set(_SETTING_FIELDS) - {"write", "query", "scale"}
            if unknown:
                raise ValueError(f"{self.name}: setting {sname!r} has unknown keys {sorted(unknown)}")
        return {k: dict(v) for k, v in settings.items()}

    # --- connection -------------------------------------------------------------------
    def _open(self) -> Any:
        if self._inst is not None:
            return self._inst
        try:
            import pyvisa
        except ImportError as exc:
            raise ImportError(f"{self.name}: ScpiInstrument needs pyvisa; {_INSTALL_HINT}") from exc
        backend = _resolve_backend(self.backend)
        if backend and backend.endswith("@sim"):
            try:
                import pyvisa_sim  # noqa: F401
            except ImportError as exc:
                raise ImportError(f"{self.name}: backend {self.backend!r} needs pyvisa-sim; {_INSTALL_HINT}") from exc
        try:
            rm = pyvisa.ResourceManager(backend) if backend else pyvisa.ResourceManager()
            inst = rm.open_resource(self.resource_name)
        except Exception as exc:
            raise ConnectionError(
                f"{self.name}: could not open VISA resource {self.resource_name!r}"
                f"{f' with backend {self.backend!r}' if self.backend else ''}: {exc}"
            ) from exc
        inst.timeout = self.timeout_ms
        if self.write_termination is not None:
            inst.write_termination = self.write_termination
        if self.read_termination is not None:
            inst.read_termination = self.read_termination
        self._rm, self._inst = rm, inst
        return inst

    def query(self, command: str) -> str:
        """Send a raw query and return the stripped response."""
        with self._lock:
            inst = self._open()
            try:
                return str(inst.query(command)).strip()
            except Exception as exc:
                raise OSError(f"{self.name}: query {command!r} failed: {exc}") from exc

    def write(self, command: str) -> None:
        """Send a raw command."""
        with self._lock:
            inst = self._open()
            try:
                inst.write(command)
            except Exception as exc:
                raise OSError(f"{self.name}: write {command!r} failed: {exc}") from exc

    def close(self) -> None:
        with self._lock:
            inst, rm = self._inst, self._rm
            self._inst = self._rm = None
            self._synced = False
            for obj in (inst, rm):
                if obj is not None:
                    try:
                        obj.close()
                    except Exception:
                        pass

    # --- Instrument interface ---------------------------------------------------
    @property
    def model(self) -> str:  # type: ignore[override]
        if self._model is None and self.idn_query:
            try:
                self._model = self.query(self.idn_query)
            except Exception:
                return "unknown (no *IDN? response)"
        return self._model or "unknown"

    def channels(self) -> list[Channel]:
        return list(self._channels)

    def settings(self) -> list[Setting]:
        return list(self._settings)

    def read(self) -> dict[str, float]:
        out: dict[str, float] = {}
        with self._lock:
            for cname, spec in self._channel_specs.items():
                raw = self.query(spec["query"])
                try:
                    value = parse_number(raw)
                except ValueError as exc:
                    raise ValueError(f"{self.name}.{cname}: {exc}") from None
                out[cname] = value * float(spec.get("scale", 1.0))
        return out

    def apply(self, setting: str, value: float) -> None:
        spec = self._setting_specs.get(setting)
        if spec is None:
            raise KeyError(f"{self.name} has no setting {setting!r} (settings: {', '.join(self._setting_specs) or 'none'})")
        device_value = float(value) / float(spec.get("scale", 1.0))
        with self._lock:
            self.write(spec["write"].format(value=device_value))
            self._values[setting] = float(value)

    def current_settings(self) -> dict[str, float]:
        """Settings as last written, or read back from the device the first time.

        Reading back matters for safety: the Bench's ``max_step`` check needs to
        know where the device is before the first change.
        """
        with self._lock:
            if not self._synced:
                self._synced = True
                for sname, spec in self._setting_specs.items():
                    if sname in self._values or not spec.get("query"):
                        continue
                    try:
                        raw = self.query(spec["query"])
                        self._values[sname] = parse_number(raw) * float(spec.get("scale", 1.0))
                    except Exception:
                        self._synced = False  # try again next time (device may be off)
            return dict(self._values)
