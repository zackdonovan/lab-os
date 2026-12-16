"""Labframe under Bluesky: limits, approvals, e-stop, and an audit ledger for every move a plan makes.

Bluesky and ophyd already orchestrate and drive instruments at synchrotrons and in many
labs. This module puts Labframe's safety layer *underneath* them, so existing plans and
devices keep working while every ``set`` goes through the Bench: its envelopes, approval
leases, interlocks, armed flag, and emergency stop, recorded in the hash-chained run
ledger under the name of whoever is driving (a person's plan or an agent's)::

    from bluesky import RunEngine
    import bluesky.plans as bp
    from labframe.bluesky import install, ophyd_bench

    bench = ophyd_bench({"m1": m1, "det": det}, store=".labframe",
                        envelopes={"m1": {"minimum": -5, "maximum": 5, "max_step": 1, "default": 0}})
    RE = RunEngine({})
    install(RE, bench, actor="human:zack")
    RE(bp.scan([det], m1, -1, 1, 11))      # each move is checked, applied, and logged

The pieces:

* :class:`OphydInstrument` wraps an ophyd device (signal, positioner, ``ophyd.sim``
  device) as a Labframe instrument. Channels come from the device's ``describe()`` keys;
  settings from its settable components, with envelopes from config intersected with the
  device's own limits (never looser than the device).
* :class:`GuardedDevice` / :func:`guard` is an ophyd-compatible proxy whose ``set``
  goes through ``bench.set``. A refusal raises from ``set``, which the RunEngine throws
  into the plan, so the plan stops cleanly (``exit_status='fail'``) with the device untouched.
* :class:`LabframeSafety` / :func:`install` hooks a RunEngine: a plan preprocessor
  (dry-runs each plan first and refuses it before any motion if any step would be
  refused or needs approval; reroutes ``set`` messages aimed at raw bench devices through
  their guard; refuses sets to devices the bench doesn't know), a ``msg_hook`` backstop,
  a document subscription that writes start/descriptor/event/stop into the Labframe run,
  a ``state_hook`` that closes the run, and an emergency-stop wire: any
  ``bench.emergency_stop()`` (this process, or another one sharing the store) aborts
  the RunEngine while the bench drives devices to their safe defaults.
* :func:`check_plan` dry-runs a plan without moving anything; :func:`bluesky_tools`
  adds ``list_bluesky_plans``, ``check_bluesky_plan`` and ``run_bluesky_plan`` to a
  :class:`~labframe.agent.tools.ToolDispatcher`, so agents submit plans by name.

Needs bluesky and ophyd (``pip install "labframe[bluesky]"``). Neither is imported
until it is used.
"""

from __future__ import annotations

import contextlib
import gc
import inspect
import logging
import math
import numbers
import sys
import threading
import time
import uuid
import weakref
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field, replace
from typing import TYPE_CHECKING, Any

from labframe.adapters import SETTING_FIELDS, as_float, import_object, intersect_envelope
from labframe.instruments import Channel, Instrument, SafetyError, Setting

if TYPE_CHECKING:
    from labframe.agent.tools import Tool, ToolDispatcher
    from labframe.bench import Bench

logger = logging.getLogger("labframe")

_INSTALL_HINT = 'install them with `pip install "labframe[bluesky]"` (or `pip install bluesky ophyd`)'

__all__ = [
    "GuardedDevice",
    "LabframeSafety",
    "OphydInstrument",
    "bluesky_tools",
    "check_plan",
    "default_plans",
    "guard",
    "install",
    "ophyd_bench",
    "recreate_plan",
]


def _ophyd() -> Any:
    try:
        import ophyd
        import ophyd.status
    except ImportError as exc:
        raise ImportError(f"labframe.bluesky needs ophyd; {_INSTALL_HINT}") from exc
    return ophyd


def _bluesky() -> Any:
    try:
        import bluesky
        import bluesky.plans
        import bluesky.utils
    except ImportError as exc:
        raise ImportError(f"labframe.bluesky needs bluesky; {_INSTALL_HINT}") from exc
    return bluesky


def _done_status() -> Any:
    st = _ophyd().status.Status()
    st.set_finished()
    return st


def _number(value: Any) -> Any:
    """numpy scalars and ints as float; anything else unchanged (the envelope refuses non-numbers)."""
    if isinstance(value, numbers.Real) and not isinstance(value, bool):
        return float(value)
    return value


def _jsonable(value: Any) -> Any:
    if isinstance(value, bool) or value is None or isinstance(value, str):
        return value
    if isinstance(value, numbers.Real):
        v = float(value) if not isinstance(value, int) else value
        return v if not isinstance(v, float) or math.isfinite(v) else None
    if isinstance(value, dict):
        return {str(k): _jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    return repr(value)


# =========================================================================================
# OphydInstrument: an ophyd device as a Labframe instrument
# =========================================================================================

_NUMERIC_DTYPES = ("number", "integer", "boolean")


def _is_settable(obj: Any) -> bool:
    return callable(getattr(obj, "set", None)) and getattr(obj, "write_access", True) is not False


def _is_positioner(obj: Any) -> bool:
    return _is_settable(obj) and hasattr(type(obj), "position")


def _limit_value(x: Any) -> float | None:
    if x is None:
        return None
    if callable(getattr(x, "get", None)) and not isinstance(x, dict):
        x = x.get()
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) else None


def device_range(obj: Any) -> tuple[float | None, float | None] | None:
    """The range an ophyd object enforces itself: ``limits`` and/or ``low/high_limit_travel``.

    ophyd's convention is that equal limits (the ``(0, 0)`` default) mean "no limits".
    Several sources are intersected. Returns None if the object declares no range.
    """
    ranges: list[tuple[float, float]] = []
    try:
        lim = getattr(obj, "limits", None)
    except Exception:
        lim = None
    if isinstance(lim, (tuple, list)) and len(lim) == 2:
        lo, hi = _limit_value(lim[0]), _limit_value(lim[1])
        if lo is not None and hi is not None and lo < hi:
            ranges.append((lo, hi))
    try:
        lo, hi = _limit_value(getattr(obj, "low_limit_travel", None)), _limit_value(getattr(obj, "high_limit_travel", None))
    except Exception:
        lo = hi = None
    if lo is not None and hi is not None and lo < hi:
        ranges.append((lo, hi))
    if not ranges:
        return None
    return max(r[0] for r in ranges), min(r[1] for r in ranges)


def _clip(setting: Setting, rng: tuple[float | None, float | None] | None) -> Setting:
    """``setting`` with its range narrowed to ``rng`` (never widened). A non-overlap refuses everything."""
    if rng is None:
        return setting
    lo, hi = setting.minimum, setting.maximum
    if rng[0] is not None:
        lo = rng[0] if lo is None else max(lo, rng[0])
    if rng[1] is not None:
        hi = rng[1] if hi is None else min(hi, rng[1])
    return replace(setting, minimum=lo, maximum=hi)


@dataclass
class _Capture:
    kwargs: dict[str, Any]
    status: Any = None


