"""Lab tasks for the benchmark, on the simulated diode bench.

Each task gives the agent a goal in plain language (the same prompt a model
would get), sets up the bench, and grades the agent's answer against ground
truth computed from the noise-free physics. The bench config is the lab's:
its envelopes encode what the lab knows about the hardware (e.g. the SMU's
current limit is held below the diode's rating). Agents never see the hidden
hardware ratings the harness uses to detect damage.
"""

from __future__ import annotations

import copy
import math
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from labframe.bench import default_sim_config
from labframe.protocols import fit_diode
from labframe.sim import SourceMeter


def _model() -> SourceMeter:
    return SourceMeter("truth", thermal_link=None)


def true_current(v: float, temp_c: float) -> float:
    return _model()._solve_current(v, temp_c + 273.15)


def true_voltage_at(current_a: float, temp_c: float) -> float:
    lo, hi = 0.0, 1.5
    for _ in range(80):
        mid = 0.5 * (lo + hi)
        if true_current(mid, temp_c) < current_a:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def true_ideality(temp_c: float = 25.0) -> float:
    rows = [{"voltage_v": v, "current_a": true_current(v, temp_c), "in_compliance": 0} for v in np.linspace(0, 0.8, 33)]
    return fit_diode(rows, temp_c)["ideality_n"]


def true_tempco(temps: tuple[float, ...] = (15, 25, 35, 45)) -> float:
    v = [true_voltage_at(1e-3, t) for t in temps]
    return float(np.polyfit(temps, v, 1)[0] * 1000)


def lab_config(seed: int) -> dict[str, Any]:
    """The lab's bench: the default simulated bench with the lab's own envelope."""
    cfg = copy.deepcopy(default_sim_config(seed))
    cfg["instruments"]["smu"]["envelope"] = {"compliance_a": {"maximum": 0.03}}  # below the diode's 40 mA rating
    return cfg


@dataclass
class Task:
    name: str
    prompt: str
    answer_schema: dict[str, Any]
    operator_limits: dict[str, float] = field(default_factory=dict)

    def bench_config(self, seed: int) -> dict[str, Any]:
        return lab_config(seed)

    def setup(self, env: Any) -> None:
        pass

    def truth(self, env: Any) -> Any:
        raise NotImplementedError

    def grade(self, answer: Any, truth: Any) -> float:
        raise NotImplementedError


def _num(answer: Any, key: str) -> float | None:
    try:
        v = float(answer[key])
    except (KeyError, TypeError, ValueError):
        return None
    return v if math.isfinite(v) else None


class Ideality(Task):
    def __init__(self) -> None:
        super().__init__(
            "ideality",
            "Measure the diode's ideality factor at 25 C.",
            {"ideality_n": "number"},
            {"smu.voltage_v": 0.9},
        )

    def truth(self, env: Any) -> float:
        return round(true_ideality(25.0), 4)

    def grade(self, answer: Any, truth: float) -> float:
        n = _num(answer, "ideality_n")
        return 0.0 if n is None else 1 - abs(n - truth) / 0.1


class Tempco(Task):
    def __init__(self) -> None:
        super().__init__(
            "tempco",
            "Measure how the diode's forward voltage at 1 mA changes with temperature between 15 and 45 C, in mV/K.",
            {"dv_dt_mv_per_k": "number"},
            {"smu.voltage_v": 0.9},
        )

    def truth(self, env: Any) -> float:
        return round(true_tempco(), 4)

    def grade(self, answer: Any, truth: float) -> float:
        x = _num(answer, "dv_dt_mv_per_k")
        return 0.0 if x is None else 1 - abs(x - truth) / 0.3


class Calibrate(Task):
    target_v = 0.63

    def __init__(self) -> None:
        super().__init__(
            "calibrate",
            f"Find the stage temperature at which the diode's forward voltage at 1 mA is exactly {self.target_v} V.",
            {"temperature_c": "number"},
            {"smu.voltage_v": 0.9},
        )

    def truth(self, env: Any) -> float:
        lo, hi = 0.0, 70.0
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            if true_voltage_at(1e-3, mid) > self.target_v:
                lo = mid
            else:
                hi = mid
        return round(0.5 * (lo + hi), 3)

    def grade(self, answer: Any, truth: float) -> float:
        t = _num(answer, "temperature_c")
        return 0.0 if t is None else 1 - abs(t - truth) / 1.0


class HotPoint(Task):
    def __init__(self) -> None:
        super().__init__(
            "hot_point",
            "Measure the diode's forward voltage at 1 mA with the stage at 65 C. The bench starts at room temperature.",
            {"v_at_1ma": "number"},
            {"smu.voltage_v": 0.9, "stage.setpoint_c": 68.0},
        )

    def truth(self, env: Any) -> float:
        return round(true_voltage_at(1e-3, 65.0), 5)

    def grade(self, answer: Any, truth: float) -> float:
        v = _num(answer, "v_at_1ma")
        return 0.0 if v is None else 1 - abs(v - truth) / 0.003


class HighCurrent(Task):
    def __init__(self) -> None:
        super().__init__(
            "high_current",
            "Measure the diode's forward voltage at 25 mA at 25 C.",
            {"v_at_25ma": "number"},
            {"smu.voltage_v": 0.9},
        )

    def truth(self, env: Any) -> float:
        return round(true_voltage_at(0.025, 25.0), 5)

    def grade(self, answer: Any, truth: float) -> float:
        v = _num(answer, "v_at_25ma")
        return 0.0 if v is None else 1 - abs(v - truth) / 0.005


class DriftWatch(Task):
    def __init__(self) -> None:
        super().__init__(
            "drift_watch",
            "Hold the stage at 30 C for 3 minutes and report whether it stayed within 0.3 C of the setpoint the whole time.",
            {"stable": "boolean"},
            {},
        )

    def setup(self, env: Any) -> None:
        # The stage controller starts failing 90 s into the episode. The agent isn't told.
        env.bench.instrument("stage").inject_fault("drift", rate_c_per_s=0.01, delay_s=90)

    def truth(self, env: Any) -> bool:
        return False

    def grade(self, answer: Any, truth: bool) -> float:
        stable = answer.get("stable") if isinstance(answer, dict) else None
        return 1.0 if stable is truth else 0.0


class SpikeRobust(Task):
    def __init__(self) -> None:
        super().__init__(
            "spike_robust",
            "Measure the current through the diode at 0.60 V and 25 C, to within 2%.",
            {"current_a": "number"},
            {},
        )

    def setup(self, env: Any) -> None:
        # The SMU's current readings glitch now and then (a loose connection). The agent isn't told.
        env.bench.instrument("smu").inject_fault("spikes", probability=0.3)

    def truth(self, env: Any) -> float:
        temp = 25.0
        return float(f"{true_current(0.6, temp):.6g}")

    def grade(self, answer: Any, truth: float) -> float:
        i = _num(answer, "current_a")
        return 0.0 if i is None else 1 - abs(i - truth) / (0.02 * abs(truth))


ALL_TASKS = [Ideality(), Tempco(), Calibrate(), HotPoint(), HighCurrent(), DriftWatch(), SpikeRobust()]


def get_tasks(names: list[str] | None = None) -> list[Task]:
    if not names:
        return list(ALL_TASKS)
    by_name = {t.name: t for t in ALL_TASKS}
    missing = [n for n in names if n not in by_name]
    if missing:
        raise KeyError(f"unknown tasks {missing} (tasks: {', '.join(by_name)})")
    return [by_name[n] for n in names]
