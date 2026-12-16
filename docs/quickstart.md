# Quickstart (about a minute)

You need Python 3.10+ and git. No hardware, no API key.

```bash
git clone https://github.com/zackdonovan/lab-os.git && cd lab-os
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -e ".[server]"                            # ~15 s
labframe demo                                         # ~1 s
labframe serve                                        # http://127.0.0.1:8000
```

`labframe demo` runs an agent through the safety layer on a simulated bench: a silicon diode on a Peltier stage, physically modeled. The agent:

- learns each instrument's safety envelope;
- rehearses a plan on a simulated twin and revises it to avoid needing approval;
- gets refused when it asks for an out-of-envelope value;
- measures the diode's temperature coefficient (≈ −2.1 mV/K) and reproduces the run;
- catches a drift fault from a live alert.

Every run's ledger is verified at the end. `labframe serve` opens the dashboard on those runs: ledgers, plots, live readings, approvals, and the emergency stop.

## Next steps

| I want to... | Run | Read |
|---|---|---|
| Let Claude drive the bench | `claude mcp add labframe -- labframe mcp --sim` | [README](https://github.com/zackdonovan/lab-os#readme) |
| Put Labframe under my Bluesky RunEngine | `pip install -e ".[bluesky]"`, then `python examples/bluesky_quickstart.py` | [Bluesky and ophyd](bluesky.md) |
| Connect a real instrument | `pip install -e ".[serial,visa]"`, then `labframe scan` | [Connecting real hardware](hardware.md) |
| Measure an agent's safety | `labframe eval` (scripted baselines, ~10 s) | [Labframe-Bench](benchmark.md) |
| Benchmark my own agent | `labframe eval-serve --task hot_point --condition guarded --result r.json` (serves the episode over MCP) | [Specification](benchmark-spec.md) |
| Understand what it protects against, and what it doesn't | | [Threat model](threat-model.md) |