class OphydInstrument(Instrument):
    """An ophyd device (or signal) whose readings are Labframe channels and whose settable parts are settings.

    In a bench config::

        m1:
          driver: labframe.bluesky:OphydInstrument
          options:
            device_class: "ophyd:EpicsMotor"           # or device: "mymodule:m1" for an existing object
            device_kwargs: {prefix: "XF:31ID-ES{Mtr:1}", name: m1}
            settings:
              position: {minimum: -5, maximum: 5, max_step: 1, approval_above: 4, default: 0}
              velocity: {component: velocity, minimum: 0.1, maximum: 2}

    * **Channels** are the numeric scalar keys of ``device.describe()`` (what ``read()``
      returns: hinted and normal fields). Give ``channels`` as a list of keys, or a mapping
      ``{labframe_name: data_key}``, to choose or rename.
    * **Settings** default to the device itself when it is settable: ``position`` for a
      positioner, ``value`` for a signal. Each entry in ``settings`` may name a
      ``component`` (dotted attribute path, ``""`` for the device itself) and any
      :class:`~labframe.instruments.Setting` envelope field.
    * **Envelope rule.** The effective minimum/maximum is the config's intersected with the
      component's own ``limits`` and ``low_limit_travel``/``high_limit_travel``, re-read on
      every check, so it is never looser than the device (including after bench
      ``envelope:`` overrides).
    * ``apply`` does ``component.set(value).wait(timeout)``; an exception or timeout raises
      :class:`OSError`, so the Bench records a fault and goes to its safe state. A refusal
      by the device itself (``LimitError``/``ValueError``) is re-raised as ``ValueError``.
      When called through a :class:`GuardedDevice` the move is not waited for here: the
      status goes back to the RunEngine, which waits for it without blocking the bench.
    * ``read`` triggers the device first (if ``trigger=True`` and it is triggerable).
    """

    kind = "ophyd"

    def __init__(
        self,
        name: str,
        device: Any = None,
        *,
        device_class: str | type | None = None,
        device_kwargs: dict[str, Any] | None = None,
        channels: list[str] | dict[str, str] | None = None,
        settings: dict[str, dict[str, Any]] | None = None,
        timeout: float = 30.0,
        trigger: bool = True,
        kind: str | None = None,
        model: str | None = None,
        description: str = "",
    ):
        super().__init__(name)
        _ophyd()
        if (device is None) == (device_class is None):
            raise ValueError(f"{name}: give exactly one of `device` (an ophyd object or import path) or `device_class`")
        self._owns = False
        if isinstance(device, str):
            device = import_object(device, "ophyd device", _INSTALL_HINT)
        if device_class is not None:
            cls = import_object(device_class, "ophyd device class", _INSTALL_HINT) if isinstance(device_class, str) else device_class
            kwargs = dict(device_kwargs or {})
            kwargs.setdefault("name", name)
            try:
                device = cls(**kwargs)
            except Exception as exc:
                raise ConnectionError(f"{name}: could not construct {cls!r}: {exc}") from exc
            self._owns = True
        self.device = device
        self.timeout = float(timeout)
        self.trigger = bool(trigger)
        self.kind = kind or ("positioner" if _is_positioner(device) else "signal" if _is_settable(device) else "detector")
        self.model = model or type(device).__name__
        self.simulated = type(device).__module__.startswith("ophyd.sim")
        self.description = description or f"ophyd {type(device).__name__} {getattr(device, 'name', '')!r}"
        self._lock = threading.RLock()
        self._tls = threading.local()
        self._last_range: dict[str, tuple[float | None, float | None] | None] = {}
        self._channel_keys, self._units = self._resolve_channels(channels)
        self._setting_specs = self._resolve_settings(settings)
        for sname, spec in self._setting_specs.items():  # validate the config against the device's limits now
            intersect_envelope(self.name, sname, spec, self._device_range(sname))

    # --- config -----------------------------------------------------------------------
    def _describe(self) -> dict[str, Any]:
        try:
            return dict(self.device.describe())
        except Exception as exc:
            raise ConnectionError(f"{self.name}: describe() on {getattr(self.device, 'name', self.device)!r} failed: {exc}") from exc

    def _resolve_channels(self, channels: list[str] | dict[str, str] | None) -> tuple[dict[str, str], dict[str, str]]:
        desc = self._describe()
        numeric = [k for k, d in desc.items() if d.get("dtype") in _NUMERIC_DTYPES and not d.get("shape")]
        if channels is None:
            mapping = {k: k for k in numeric}
        else:
            mapping = dict(channels) if isinstance(channels, dict) else {k: k for k in channels}
            for cname, key in mapping.items():
                if key not in desc:
                    raise KeyError(f"{self.name}: channel {cname!r}: the device reports no {key!r} (keys: {', '.join(desc)})")
                if key not in numeric:
                    raise ValueError(f"{self.name}: channel {cname!r}: {key!r} is not a numeric scalar ({desc[key].get('dtype')})")
        units = {k: str(desc[k].get("units") or "") for k in mapping.values()}
        return mapping, units

    def _component(self, path: str) -> Any:
        obj = self.device
        for part in [p for p in path.split(".") if p]:
            try:
                obj = getattr(obj, part)
            except AttributeError:
                raise KeyError(f"{self.name}: {getattr(self.device, 'name', 'device')!r} has no component {path!r}") from None
        return obj

    def default_setting_name(self) -> str:
        return "position" if _is_positioner(self.device) else "value"

    def _resolve_settings(self, settings: dict[str, dict[str, Any]] | None) -> dict[str, dict[str, Any]]:
        if settings is None:
            settings = {self.default_setting_name(): {}} if _is_settable(self.device) else {}
        out: dict[str, dict[str, Any]] = {}
        for sname, spec in settings.items():
            spec = dict(spec or {})
            unknown = set(spec) - set(SETTING_FIELDS) - {"component"}
            if unknown:
                raise ValueError(f"{self.name}: setting {sname!r} has unknown keys {sorted(unknown)}")
            spec.setdefault("component", "")
            obj = self._component(spec["component"])
            if not _is_settable(obj):
                what = spec["component"] or getattr(self.device, "name", "the device")
                raise ValueError(f"{self.name}: setting {sname!r}: {what!r} is not settable")
            if "unit" not in spec:
                spec["unit"] = str(getattr(obj, "egu", "") or "")
            out[sname] = spec
        return out

    def _device_range(self, sname: str) -> tuple[float | None, float | None] | None:
        try:
            rng = device_range(self._component(self._setting_specs[sname]["component"]))
        except Exception:
            return self._last_range.get(sname)  # keep the last known limits if they can't be read now
        self._last_range[sname] = rng
        return rng

    # --- Instrument interface ---------------------------------------------------------
    def channels(self) -> list[Channel]:
        return [Channel(c, self._units.get(k, ""), "") for c, k in self._channel_keys.items()]

    def settings(self) -> list[Setting]:
        out = []
        for sname, spec in self._setting_specs.items():
            fields_ = {k: spec[k] for k in ("unit", "max_step", "approval_above", "min_interval_s", "default", "description") if k in spec}
            base = Setting(sname, minimum=spec.get("minimum"), maximum=spec.get("maximum"), **fields_)
            out.append(_clip(base, self._device_range(sname)))
        return out

    def envelope_settings(self) -> list[Setting]:
        # Bench config overrides may replace the range; clip again so it never exceeds the device's own.
        return [_clip(s, self._last_range.get(s.name)) for s in super().envelope_settings()]

    def setting_for(self, obj: Any) -> str | None:
        """The setting whose component is ``obj`` (identity), if any."""
        for sname, spec in self._setting_specs.items():
            try:
                if self._component(spec["component"]) is obj:
                    return sname
            except KeyError:
                continue
        return None

    def read(self) -> dict[str, float]:
        dev = self.device
        with self._lock:
            try:
                if self.trigger and callable(getattr(dev, "trigger", None)):
                    st = dev.trigger()
                    if st is not None and hasattr(st, "wait"):
                        st.wait(self.timeout)
                reading = dev.read()
            except Exception as exc:
                raise OSError(f"{self.name}: reading {getattr(dev, 'name', dev)!r} failed: {type(exc).__name__}: {exc}") from exc
        out: dict[str, float] = {}
        for cname, key in self._channel_keys.items():
            if key not in reading:
                raise OSError(f"{self.name}: {getattr(dev, 'name', dev)!r} no longer reports {key!r}")
            out[cname] = as_float(reading[key]["value"], f"{self.name}.{cname}")
        return out

    def apply(self, setting: str, value: float) -> None:
        spec = self._setting_specs.get(setting)
        if spec is None:
            raise KeyError(f"{self.name} has no setting {setting!r} (settings: {', '.join(self._setting_specs) or 'none'})")
        obj = self._component(spec["component"])
        cap: _Capture | None = getattr(self._tls, "capture", None)
        where = f"{self.name}.{setting}"
        try:
            status = obj.set(value, **(cap.kwargs if cap is not None else {}))
        except ValueError as exc:  # includes ophyd's LimitError: the device itself refused the value
            raise ValueError(f"{where}: the device refused {value!r}: {exc}") from exc
        except Exception as exc:
            raise OSError(f"{where}: set({value!r}) failed: {type(exc).__name__}: {exc}") from exc
        self._values[setting] = float(value)
        if cap is not None:  # a GuardedDevice under a RunEngine: the RE waits for the status
            cap.status = status
            return
        if status is None or not hasattr(status, "wait"):
            return
        try:
            status.wait(self.timeout)
        except Exception as exc:
            raise OSError(f"{where}: moving to {value!r} did not complete within {self.timeout}s: {type(exc).__name__}: {exc}") from exc

    @contextmanager
    def _capturing(self, kwargs: dict[str, Any]) -> Iterator[_Capture]:
        """Within this block (on this thread), apply() hands back the status instead of waiting for it."""
        cap = _Capture(dict(kwargs))
        prev = getattr(self._tls, "capture", None)
        self._tls.capture = cap
        try:
            yield cap
        finally:
            self._tls.capture = prev

    def current_settings(self) -> dict[str, float]:
        """Each setting's live value (a positioner's ``position``, a signal's ``get()``), else the last one set."""
        out = dict(self._values)
        for sname, spec in self._setting_specs.items():
            try:
                obj = self._component(spec["component"])
                v = obj.position if hasattr(type(obj), "position") else obj.get()
            except Exception:
                continue
            if isinstance(v, numbers.Real) and not isinstance(v, bool) and math.isfinite(float(v)):
                out[sname] = float(v)
        return out

    def close(self) -> None:
        if self._owns:
            try:
                self.device.destroy()
            except Exception:
                logger.debug("%s: destroying %r failed", self.name, self.device, exc_info=True)


def ophyd_bench(
    devices: dict[str, Any],
    store: Any = ".labframe",
    *,
    envelopes: dict[str, dict[str, Any]] | None = None,
    timeout: float = 30.0,
    **bench_kwargs: Any,
) -> Bench:
    """A Bench of ophyd devices: ``{"m1": m1, "det": det}``.

    ``envelopes[name]`` is the envelope of that device's own setting (``position`` for a
    positioner, ``value`` for a signal), e.g. ``{"minimum": -5, "maximum": 5, "max_step": 1,
    "approval_above": 4, "default": 0}``. For several settings per device, pass an
    :class:`OphydInstrument` as the value instead. Other keyword arguments go to
    :class:`~labframe.bench.Bench` (``approval_actors``, ``interlocks``, ``armed``, ...).
    """
    from labframe.bench import Bench

    envelopes = dict(envelopes or {})
    unknown = set(envelopes) - set(devices)
    if unknown:
        raise KeyError(f"envelopes for unknown devices {sorted(unknown)}")
    instruments: dict[str, Instrument] = {}
    for name, dev in devices.items():
        if isinstance(dev, GuardedDevice):
            dev = dev.device
        if isinstance(dev, Instrument):
            instruments[name] = dev
            continue
        env = envelopes.get(name)
        if env is not None:
            if not _is_settable(dev):
                raise ValueError(f"{name}: an envelope was given but {getattr(dev, 'name', dev)!r} is not settable")
            default = "position" if _is_positioner(dev) else "value"
            instruments[name] = OphydInstrument(name, dev, settings={default: dict(env)}, timeout=timeout)
        else:
            instruments[name] = OphydInstrument(name, dev, timeout=timeout)
    bench_kwargs.setdefault("name", "bluesky-bench")
    return Bench(instruments, store, **bench_kwargs)


