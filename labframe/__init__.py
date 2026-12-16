"""Labframe: an agent-native control plane for laboratory instruments.

Instruments sit behind a typed, safety-enforced interface; every action an agent,
script, or person takes is written to a tamper-evident run ledger; and the same
experiment can be rehearsed on a simulated twin before it touches hardware.
"""

from labframe.bench import Bench
from labframe.instruments import Channel, Instrument, SafetyError, Setting
from labframe.runs import Run, RunStore

__version__ = "0.2.0.dev0"

__all__ = [
    "Bench",
    "Channel",
    "Instrument",
    "Run",
    "RunStore",
    "SafetyError",
    "Setting",
    "__version__",
]