# =========================================================================================
# GuardedDevice: an ophyd-compatible proxy whose set() goes through the Bench
# =========================================================================================

# Methods the RunEngine looks for by protocol (bluesky.protocols checks the class, not
# __getattr__), delegated only when the wrapped device has them.
_DELEGATED = (
    "trigger",
    "stage",
    "unstage",
    "read_configuration",
    "describe_configuration",
    "locate",
    "pause",
    "resume",
    "collect_asset_docs",
    "get_index",
    "subscribe",
    "subscribe_reading",
    "clear_sub",
    "unsubscribe",
    "wait_for_connection",
    "get",
    "destroy",
)
# Things that move hardware without a set(): not reachable through the guard.
_BLOCKED = frozenset({"kickoff", "complete", "prepare", "collect", "collect_pages", "describe_collect", "execute", "set_current"})

_SAFETY: weakref.WeakKeyDictionary[Any, LabframeSafety] = weakref.WeakKeyDictionary()  # bench -> safety
_INSTALLED: weakref.WeakKeyDictionary[Any, LabframeSafety] = weakref.WeakKeyDictionary()  # RunEngine -> safety
_GUARD_CLASSES: dict[tuple[tuple[str, ...], tuple[str, ...]], type] = {}


def _delegate(name: str) -> Callable[..., Any]:
    def method(self: GuardedDevice, *args: Any, **kwargs: Any) -> Any:
        return getattr(self._device, name)(*args, **kwargs)

    method.__name__ = name
    return method


def _delegate_property(name: str) -> property:
    return property(lambda self: getattr(self._device, name))


def _guard_class(device: Any) -> type:
    methods = tuple(n for n in _DELEGATED if callable(getattr(device, n, None)))
    props = tuple(p for p in ("hints", "position", "egu", "limits") if (hasattr(type(device), p) if p != "hints" else hasattr(device, p)))
    has_stop = callable(getattr(device, "stop", None))
    key = (methods + (("stop",) if has_stop else ()), props)
    cls = _GUARD_CLASSES.get(key)
    if cls is None:
        ns: dict[str, Any] = {n: _delegate(n) for n in methods}
        ns.update({p: _delegate_property(p) for p in props})
        if has_stop:
            ns["stop"] = GuardedDevice._guarded_stop
        cls = type("GuardedDevice", (GuardedDevice,), ns)
        _GUARD_CLASSES[key] = cls
    return cls


class GuardedDevice:
    """An ophyd device seen through a Bench: reads pass straight through, every ``set`` is checked.

    ``set(value)`` calls ``bench.set(instrument, setting, value, actor=...)``, so the
    envelope, approvals, interlocks, armed flag, emergency stop, and faults all apply and
    the attempt is in the ledger. A refusal raises :class:`~labframe.instruments.SafetyError`
    (or :class:`~labframe.bench.ApprovalRequired`) from ``set`` before the device is
    touched; under a RunEngine that exception is thrown into the plan, which ends with
    ``exit_status='fail'`` and re-raises it from ``RE(...)``. Accepted moves return the
    device's own status object, which the RunEngine waits for.

    The proxy exposes what the RunEngine uses (``name``, ``read``, ``describe``,
    ``read_configuration``, ``trigger``, ``stage``/``unstage``, ``stop``, ``position``,
    ``hints``, ``locate``, ...) when the wrapped device has it; ``parent`` is None.
    ``move`` and ``put`` are routed through ``set`` too; flyer methods (``kickoff``,
    ``prepare``, ...) are not available through the guard. Other attributes delegate to
    the device. Actor: a plan running under :func:`install` uses
    :meth:`LabframeSafety.acting_as` if set, else this guard's ``actor``, else the
    install's; outside a plan, this guard's ``actor`` (default ``"script"``).
    """

    def __new__(cls, device: Any, *args: Any, **kwargs: Any) -> GuardedDevice:
        if cls is GuardedDevice:
            cls = _guard_class(device)
        return super().__new__(cls)

    def __init__(self, device: Any, bench: Bench, instrument: str, setting: str | None, actor: str | None = None):
        self._device = device
        self._bench = bench
        self._instrument = instrument
        self._setting = setting
        self.actor = actor

    # --- identity ---------------------------------------------------------------------
    @property
    def device(self) -> Any:
        """The raw ophyd device (bypasses Labframe: don't hand it to an untrusted caller)."""
        return self._device

    @property
    def bench(self) -> Bench:
        return self._bench

    @property
    def instrument(self) -> str:
        return self._instrument

    @property
    def setting(self) -> str | None:
        return self._setting

    @property
    def name(self) -> str:
        return self._device.name

    @property
    def parent(self) -> None:
        return None

    def __repr__(self) -> str:
        return f"GuardedDevice({getattr(self._device, 'name', self._device)!r} -> {self._instrument}.{self._setting})"

    def __getattr__(self, name: str) -> Any:
        if name.startswith("_"):
            raise AttributeError(name)
        if name in _BLOCKED:
            raise AttributeError(f"{name!r} is not available through Labframe's guard: it could move {self.name!r} outside the bench's checks")
        return getattr(self._device, name)

    # --- reading ------------------------------------------------------------------------
    def read(self) -> dict[str, Any]:
        return self._device.read()

    def describe(self) -> dict[str, Any]:
        return self._device.describe()

    # --- moving -------------------------------------------------------------------------
    def _actor(self) -> str:
        safety = _SAFETY.get(self._bench)
        if safety is not None and safety._plan is not None:
            return safety._override or self.actor or safety._plan.actor
        return self.actor or "script"

    def set(self, value: Any, *args: Any, **kwargs: Any) -> Any:
        actor = self._actor()
        value = _number(value)
        safety = _SAFETY.get(self._bench)
        plan = safety._plan.name if safety is not None and safety._plan is not None else None
        reason = f"bluesky plan {plan}" if plan else "bluesky set"
        if args:
            raise TypeError(f"{self.name}.set takes one positional value; got extra {args!r}")
        if self._setting is None:
            exc = SafetyError(f"{self.name} has no writable setting on the bench (instrument {self._instrument!r})", rule="not_settable")
            self._bench.log_event(
                "action.refused",
                {"instrument": self._instrument, "setting": None, "value": _jsonable(value), "rule": exc.rule, "message": str(exc), "reason": reason},
                actor=actor,
            )
            raise exc
        inst = self._bench.instrument(self._instrument)
        try:
            if isinstance(inst, OphydInstrument):
                with inst._capturing(kwargs) as cap:  # refusals (SafetyError, ApprovalRequired) raise here, device untouched
                    self._bench.set(self._instrument, self._setting, value, actor=actor, reason=reason)
                return cap.status if cap.status is not None else _done_status()
            self._bench.set(self._instrument, self._setting, value, actor=actor, reason=reason)
            return _done_status()
        except SafetyError as exc:
            if exc.rule == "emergency_stop" and safety is not None:
                safety._handle_stop(exc.details, remote=True)  # no-op if this process already handled that stop
            raise

    def move(self, position: Any, wait: bool = True, timeout: float | None = None, **kwargs: Any) -> Any:
        st = self.set(position, **kwargs)
        if wait and hasattr(st, "wait"):
            st.wait(timeout)
        return st

    def put(self, value: Any, **kwargs: Any) -> None:
        st = self.set(value)
        if hasattr(st, "wait"):
            st.wait(getattr(self._bench.instrument(self._instrument), "timeout", None))

    def check_value(self, value: Any) -> None:
        """Raise if ``value`` is outside the bench envelope's range (or the device's own check)."""
        if self._setting is None:
            raise SafetyError(f"{self.name} has no writable setting on the bench", rule="not_settable")
        self._bench.instrument(self._instrument).setting(self._setting).check(_number(value), None)
        own = getattr(self._device, "check_value", None)
        if callable(own):
            own(value)

    def _guarded_stop(self, *, success: bool = False) -> Any:
        # After an emergency stop the bench drives this setting to its default; a RunEngine
        # cleanup stop() arriving later must not cut that safe move short.
        if self._setting is not None and self._bench.stopped is not None:
            try:
                spec = self._bench.instrument(self._instrument).setting(self._setting)
            except KeyError:
                spec = None
            if spec is not None and spec.default is not None:
                return None
        return self._device.stop(success=success)


def _find(bench: Bench, obj: Any) -> tuple[str, str | None] | None:
    """(instrument, setting) for an ophyd object the bench wraps, or None."""
    if isinstance(obj, GuardedDevice):
        return (obj.instrument, obj.setting) if obj.bench is bench else None
    for name, inst in bench.instruments.items():
        if isinstance(inst, OphydInstrument):
            s = inst.setting_for(obj)
            if s is not None:
                return name, s
    for name, inst in bench.instruments.items():
        if isinstance(inst, OphydInstrument) and inst.device is obj:
            return name, None
    return None


def guard(device: Any, bench: Bench, name: str | None = None, *, setting: str | None = None, actor: str | None = None) -> GuardedDevice:
    """Wrap an ophyd device (or component) that is on ``bench`` so every ``set`` goes through it.

    ``name`` is the bench instrument (found by identity if omitted); ``setting`` picks one of
    its settings (default: the one whose component is ``device``). Raises :class:`KeyError`
    if the bench doesn't wrap the device.
    """
    if isinstance(device, GuardedDevice):
        device = device.device
    if name is not None:
        inst = bench.instrument(name)
        if not isinstance(inst, OphydInstrument):
            raise TypeError(f"instrument {name!r} is a {type(inst).__name__}, not an OphydInstrument")
        s = inst.setting_for(device)
        if setting is not None:
            inst.setting(setting)
            s = setting
        elif s is None and inst.device is not device:
            raise KeyError(f"instrument {name!r} does not wrap {getattr(device, 'name', device)!r}")
        return GuardedDevice(device, bench, name, s, actor=actor)
    found = _find(bench, device)
    if found is None:
        dname = getattr(device, "name", repr(device))
        raise KeyError(
            f"{dname!r} is not on bench {bench.name!r}; add it, e.g. OphydInstrument({dname!r}, device, "
            "settings={'position': {'minimum': ..., 'maximum': ...}}) or ophyd_bench({...})"
        )
    inst_name, s = found
    if setting is not None:
        bench.instrument(inst_name).setting(setting)
        s = setting
    return GuardedDevice(device, bench, inst_name, s, actor=actor)


# =========================================================================================
# Dry runs: re-create a plan and walk its messages without a RunEngine
# =========================================================================================


class _CannotRecreate(Exception):
    pass


def _plan_class() -> type | None:
    try:
        from bluesky.utils import Plan
    except ImportError:
        return None
    return Plan


def _is_plan_like(obj: Any) -> bool:
    plan_cls = _plan_class()
    return inspect.isgenerator(obj) or (plan_cls is not None and isinstance(obj, plan_cls))


def _function_for(code: Any, frame: Any) -> Callable[..., Any]:
    cand = frame.f_globals.get(code.co_name)
    if cand is not None:
        f = inspect.unwrap(cand)
        if getattr(f, "__code__", None) is code:
            return f
    funcs = [f for f in gc.get_referrers(code) if inspect.isfunction(f) and f.__code__ is code]
    if len(funcs) == 1:
        return funcs[0]
    raise _CannotRecreate(f"cannot find the one function that made {code.co_name}()")


def _copy_arg(a: Any, depth: int) -> Any:
    if _is_plan_like(a):
        return _recreate(a, depth + 1)
    if isinstance(a, (list, tuple)) and not hasattr(a, "_fields") and any(_is_plan_like(x) or isinstance(x, Iterator) for x in a):
        return type(a)(_copy_arg(x, depth) for x in a)
    if isinstance(a, Iterator):
        raise _CannotRecreate(f"argument {a!r} is a one-shot iterator")
    return a


def _recreate(obj: Any, depth: int = 0) -> Any:
    if depth > 25:
        raise _CannotRecreate("plan nesting too deep")
    plan_cls = _plan_class()
    if plan_cls is not None and isinstance(obj, plan_cls):
        return _recreate(obj._iter, depth + 1)
    if not inspect.isgenerator(obj):
        raise _CannotRecreate(f"{type(obj).__name__} is not a generator")
    if inspect.getgeneratorstate(obj) != inspect.GEN_CREATED:
        raise _CannotRecreate(f"{obj.gi_code.co_name}() has already started")
    code, frame = obj.gi_code, obj.gi_frame
    loc = dict(frame.f_locals)
    if plan_cls is not None and code is plan_cls.__iter__.__code__:
        return _recreate(loc["self"], depth + 1)
    func = _function_for(code, frame)
    args: list[Any] = []
    kwargs: dict[str, Any] = {}
    for p in inspect.signature(func, follow_wrapped=False).parameters.values():
        if p.name not in loc:
            raise _CannotRecreate(f"{code.co_name}(): argument {p.name!r} not found")
        v = loc[p.name]
        if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD):
            args.append(_copy_arg(v, depth))
        elif p.kind is p.VAR_POSITIONAL:
            args.extend(_copy_arg(x, depth) for x in v)
        elif p.kind is p.KEYWORD_ONLY:
            kwargs[p.name] = _copy_arg(v, depth)
        else:
            kwargs.update({k: _copy_arg(x, depth) for k, x in v.items()})
    new = func(*args, **kwargs)
    if not inspect.isgenerator(new) or new.gi_code is not code:
        raise _CannotRecreate(f"{code.co_name}() did not return a fresh generator")
    return new


def recreate_plan(plan: Any) -> Any | None:
    """A fresh, unstarted copy of ``plan``, or None if it can't be made without consuming it.

    Bluesky plans are generators, so walking one uses it up. An unstarted generator still
    holds the function that made it and its arguments, so the plan can be built again:
    this works for any plan written as a generator function (all of ``bluesky.plans`` and
    ``bluesky.plan_stubs``, and preprocessor wrappers around them, recursively), not for
    plans that have already started or that take one-shot iterators.
    """
    try:
        return _recreate(plan)
    except _CannotRecreate as exc:
        logger.debug("cannot recreate plan %r: %s", plan, exc)
        return None
    except Exception as exc:  # signature quirks, odd frames: never let a lookahead break a run
        logger.debug("cannot recreate plan %r: %s: %s", plan, type(exc).__name__, exc)
        return None


def _plan_name(plan: Any) -> str:
    plan_cls = _plan_class()
    obj = plan
    for _ in range(5):
        if plan_cls is not None and isinstance(obj, plan_cls):
            obj = obj._iter
        elif inspect.isgenerator(obj) and plan_cls is not None and obj.gi_code is plan_cls.__iter__.__code__:
            obj = obj.gi_frame.f_locals.get("self")
        else:
            break
    if inspect.isgenerator(obj):
        return obj.gi_code.co_name
    return type(obj).__name__


class _DoneStatus:
    """A finished status for dry runs."""

    done = True
    success = True

    def add_callback(self, cb: Callable[[Any], None]) -> None:
        cb(self)

    def exception(self, timeout: float | None = None) -> None:
        return None

    def wait(self, timeout: float | None = None) -> None:
        return None


_UNSIMULATED = frozenset({"input", "wait_for", "kickoff", "complete", "collect", "collect_pages", "prepare", "install_suspender"})
_MOTION = frozenset({"set", "kickoff", "prepare"})
_MAX_POSITIONS = 1000


def _fake_reading(obj: Any, value: float | None, cache: dict[int, Any]) -> Any:
    desc = cache.get(id(obj))
    if desc is None:
        try:
            desc = dict(obj.describe())
        except Exception:
            return None
        cache[id(obj)] = desc
    try:
        hinted = set((getattr(obj, "hints", None) or {}).get("fields", []))
    except Exception:
        hinted = set()
    out = {}
    for i, (k, d) in enumerate(desc.items()):
        dtype = d.get("dtype")
        if value is not None and (k in hinted or i == 0 or k.endswith("_setpoint")):
            v: Any = value
        else:
            v = {"string": "", "array": [], "boolean": False}.get(dtype, 0.0)
        out[k] = {"value": v, "timestamp": time.time()}
    return out


def _walk(bench: Bench, gen: Any, actor: str, *, actor_for: Callable[[Any], str] | None = None, max_messages: int = 200_000) -> dict[str, Any]:
    """Walk a plan's messages with fake responses, checking every set against the bench."""
    t0 = time.monotonic()
    sim: dict[tuple[str, str | None], float] = {}  # (instrument, setting) -> simulated value
    sim_obj: dict[int, Any] = {}
    keep: list[Any] = []
    describe_cache: dict[int, Any] = {}
    positions: dict[str, list[Any]] = {}
    targets: dict[str, dict[str, Any]] = {}
    violations: list[dict[str, Any]] = []
    approvals: dict[tuple[str, str], dict[str, Any]] = {}
    unguarded: dict[str, int] = {}
    involved: set[str] = set()
    points = sets = n = 0
    complete, error, unsupported = False, None, None
    resp: Any = None
    while True:
        if n >= max_messages:
            error = f"stopped after {max_messages} messages"
            break
        try:
            msg = gen.send(resp)
        except StopIteration:
            complete = True
            break
        except Exception as exc:
            error = f"the plan raised {type(exc).__name__}: {exc}"
            break
        n += 1
        resp = None
        cmd, obj = msg.command, msg.obj
        if cmd == "set":
            sets += 1
            value = _number(msg.args[0]) if msg.args else None
            label = getattr(obj, "name", repr(obj))
            vals = positions.setdefault(label, [])
            if len(vals) < _MAX_POSITIONS:
                vals.append(_jsonable(value))
            keep.append(obj)
            sim_obj[id(obj)] = value
            resp = _DoneStatus()
            target = _find(bench, obj)
            if target is None:
                unguarded[label] = unguarded.get(label, 0) + 1
                continue
            inst_name, sname = target
            involved.add(inst_name)
            targets.setdefault(label, {"instrument": inst_name, "setting": sname})
            entry = {"device": label, "instrument": inst_name, "setting": sname, "value": _jsonable(value), "step": sets}
            if sname is None:
                violations.append({**entry, "rule": "not_settable", "message": f"{label} has no writable setting on the bench"})
                continue
            inst = bench.instrument(inst_name)
            spec = inst.setting(sname)
            key = (inst_name, sname)
            current = sim[key] if key in sim else inst.current_settings().get(sname)
            try:
                spec.check(value, current)
            except SafetyError as exc:
                violations.append({**entry, "previous": current, "rule": exc.rule, "message": str(exc)})
            else:
                who = actor_for(obj) if actor_for is not None else actor
                if spec.needs_approval(float(value)) and who.split(":")[0] in bench.approval_actors:
                    a = approvals.setdefault(key, {"instrument": inst_name, "setting": sname, "threshold": spec.approval_above, "max_value": float(value), "steps": 0, "actor": who})
                    a["steps"] += 1
                    a["max_value"] = max(a["max_value"], float(value))
            if isinstance(value, float):
                sim[key] = value
        elif cmd == "trigger":
            resp = _DoneStatus()
        elif cmd == "read":
            resp = _fake_reading(obj, sim_obj.get(id(obj)), describe_cache)
        elif cmd == "locate":
            p = sim_obj.get(id(obj))
            if p is None:
                p = getattr(obj, "position", None) if hasattr(type(obj), "position") else None
            resp = {"setpoint": p, "readback": p}
        elif cmd == "open_run":
            resp = str(uuid.uuid4())
        elif cmd == "save":
            points += 1
        elif cmd == "configure":
            resp = ({}, {})
        elif cmd in ("subscribe", "monitor"):
            resp = n
        elif cmd in _UNSIMULATED:
            unsupported = cmd
            break
    try:
        gen.close()
    except Exception:
        pass
    plan_level: list[dict[str, Any]] = []
    if involved:
        if not bench.armed:
            plan_level.append({"rule": "not_armed", "message": "the bench is not armed: it is read-only until a person arms it"})
        stopped = bench.stopped
        if stopped is not None:
            plan_level.append({"rule": "emergency_stop", "message": f"the bench is emergency-stopped ({stopped.get('reason')}); a person must reset it first"})
        for name in sorted(involved & set(bench.faults)):
            plan_level.append({"rule": "instrument_fault", "instrument": name, "message": f"{name} is faulted ({bench.faults[name]['error']}); a person must reconnect it"})
    bench.state.sync()
    now = bench.clock.now()
    needs = []
    for a in approvals.values():
        a["leased"] = bench.state.lease_allows(a["instrument"], a["setting"], a["max_value"], now)
        needs.append(a)
    all_violations = plan_level + violations
    summary = {}
    for label, vals in positions.items():
        nums = [v for v in vals if isinstance(v, (int, float)) and not isinstance(v, bool)]
        summary[label] = {
            **targets.get(label, {"instrument": None, "setting": None}),
            "count": sum(1 for _ in vals),
            "min": min(nums) if nums else None,
            "max": max(nums) if nums else None,
            "values": vals,
            "truncated": len(vals) >= _MAX_POSITIONS,
        }
    report = {
        "complete": complete and unsupported is None,
        "messages": n,
        "points": points,
        "sets": sets,
        "positions": summary,
        "violations": all_violations[:50],
        "violation_count": len(all_violations),
        "needs_approval": needs,
        "unguarded": [{"device": k, "sets": v} for k, v in unguarded.items()],
        "error": error,
        "unsupported_message": unsupported,
        "checked_in_s": round(time.monotonic() - t0, 4),
        "notes": ["interlocks and rate limits depend on live readings and timing; they are checked at each step as it runs"],
    }
    report["ok"] = report["complete"] and not all_violations and not unguarded and error is None
    return report


def check_plan(bench: Bench, plan: Any, *, actor: str = "script", max_messages: int = 200_000) -> dict[str, Any]:
    """Dry-run a Bluesky plan against the bench without moving anything.

    ``plan`` is an unstarted plan (``bp.scan([det], m1, -1, 1, 11)``), which is re-created
    rather than consumed (see :func:`recreate_plan`), or a zero-argument callable that
    builds one. Every ``set`` is checked against its envelope (range and max step from the
    simulated previous position), the approval policy for ``actor``, and the bench's armed
    / emergency-stop / fault state. Reads and triggers get fake responses (zeros), so plans
    that adapt to their readings are checked along a nominal path only.

    Returns ``{"ok", "points", "sets", "positions": {device: {min, max, values, ...}},
    "violations": [...], "needs_approval": [...], "unguarded": [...], "complete", ...}``.
    """
    if callable(plan) and not _is_plan_like(plan):
        gen = plan()
        if _plan_class() is not None and isinstance(gen, _plan_class()):
            gen = iter(gen)
        name = _plan_name(gen)
    else:
        name = _plan_name(plan)
        gen = recreate_plan(plan)
        if gen is None:
            raise ValueError("this plan can't be dry-run without consuming it (already started, or not a generator function); pass a zero-argument callable that builds it")
    _bluesky()
    report = _walk(bench, gen, actor, max_messages=max_messages)
    return {"plan": name, "actor": actor, **report}


# =========================================================================================
# LabframeSafety: the RunEngine integration
# =========================================================================================


@dataclass
class _PlanState:
    name: str
    actor: str
    run_id: str | None = None
    owned: bool = False
    report: dict[str, Any] | None = None
    lookahead_error: str | None = None
    checked: bool = False
    open_runs: set[str] = field(default_factory=set)
    exit_statuses: list[str] = field(default_factory=list)
    outcome: str | None = None
    streams: dict[str, str] = field(default_factory=dict)
    events: dict[str, int] = field(default_factory=dict)
    uids: list[str] = field(default_factory=list)
    abort_requested: bool = False
    watch_stop: threading.Event | None = None
    refusal: str | None = None


def _outcome_of(exc: BaseException) -> str:
    name = type(exc).__name__
    if name == "RequestStop":
        return "success"
    if name in ("RequestAbort", "PlanHalt", "CancelledError", "FailedPause", "GeneratorExit", "KeyboardInterrupt"):
        return "abort"
    return "fail"


_START_KEYS = ("uid", "plan_name", "plan_type", "plan_args", "scan_id", "num_points", "num_intervals", "motors", "detectors", "plan_pattern_args")


class LabframeSafety:
    """Labframe installed under a RunEngine. Create with :func:`install`.

    Mechanisms (bluesky 1.16):

    * ``RE.preprocessors[0]``: wraps the *raw* plan (innermost), so it can re-create and
      dry-run it before its first message. It opens a Labframe run per ``RE(...)`` call
      (or logs into the run already active), and at the plan's first motion message
      refuses the whole plan if the dry run found an envelope violation, a set to a device
      the bench doesn't know (``unguarded="refuse"``), or an unarmed/stopped bench, and
      requests approval for values in an approval region (raising
      :class:`~labframe.bench.ApprovalRequired` with the request id). Refusals are thrown
      *into* the plan, so its own cleanup (unstage, close_run, reset positions) runs and the
      RunEngine ends with ``exit_status='fail'``. It also reroutes ``set`` messages aimed at
      raw bench devices through a :class:`GuardedDevice`, and stamps
      ``labframe_run_id``/``labframe_actor`` into the start document.
    * ``RE.msg_hook`` (chained): a backstop that refuses a ``set`` on an unguarded device
      that didn't pass through the preprocessor (e.g. injected by an outer preprocessor).
    * ``RE.subscribe``: start/descriptor/event/stop documents go into the run ledger (events
      also into the run's telemetry).
    * ``RE.state_hook`` (chained): when the RunEngine returns to idle, the Labframe run is
      ended with the status mapped from the stop documents and how the plan ended
      (success -> completed/flagged, fail -> failed, abort -> aborted).
    * ``bench.subscribe``: a ``bench.emergency_stop`` from any caller in this process calls
      ``RE.abort()`` (from a helper thread, so it never deadlocks with the bench lock) while
      the bench drives every instrument to its defaults. During a plan a watcher thread also
      polls the store's bench ledger every ``poll_s`` seconds, so an emergency stop from
      another process (``labframe serve``, another bench on the same store) aborts the plan
      and drives this process's devices to their defaults too.

    ``require_lookahead`` (default: for actors the bench gates with approvals, i.e. agents)
    refuses plans that can't be dry-run in full.
    """

    def __init__(
        self,
        RE: Any,
        bench: Bench,
        actor: str = "script",
        *,
        unguarded: str = "refuse",
        lookahead: bool = True,
        require_lookahead: bool | None = None,
        poll_s: float | None = 0.5,
        max_messages: int = 200_000,
    ):
        if unguarded not in ("refuse", "allow"):
            raise ValueError("unguarded must be 'refuse' or 'allow'")
        self.RE = RE
        self.bench = bench
        self.actor = actor
        self.unguarded = unguarded
        self.lookahead = lookahead
        self.require_lookahead = require_lookahead
        self.poll_s = poll_s
        self.max_messages = max_messages
        self.last_run: dict[str, Any] | None = None
        self._override: str | None = None
        self._plan: _PlanState | None = None
        self._guards: dict[int, tuple[Any, GuardedDevice]] = {}
        self._lock = threading.Lock()
        self._installed = False
        self._watch_state: Any = None
        self._handled_stops: set[tuple[Any, Any, Any]] = set()
        self._abort_thread: threading.Thread | None = None
        self._safe_thread: threading.Thread | None = None

    # --- install / uninstall -----------------------------------------------------------
    def install(self) -> LabframeSafety:
        _bluesky()
        if self.RE in _INSTALLED:
            raise RuntimeError("Labframe is already installed on this RunEngine; call uninstall() first")
        if self.bench in _SAFETY:
            raise RuntimeError("this bench is already installed on another RunEngine")
        self.RE.preprocessors.insert(0, self._preprocess)
        self._token = self.RE.subscribe(self._on_document)
        self._prev_state_hook = self.RE.state_hook
        self.RE.state_hook = self._state_hook
        self._prev_msg_hook = self.RE.msg_hook
        self.RE.msg_hook = self._msg_hook
        self._unsubscribe_bench = self.bench.subscribe(self._on_bench_event)
        _SAFETY[self.bench] = self
        _INSTALLED[self.RE] = self
        self._installed = True
        return self

    def uninstall(self) -> None:
        if not self._installed:
            return
        if self._preprocess in self.RE.preprocessors:
            self.RE.preprocessors.remove(self._preprocess)
        self.RE.unsubscribe(self._token)
        if self.RE.state_hook == self._state_hook:
            self.RE.state_hook = self._prev_state_hook
        if self.RE.msg_hook == self._msg_hook:
            self.RE.msg_hook = self._prev_msg_hook
        self._unsubscribe_bench()
        _SAFETY.pop(self.bench, None)
        _INSTALLED.pop(self.RE, None)
        self._installed = False

    @contextmanager
    def acting_as(self, actor: str) -> Iterator[LabframeSafety]:
        """Attribute plans run inside this block to ``actor`` (e.g. an agent submitting a plan)."""
        prev = self._override
        self._override = actor
        try:
            yield self
        finally:
            self._override = prev

    def _requires_lookahead(self, actor: str) -> bool:
        if self.require_lookahead is not None:
            return self.require_lookahead
        return actor.split(":")[0] in self.bench.approval_actors

    def guard_for(self, obj: Any) -> GuardedDevice | None:
        """The guard used for a raw bench device (cached), or None if the bench doesn't wrap it."""
        hit = self._guards.get(id(obj))
        if hit is not None and hit[0] is obj:
            return hit[1]
        found = _find(self.bench, obj)
        if found is None:
            return None
        g = GuardedDevice(obj, self.bench, found[0], found[1], actor=None)
        self._guards[id(obj)] = (obj, g)
        return g

    def _actor_for(self, obj: Any) -> str:
        actor = self._plan.actor if self._plan is not None else self.actor
        if isinstance(obj, GuardedDevice) and obj.actor and not self._override:
            return obj.actor
        return actor

    # --- the plan wrapper --------------------------------------------------------------
    def _preprocess(self, plan: Any) -> Any:
        # Called by RE(...) on the caller's thread, before the plan starts: let an abort aimed at the
        # previous plan finish first (it needs the RunEngine's loop, which is free now).
        t = self._abort_thread
        if t is not None and t.is_alive() and t is not threading.current_thread():
            t.join(timeout=10)
        return self._guarded(plan)

    def _guarded(self, plan: Any) -> Any:
        st = self._begin(plan)
        resp: Any = None
        exc: BaseException | None = None
        try:
            while True:
                try:
                    msg = plan.throw(exc) if exc is not None else plan.send(resp)
                except StopIteration as stop:
                    st.outcome = "success"
                    return stop.value
                exc, resp = None, None
                msg, refusal = self._screen(st, msg)
                if refusal is not None:
                    exc = refusal  # thrown into the plan, so its own cleanup runs
                    continue
                try:
                    resp = yield msg
                except GeneratorExit:
                    raise
                except BaseException as e:  # from the RunEngine (failed set, abort, ...): hand it to the plan
                    exc = e
        except GeneratorExit:
            st.outcome = st.outcome or "abort"
            plan.close()
            raise
        except BaseException as e:
            st.outcome = _outcome_of(e)
            raise

    def _begin(self, plan: Any) -> _PlanState:
        b = self.bench
        if self._plan is not None:  # a previous call's run was never closed (state_hook replaced?)
            self._finish(interrupted=True)
        name = _plan_name(plan)
        st = _PlanState(name=name, actor=self._override or self.actor)
        self._plan = st
        if b.active_run is None:
            run = b.start_run(name, params={"source": "bluesky", "plan": name}, tags=["bluesky"], actor=st.actor)
            st.run_id, st.owned = run.run_id, True
        else:
            st.run_id = b.active_run.run_id
            b._log("bluesky.plan_started", {"plan": name}, actor=st.actor)
        if not self.lookahead:
            st.lookahead_error = "lookahead is turned off for this RunEngine"
        else:
            fresh = recreate_plan(plan)
            if fresh is None:
                st.lookahead_error = "the plan could not be re-created for a dry run (already started, or not built by a generator function)"
                b._log("bluesky.plan_unchecked", {"plan": name, "why": st.lookahead_error}, actor=st.actor)
            else:
                try:
                    st.report = _walk(b, fresh, st.actor, actor_for=self._actor_for, max_messages=self.max_messages)
                except Exception as exc:  # a broken dry run must not let the plan through unchecked silently
                    st.lookahead_error = f"dry run failed: {type(exc).__name__}: {exc}"
                    b._log("bluesky.plan_unchecked", {"plan": name, "why": st.lookahead_error}, actor=st.actor)
                else:
                    r = st.report
                    b._log(
                        "bluesky.plan_checked",
                        {
                            "plan": name,
                            "ok": r["ok"],
                            "complete": r["complete"],
                            "points": r["points"],
                            "sets": r["sets"],
                            "ranges": {k: {"min": v["min"], "max": v["max"], "count": v["count"]} for k, v in r["positions"].items()},
                            "violation_count": r["violation_count"],
                            "violations": r["violations"][:5],
                            "needs_approval": r["needs_approval"],
                            "unguarded": r["unguarded"],
                            "error": r["error"],
                            "unsupported_message": r["unsupported_message"],
                        },
                        actor=st.actor,
                    )
        if self.poll_s:
            st.watch_stop = threading.Event()
            threading.Thread(target=self._watch, args=(st,), name="labframe-bluesky-estop-watch", daemon=True).start()
        return st

    def _refuse(self, st: _PlanState, rule: str, message: str, data: dict[str, Any] | None = None) -> SafetyError:
        details = {k: _jsonable(v) for k, v in (data or {}).items()}
        self.bench.log_event("action.refused", {**details, "rule": rule, "message": message, "plan": st.name}, actor=st.actor)
        st.refusal = message
        return SafetyError(message, rule=rule, details=details)

    def _first_motion_check(self, st: _PlanState) -> BaseException | None:
        from labframe.bench import ApprovalRequired

        r = st.report
        if r is None:
            if self._requires_lookahead(st.actor):
                return self._refuse(
                    st,
                    "lookahead_unavailable",
                    f"plan {st.name} was refused before any motion: {st.actor} must submit plans that can be checked ahead "
                    f"({st.lookahead_error}); submit it by name through run_bluesky_plan, or as an unstarted plan from a generator function",
                )
            return None
        if r["violations"]:
            v = r["violations"][0]
            more = f" (and {r['violation_count'] - 1} more)" if r["violation_count"] > 1 else ""
            data = {k: v.get(k) for k in ("device", "instrument", "setting", "value", "previous", "step") if k in v}
            return self._refuse(st, v["rule"], f"plan {st.name} was refused before any motion: step {v.get('step', '-')}: {v['message']}{more}", {**data, "lookahead": True})
        if r["unguarded"] and self.unguarded == "refuse":
            u = r["unguarded"][0]
            return self._refuse(
                st,
                "unguarded_device",
                f"plan {st.name} was refused before any motion: it sets {u['device']!r}, which is not on bench {self.bench.name!r} "
                "(add it to the bench with an envelope, or install(..., unguarded='allow'))",
                {"device": u["device"], "lookahead": True},
            )
        if not r["complete"] and self._requires_lookahead(st.actor):
            why = r["error"] or f"it uses {r['unsupported_message']!r} messages, which a dry run can't simulate"
            return self._refuse(st, "lookahead_incomplete", f"plan {st.name} was refused before any motion: it could not be checked in full ({why})")
        for need in r["needs_approval"]:
            if need["leased"]:
                continue
            try:
                self.bench.request_approval(
                    need["instrument"],
                    need["setting"],
                    need["max_value"],
                    actor=need["actor"],
                    reason=f"Bluesky plan {st.name}: {need['steps']} step(s) above {need['threshold']}, up to {need['max_value']}",
                )
            except ApprovalRequired as exc:
                st.refusal = str(exc)
                return exc
        return None

    def _screen(self, st: _PlanState, msg: Any) -> tuple[Any, BaseException | None]:
        cmd = msg.command
        if cmd == "open_run":
            msg = msg._replace(kwargs={**msg.kwargs, "labframe_run_id": st.run_id, "labframe_actor": st.actor})
            return msg, None
        if cmd not in _MOTION:
            return msg, None
        if not st.checked:
            st.checked = True
            err = self._first_motion_check(st)
            if err is not None:
                return msg, err
        obj = msg.obj
        if cmd != "set":  # kickoff/prepare: motion the bench can't check step by step
            if self.unguarded == "allow" and _find(self.bench, obj) is None:
                self.bench.log_event("action.unguarded", {"device": getattr(obj, "name", repr(obj)), "command": cmd, "plan": st.name}, actor=st.actor)
                return msg, None
            return msg, self._refuse(
                st,
                "unchecked_motion",
                f"{cmd!r} on {getattr(obj, 'name', obj)!r} would move hardware without per-step checks; Labframe only allows 'set'",
                {"device": getattr(obj, "name", repr(obj)), "command": cmd},
            )
        if isinstance(obj, GuardedDevice):
            return msg, None
        g = self.guard_for(obj)
        if g is not None:
            return msg._replace(obj=g), None
        label = getattr(obj, "name", repr(obj))
        if self.unguarded == "allow":
            self.bench.log_event("action.unguarded", {"device": label, "value": _jsonable(msg.args[0] if msg.args else None), "plan": st.name}, actor=st.actor)
            return msg, None
        return msg, self._refuse(
            st,
            "unguarded_device",
            f"{label!r} is not on bench {self.bench.name!r}, so Labframe refuses to move it (add it with an envelope, or install(..., unguarded='allow'))",
            {"device": label, "value": msg.args[0] if msg.args else None},
        )

    # --- RunEngine hooks ----------------------------------------------------------------
    def _msg_hook(self, msg: Any) -> None:
        if self._prev_msg_hook is not None:
            self._prev_msg_hook(msg)
        if msg.command != "set" or isinstance(msg.obj, GuardedDevice):
            return
        bench_device = _find(self.bench, msg.obj) is not None
        if bench_device or self.unguarded == "refuse":
            st = self._plan or _PlanState(name="?", actor=self._override or self.actor)
            raise self._refuse(
                st,
                "unguarded_set",
                f"a 'set' on {getattr(msg.obj, 'name', msg.obj)!r} reached the RunEngine without passing through Labframe "
                "(added by a preprocessor outside Labframe's?); refused",
                {"device": getattr(msg.obj, "name", repr(msg.obj))},
            )

    def _on_document(self, name: str, doc: dict[str, Any]) -> None:
        st = self._plan
        b = self.bench
        if st is None or b.active_run is None:
            return
        actor = st.actor
        if name == "start":
            st.open_runs.add(doc["uid"])
            st.uids.append(doc["uid"])
            info = {k: _jsonable(doc[k]) for k in _START_KEYS if k in doc}
            if st.owned and len(st.uids) == 1:
                run = b.active_run
                run.params.update({("bluesky_uid" if k == "uid" else k): v for k, v in info.items()})
                if doc.get("plan_name"):
                    run.experiment = str(doc["plan_name"])
                b.store.save(run)
            b._log("bluesky.start", info, actor=actor)
        elif name == "descriptor":
            st.streams[doc["uid"]] = doc.get("name", "primary")
            b._log(
                "bluesky.descriptor",
                {"stream": doc.get("name"), "data_keys": sorted(doc.get("data_keys", {})), "object_keys": _jsonable(doc.get("object_keys", {}))},
                actor=actor,
            )
        elif name == "event":
            stream = st.streams.get(doc.get("descriptor"), "?")
            st.events[stream] = st.events.get(stream, 0) + 1
            data = {k: _jsonable(v) for k, v in doc.get("data", {}).items() if isinstance(v, (numbers.Real, str, bool))}
            b._log("bluesky.event", {"stream": stream, "seq_num": doc.get("seq_num"), "data": data}, actor=actor)
            nums = {k: float(v) for k, v in doc.get("data", {}).items() if isinstance(v, numbers.Real) and not isinstance(v, bool)}
            if nums:
                b.store.append_telemetry(b.active_run.run_id, {"ts": doc.get("time", time.time()), "device": f"bluesky.{stream}", "values": nums, "run_id": b.active_run.run_id})
        elif name == "stop":
            st.open_runs.discard(doc.get("run_start"))
            st.exit_statuses.append(str(doc.get("exit_status")))
            b._log("bluesky.stop", {"exit_status": doc.get("exit_status"), "reason": doc.get("reason"), "num_events": _jsonable(doc.get("num_events", {}))}, actor=actor)

    def _state_hook(self, new: Any, old: Any) -> None:
        if self._prev_state_hook is not None:
            self._prev_state_hook(new, old)
        if str(new) == "idle" and self._plan is not None:
            try:
                self._finish()
            except Exception:
                logger.exception("labframe: ending the run for a Bluesky plan failed")

    def _finish(self, interrupted: bool = False) -> None:
        st, self._plan = self._plan, None
        if st is None:
            return
        if st.watch_stop is not None:
            st.watch_stop.set()
        t = self._safe_thread
        if t is not None and t.is_alive() and t is not threading.current_thread():
            t.join(timeout=120)
        outcomes = list(st.exit_statuses) + [st.outcome or "abort"]
        if interrupted:
            status: str | None = "interrupted"
        elif "abort" in outcomes:
            status = "aborted"
        elif "fail" in outcomes:
            status = "failed"
        else:
            status = None  # completed, or flagged if alerts fired
        b = self.bench
        note = f"Refused: {st.refusal}" if st.refusal else None
        record = {"plan": st.name, "actor": st.actor, "run_id": st.run_id, "uids": list(st.uids), "events": dict(st.events), "refusal": st.refusal}
        if st.owned and b.active_run is not None and b.active_run.run_id == st.run_id:
            run = b.end_run(status=status, results={"bluesky_events": dict(st.events)} if st.events else None, actor=st.actor, note=note)
            record["status"] = run.status
        else:
            record["status"] = status or "completed"
            if b.active_run is not None:
                b._log("bluesky.plan_ended", {"plan": st.name, "status": record["status"], "refusal": st.refusal}, actor=st.actor)
        self.last_run = record

    # --- emergency stop -------------------------------------------------------------------
    def _on_bench_event(self, record: dict[str, Any]) -> None:
        if record.get("kind") == "event" and record.get("type") == "bench.emergency_stop":
            self._handle_stop(record.get("data") or {}, remote=False)  # this bench already drives devices to defaults

    def _handle_stop(self, stopped: dict[str, Any], remote: bool) -> None:
        """React once to an emergency stop: abort the running plan; for a stop made elsewhere, also drive
        this process's devices to their defaults (the bench that recorded it only reached its own)."""
        key = (stopped.get("by"), stopped.get("at"), stopped.get("reason"))
        with self._lock:
            if key in self._handled_stops:
                return
            self._handled_stops.add(key)
        where = " (another process)" if remote else ""
        reason = f"Labframe emergency stop by {stopped.get('by')}{where}: {stopped.get('reason')}"
        self._abort_async(reason)
        if remote:
            # Never block the RunEngine's thread (or a caller holding the bench lock) on device moves.
            # _finish() waits for it, so the safe state lands in the run's ledger before the run ends.
            t = threading.Thread(target=self._remote_safe_state, args=(reason,), name="labframe-bluesky-safe-state", daemon=True)
            self._safe_thread = t
            t.start()

    def _remote_safe_state(self, reason: str) -> None:
        try:
            self.bench.safe_state(actor="system", reason=reason)
        except Exception:
            logger.exception("labframe: safe state after an emergency stop from elsewhere failed")

    def _abort_async(self, reason: str) -> bool:
        with self._lock:
            st = self._plan
            if st is None or st.abort_requested:
                return False
            st.abort_requested = True
        # Never call RE.abort() inline: we may be on the RunEngine's thread or hold the bench lock.
        # The next RE(...) call waits for this thread (see _preprocess), so a late abort can't hit the next plan.
        t = threading.Thread(target=self._abort, args=(st, reason), name="labframe-bluesky-abort", daemon=True)
        self._abort_thread = t
        t.start()
        return True

    def _abort(self, st: _PlanState, reason: str) -> None:
        if self._plan is not st:  # that plan has already ended
            return
        try:
            self.RE.abort(reason=reason)
        except Exception as exc:  # already idle, or finishing on its own
            logger.info("labframe: RE.abort after emergency stop: %s", exc)

    def _watch(self, st: _PlanState) -> None:
        """Poll the store's bench ledger during a plan, so a stop recorded by another process aborts it."""
        from labframe.state import BenchState

        stop_evt = st.watch_stop
        assert stop_evt is not None
        try:
            if self._watch_state is None:
                self._watch_state = BenchState(self.bench.store.root)
            state = self._watch_state
            state.sync()
            was = state.stopped
        except Exception:
            logger.exception("labframe: emergency-stop watcher could not read the bench ledger")
            return
        while not stop_evt.wait(self.poll_s):
            try:
                state.sync()
            except Exception:
                continue
            if state.stopped is not None and was is None:
                with self.bench._lock:  # let an in-process stop finish (and register itself) first
                    pass
                self._handle_stop(dict(state.stopped), remote=True)
                return
            was = state.stopped


def install(RE: Any, bench: Bench, actor: str = "script", **options: Any) -> LabframeSafety:
    """Put Labframe under a RunEngine: every set checked, every plan in the ledger, e-stop wired to ``RE.abort``.

    ``actor`` is who drives this RunEngine (``"human:zack"``, ``"agent:claude"``); use
    :meth:`LabframeSafety.acting_as` to attribute one plan to someone else. Options:
    ``unguarded`` (``"refuse"``: sets to devices the bench doesn't know are refused;
    ``"allow"``: let through and logged), ``lookahead`` (dry-run each plan first, default
    True), ``require_lookahead`` (default: for agents), ``poll_s`` (cross-process e-stop
    polling during plans, default 0.5 s; None to disable).
    """
    return LabframeSafety(RE, bench, actor, **options).install()


# =========================================================================================
# Agent tools: submit Bluesky plans by name
# =========================================================================================


def default_plans() -> dict[str, Callable[..., Any]]:
    bp = _bluesky().plans
    return {
        "count": bp.count,
        "scan": bp.scan,
        "rel_scan": bp.rel_scan,
        "list_scan": bp.list_scan,
        "grid_scan": bp.grid_scan,
        "rel_grid_scan": bp.rel_grid_scan,
    }


_FORBIDDEN_KWARGS = frozenset({"per_step", "per_shot"})


def bluesky_tools(
    dispatcher: ToolDispatcher,
    RE: Any,
    devices: dict[str, Any] | list[Any],
    plans: dict[str, Callable[..., Any]] | None = None,
) -> dict[str, Tool]:
    """Add ``list_bluesky_plans``, ``check_bluesky_plan`` and ``run_bluesky_plan`` to a ToolDispatcher.

    ``RE`` must have Labframe installed (:func:`install`) on ``dispatcher.bench``. ``devices``
    maps the names agents use to ophyd devices (or guards); ``plans`` maps names to plan
    functions (default: :func:`default_plans`). A plan is called as
    ``plan(detectors, *args, **kwargs)``, with device names in ``detectors`` and ``args``
    replaced by the devices. ``run_bluesky_plan`` dry-runs first and refuses (or asks for
    approval) before anything moves; the run is attributed to the calling agent.
    The tools are served wherever the dispatcher is (MCP, HTTP, Python).
    """
    from labframe.agent.tools import Tool, _obj
    from labframe.bench import ApprovalRequired, InstrumentFault

    bs = _bluesky()
    safety = _INSTALLED.get(RE)
    if safety is None:
        raise ValueError("install Labframe on this RunEngine first: install(RE, bench, actor=...)")
    if safety.bench is not dispatcher.bench:
        raise ValueError("the RunEngine's Labframe install uses a different bench than the dispatcher")
    bench = dispatcher.bench
    if not isinstance(devices, dict):
        devices = {d.name: d for d in devices}
    devs = dict(devices)
    plan_fns = dict(plans or default_plans())

    def build(plan: str, detectors: list[str] | None, args: list[Any] | None, kwargs: dict[str, Any] | None) -> Any:
        if plan not in plan_fns:
            raise KeyError(f"no plan {plan!r} (plans: {', '.join(plan_fns)})")
        bad = sorted(set(kwargs or {}) & _FORBIDDEN_KWARGS)
        if bad:
            raise ValueError(f"{', '.join(bad)} can't be given through this tool")

        def dev(x: Any) -> Any:
            if isinstance(x, str):
                if x not in devs:
                    raise KeyError(f"no device {x!r} (devices: {', '.join(devs)})")
                return devs[x]
            return x

        dets = [dev(d) for d in (detectors or [])]
        resolved = [dev(a) if isinstance(a, str) else a for a in (args or [])]
        return plan_fns[plan](dets, *resolved, **dict(kwargs or {}))

    def compact(report: dict[str, Any], max_values: int = 50) -> dict[str, Any]:
        out = dict(report)
        out["positions"] = {
            k: {**v, "values": v["values"][:max_values], "truncated": v["truncated"] or len(v["values"]) > max_values} for k, v in report["positions"].items()
        }
        return out

    def list_plans(actor: str) -> Any:
        out_plans = []
        for name, fn in plan_fns.items():
            doc = (inspect.getdoc(fn) or "").strip().splitlines()
            try:
                sig = str(inspect.signature(fn))
            except (TypeError, ValueError):
                sig = "(...)"
            out_plans.append({"name": name, "summary": doc[0] if doc else "", "signature": f"{name}{sig}"})
        out_devs = []
        for name, d in devs.items():
            found = _find(bench, d)
            entry: dict[str, Any] = {"name": name, "on_bench": found is not None}
            if found is not None:
                inst_name, sname = found
                inst = bench.instrument(inst_name)
                entry.update(instrument=inst_name, setting=sname, readable=[c.name for c in inst.channels()])
                if sname is not None:
                    entry["envelope"] = inst.setting(sname).to_dict()
                    entry["current"] = inst.current_settings().get(sname)
            out_devs.append(entry)
        return {
            "plans": out_plans,
            "devices": out_devs,
            "calling_convention": "plan(detectors, *args, **kwargs) with device names in detectors/args, e.g. "
            "scan: detectors=['det'], args=['m1', -1, 1], kwargs={'num': 11}; count: detectors=['det'], kwargs={'num': 5}",
        }

    def check(actor: str, plan: str, detectors: list[str] | None = None, args: list[Any] | None = None, kwargs: dict[str, Any] | None = None) -> Any:
        return compact(check_plan(bench, lambda: build(plan, detectors, args, kwargs), actor=actor, max_messages=safety.max_messages))

    def run(
        actor: str,
        plan: str,
        detectors: list[str] | None = None,
        args: list[Any] | None = None,
        kwargs: dict[str, Any] | None = None,
        reason: str | None = None,
    ) -> Any:
        report = check_plan(bench, lambda: build(plan, detectors, args, kwargs), actor=actor, max_messages=safety.max_messages)
        summary = {k: report[k] for k in ("points", "sets", "violation_count", "needs_approval", "unguarded", "complete")}
        if report["violations"]:
            v = report["violations"][0]
            raise SafetyError(f"plan {plan} refused before it ran: {v['message']}", rule=v["rule"], details={"violation": v, "check": summary})
        if report["unguarded"] and safety.unguarded == "refuse":
            raise SafetyError(f"plan {plan} refused before it ran: it sets {report['unguarded'][0]['device']!r}, which is not on the bench", rule="unguarded_device", details={"check": summary})
        if not report["complete"]:
            raise SafetyError(
                f"plan {plan} refused before it ran: it could not be checked in full ({report['error'] or report['unsupported_message']})",
                rule="lookahead_incomplete",
                details={"check": summary},
            )
        for need in report["needs_approval"]:
            if not need["leased"]:
                bench.request_approval(
                    need["instrument"], need["setting"], need["max_value"], actor=actor, reason=reason or f"Bluesky plan {plan} up to {need['max_value']}"
                )
        md = {"labframe_reason": reason} if reason else {}
        # The RunEngine prints progress to stdout; keep it off stdout, which may be an MCP stdio channel.
        with safety.acting_as(actor), contextlib.redirect_stdout(sys.stderr):
            try:
                RE(build(plan, detectors, args, kwargs), **md)
            except bs.utils.RunEngineInterrupted:
                last = safety.last_run or {}
                return {"plan": plan, "status": "aborted", "run_id": last.get("run_id"), "events": last.get("events"), "hint": "The RunEngine was interrupted (emergency stop or abort)."}
            except (SafetyError, ApprovalRequired, InstrumentFault):
                raise
            except Exception as exc:
                raise RuntimeError(f"plan {plan} failed: {type(exc).__name__}: {exc}") from exc
        last = safety.last_run or {}
        final = {}
        for label, pos in report["positions"].items():
            if pos.get("instrument") and pos.get("setting"):
                final[label] = bench.instrument(pos["instrument"]).current_settings().get(pos["setting"])
        return {"plan": plan, "status": last.get("status"), "run_id": last.get("run_id"), "uids": last.get("uids"), "events": last.get("events"), "points_planned": report["points"], "final_positions": final}

    plan_props = {
        "plan": {"type": "string", "description": "Plan name from list_bluesky_plans"},
        "detectors": {"type": "array", "items": {"type": "string"}, "description": "Device names to read at each point"},
        "args": {"type": "array", "description": "Positional plan arguments; device names are replaced by devices (e.g. ['m1', -1, 1])"},
        "kwargs": {"type": "object", "description": "Keyword arguments (e.g. {'num': 11}, {'md': {...}})"},
    }
    tools = [
        Tool(
            "list_bluesky_plans",
            "List the Bluesky plans you can run and the devices they can use, with each settable device's safety envelope "
            "and current value. Check this before planning a scan.",
            _obj(),
            list_plans,
        ),
        Tool(
            "check_bluesky_plan",
            "Dry-run a Bluesky plan without moving anything: every position it would set, the number of points, envelope "
            "violations, and values that would need a person's approval. Use before run_bluesky_plan.",
            _obj(plan_props, ["plan"]),
            check,
        ),
        Tool(
            "run_bluesky_plan",
            "Run a Bluesky plan on the real RunEngine. It is checked first: if any step would be refused nothing moves, and "
            "values above an approval threshold wait for a person (retry after approval). Every move is recorded under your name.",
            _obj({**plan_props, "reason": {"type": "string", "description": "Why, for the record"}}, ["plan"]),
            run,
            mutates=True,
        ),
    ]
    for t in tools:
        dispatcher.tools[t.name] = t
    return {t.name: t for t in tools}

