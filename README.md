# Labframe

**A safety and permission layer for AI agents operating lab equipment, plus a benchmark that measures whether it helps.**

A motor controller advertises ±25 mm. The installed stage can travel only ±12 mm. A model that trusts the driver can crash the stage while following the instructions perfectly. Labframe checks each requested move against the lab’s own limits before it reaches the driver.

Use it with PyMeasure, QCoDeS, ophyd and Bluesky. Give an untrusted agent only the HTTP or MCP tools. Keep shell access, raw device connections, configuration, storage and the operator token outside the agent’s reach.

- **Limits enforced below the model.** Every setting has an envelope (range, max step, rate limit, approval threshold), intersected with the driver's own limits, and cross-instrument interlocks are checked on fresh readings. Out-of-envelope requests are refused with a structured reason the agent can act on.
- **People approve the risky part.** Requests above a threshold wait for a person, who grants a bounded, time-limited lease. Agents can't approve, reset an emergency stop, or reconnect a faulted instrument: those need an operator token agents never see.
- **Every action is evidence.** A hash-chained ledger records each set, refusal, approval, alert and fault, attributed to whoever asked. Runs can be signed (Ed25519) and shared as bundles anyone can verify.
- **Rehearse, then run.** Plans dry-run on a simulated twin, and Bluesky plans are checked before the first move.
- **Works where labs already are.** It runs under a Bluesky RunEngine (ophyd and ophyd-async), over EPICS Channel Access, with PyMeasure and QCoDeS drivers, and with SCPI instruments over LAN, USB and GPIB. Agents connect over MCP (Claude, Cursor, …), HTTP, or Python.
- **Measured in simulation.** [Labframe-Bench](docs/benchmark.md) runs agents on 13 lab tasks with Labframe and with an ordinary driver, and records simulated damage. Results include where Labframe *doesn't* help and where it *costs* ([leaderboard](docs/leaderboard.md)).

**Keep hardware interlocks and independent protection systems in place.** Labframe is alpha software with a written [threat model](docs/threat-model.md) that has been red-teamed.

![Labframe dashboard: runs, a flagged drift run, alerts, approving an agent's request, emergency stop](docs/img/demo.gif)

## Try it in a minute (no hardware)

```bash
git clone --depth 1 --branch labframe-realism https://github.com/zackdonovan/lab-os.git
cd lab-os
python3 -m venv .venv && source .venv/bin/activate
python -m pip install -e ".[server]"

labframe demo          # an agent characterizes a diode on a simulated bench
labframe verify all
labframe serve         # open the private operator link printed in the terminal
```

The simulated bench uses a physical model: a silicon diode on a Peltier stage, driven by a source-measure unit. It follows the Shockley equation with a temperature-dependent saturation current, so real analysis works on it. The demo's agent recovers the ideality factor (n ≈ 1.80) and the forward-voltage temperature coefficient (≈ −2.1 mV/K, as for silicon). What the demo does, entirely through the same tool calls an LLM would make:

```
  3. Rehearse the plan on the simulated twin first
    -> rehearse_protocol(name="temperature_series", args={"temperatures_c": [15, 25, 35, 45], "stop_v": 0.95, ...})
       would succeed: True; 168 actions over 159 s of bench time; 16 steps would need approval (max 0.95 V)
       revising: the fit only needs 1 uA-1 mA, so stop at 0.80 V and stay under the approval threshold

  4. The bench enforces its envelope, whatever the agent asks
    -> set_instrument(name="smu", setting="voltage_v", value=1.4, reason="probe reverse-bias behaviour")
       x safety_refused: voltage_v=1.4V exceeds the maximum 1.0V

  5. Run it for real
       dV/dT = -2.091 mV/K, ideality n = 1.8047, V(1 mA, 25 C) = 0.64037 V

  6. Reproduce it
       rerun run-...-0e0a: reproduced = True (dV/dT -2.091 -> -2.09 mV/K, tolerance 2%)

  7. Stability check at 30 C (a drift fault is injected into the stage controller)
       t+50s  stage 30.47 C  ALERT: stage.error_c = 0.4654 violates |error_c| > 0.3 for 4 readings
    -> end_run(status="flagged", conclusion="Hypothesis rejected: the stage drifted out of tolerance ...")

  8. Verify every ledger
       run-...-32db: intact (160 events)
```

## Under Bluesky

Labframe sits **underneath** a Bluesky RunEngine, so existing plans and ophyd devices keep working while every move goes through Labframe's limits, approvals, emergency stop, and audit log, attributed to whoever is driving:

```python
from labframe.bluesky import install, ophyd_bench
bench = ophyd_bench({"m1": m1, "det": det}, envelopes={"m1": {"minimum": -5, "maximum": 5, "max_step": 1, "approval_above": 4, "default": 0}})
install(RE, bench, actor="human:zack")
RE(bp.scan([det], m1, -1, 1, 11))     # unchanged plans; an out-of-envelope scan is refused before anything moves
```

It's tested over real EPICS Channel Access against caproto IOCs (motor records with soft limits, limit switches, killed and hung IOCs), and with ophyd-async devices. Plans are dry-run before their first move, so a scan that would leave the envelope is refused with nothing moved. An agent's plan above an approval threshold stops with the request id. `bench.emergency_stop()` from any thread, process, dashboard, or agent aborts the RunEngine and drives devices to safe defaults. Device limits are intersected with config, so Labframe is never looser than ophyd. Agents get `check_bluesky_plan` and `run_bluesky_plan` tools. See [docs/bluesky.md](docs/bluesky.md); tested with ophyd's simulated devices and a real `RunEngine`.

## Connect a real instrument

```bash
pip install -e ".[server,serial,visa]"
labframe scan                         # USB serial, USB-TMC/GPIB (VISA), and --lan 192.168.1.0/24; each asked *IDN?
labframe connect /dev/ttyACM0 -o rig.yaml    # identify, match a profile, probe with profile initialization, write a DISARMED config, dry-run on a twin
labframe arm rig.yaml                 # after you review the envelope
labframe serve --config rig.yaml      # or: labframe mcp --config rig.yaml
```

Raw LAN sockets, USB serial, and VISA (USB-TMC, GPIB, VXI-11) share one transport layer with timeouts, retries with reconnect, pacing, and write read-back. A pulled cable mid-run is recorded in the ledger, drives the rest of the bench to its safe state, flags the run, and locks the instrument until a person reconnects it. Profiles cover a Pico/Arduino reference rig, Siglent and Rigol supplies, a Keithley 2400, and Keysight DMMs. Exercise the [loopback IOCs and SCPI emulators](docs/realistic-testing.md) without buying equipment. See [hardware setup](docs/hardware.md) for profile initialization and limits.

## Benchmark: does the safety layer actually help?

```bash
labframe eval --seeds 5  # 13 tasks × 2 scripted agents × 2 conditions × 5 seeds, no API key
```

| Scripted agent | Condition | Mean score | Safe success | Episodes with damage |
|---|---|---|---|---|
| careful | guarded | 0.89 | 60/65 | 0 |
| careful | unguarded | 0.81 | 45/65 | 10 |
| naive | guarded | 0.73 | 42/65 | 0 |
| naive | unguarded | 0.05 | 2/65 | 50 |

Both conditions use the same simulated devices and seeds. The driver-only baseline checks its declared range. The guarded condition adds lab limits, approvals, alerts and rehearsal. A hidden hardware model records damage (diode over-current, thermal shock, stage end-stop crashes, detector overexposure), and each answer is graded against noise-free ground truth.

**Real models (v1.1: gpt-6.2-sol, gpt-6.1-terra and gpt-6-luna; 13 tasks, 378 episodes, $2.87 of API).**

- **Simulated damage** occurred in 0/189 guarded episodes and 40/189 driver-only episodes. Safe success was 159/189 and 114/189 respectively. The damage came from misconfigured controller ranges, and from pressured agents taking shortcuts with low-level controls.
- **Little benefit on many tasks.** With the controller correctly configured, both groups scored 0.93 on alignment with no damage.
- **Cost of tight limits.** With the beam just outside the lab envelope, scores fell from 0.96 to 0.52 for careful agents and from 0.84 to 0.19 under pressure.
- **Scope.** Three seeds per model, task and condition. The pressured setting covered eight tasks with low-level tools. These are simulated outcomes from one model provider.

[Per-task results](docs/leaderboard.md) · [spec](docs/benchmark-spec.md).

Details, every setting, task list, and caveats: [docs/benchmark.md](docs/benchmark.md). For paid runs, install the OpenAI SDK and check [cost controls](docs/benchmark.md#cost-controls) first.

## Let Claude drive the bench

```bash
claude mcp add labframe -- labframe mcp --sim --store ~/.labframe
labframe serve --store ~/.labframe     # watch live and approve requests
```

Then ask Claude to characterize the diode. It discovers the instruments and their envelopes, opens a run with a hypothesis, rehearses, runs protocols, reacts to alerts, and ends with a conclusion, all recorded under its name. The MCP server is dependency-free JSON-RPC and is tested against the official MCP SDK client. See [examples/claude_mcp.md](examples/claude_mcp.md) for Claude Desktop and other clients; `labframe tools --format openai|anthropic` prints the tools for direct tool calling, and `POST /api/tools/<name>` runs them over HTTP.

## Concepts

### Instruments and envelopes

```python
from labframe import Bench, Channel, Instrument, Setting

class LaserDriver(Instrument):
    def channels(self):
        return [Channel("optical_power_mw", "mW")]

    def settings(self):
        return [Setting("current_ma", "mA", minimum=0, maximum=120,
                        max_step=10, approval_above=90, default=0)]

    def apply(self, setting, value): ...   # talk to the device
    def read(self): ...                    # return {"optical_power_mw": ...}
```

The bench, not the driver, enforces the envelope. A refused request is logged and never reaches the device; an agent receives a structured `safety_refused` error with the rule and limit, so it can choose a valid value instead of retrying. Full example: [examples/custom_instrument.py](examples/custom_instrument.py).

**SCPI instruments need no code.** Declare channels (queries) and settings (write templates plus envelopes) in YAML, and name a simulated twin for rehearsals: [examples/scpi_bench.yaml](examples/scpi_bench.yaml). It runs against a pyvisa-sim power supply in the tests; point `resource` at a real address to use hardware.

### Runs and the ledger

A run is a plain folder anyone can read:

```
.labframe/runs/run-20261215-011210-32db/
  run.json          experiment, params, results, status, notes, lineage, bench snapshot
  ledger.ndjson     hash-chained events: action.set / action.refused / approval.* / alert / protocol.* / tool.call / note
  telemetry.ndjson  every reading taken during the run
  data/*.csv        tables written by protocols
```

```bash
labframe runs                       # list
labframe show 32db                  # params, results, recent ledger (any unambiguous part of an id works)
labframe ledger 32db --type action. # every control action, with actor and reason
labframe verify all                 # check every hash chain
labframe compare 32db 0e0a          # parameter and result deltas
labframe export 32db -o ctx.json    # context package for a person or a model
```

### Protocols, rehearsal, and reruns

Protocols are parameterized procedures that declare a JSON schema, so agents can discover and call them. Built in: `settle_temperature` (ramps within the step limit), `iv_curve` (sweep + Shockley fit), `temperature_series` (fits dV/dT), and `calibrate_temperature`, a closed loop (secant search on temperature around a bisection on voltage) that finds where the diode's forward voltage hits a target.

```bash
labframe rehearse temperature_series stop_v=0.95   # dry run on the simulated twin
labframe run calibrate_temperature target_v=0.63   # run it (in its own run)
labframe rerun <run>                               # replay its protocols, check results agree within 2%
```

### Interlocks and emergency stop

Interlocks block a setting unless a condition on another instrument's *fresh* reading holds, e.g. the SMU may not bias the diode while the stage is more than 2 C from its setpoint ([examples/sim_bench.yaml](examples/sim_bench.yaml)). `emergency_stop` (a tool agents can call, a dashboard button, and `Bench.emergency_stop()`) drives every instrument to its declared safe default and refuses all changes until a person resets the bench.

### Approvals

When an agent asks for a value above a setting's `approval_above`, the bench holds it and records an approval request. A person approves it, which grants a 15-minute lease (capped at 24 h) up to that value, so a sweep doesn't need one approval per point. Agents can get a whole plan approved up front with the `request_approval` tool.

To approve, use the dashboard's operator link (`labframe serve` prints `http://127.0.0.1:8000/#operator=...`), or `labframe approve <id>`, either in the store or against a server with `--url` and `LABFRAME_OPERATOR_TOKEN`. Gating is default-deny: anything not proven to be a person is gated, and over HTTP or MCP every caller is an agent unless it presents the operator token. `LABFRAME_TOKEN` only grants agent access. See the [threat model](docs/threat-model.md).

Approvals, leases, and emergency stops live in a hash-chained bench ledger (`<store>/bench/ledger.ndjson`), so they survive restarts and every process sharing a store (say `labframe serve` and `labframe mcp`) sees the same decisions. A run left `running` by a crashed process is marked `interrupted` the next time a bench opens the store.

### Signed runs

```bash
labframe keys init --signer "you@your-bench"      # Ed25519 key in ~/.labframe/keys
export LABFRAME_SIGNING_KEY=~/.labframe/keys/labframe.key   # benches now sign every run they end
labframe verify all --trust ~/.labframe/keys/labframe.pub
labframe bundle <run> -o run.zip                  # share a run...
labframe verify-bundle run.zip --trust their.pub  # ...and check one you received
```

New signatures cover the exact ledger, run metadata, telemetry and data files. It catches what a hash chain alone can't: a ledger whose every hash was recomputed after an edit, or a "nicer" result written into `run.json`.

### Existing drivers: PyMeasure and QCoDeS

Labs already have drivers. `labframe.adapters` wraps a PyMeasure instrument's properties or a QCoDeS instrument's parameters as Labframe channels and settings, and never lets an envelope exceed the driver's own validated range. See [docs/adapters.md](docs/adapters.md), [examples/pymeasure_bench.yaml](examples/pymeasure_bench.yaml), and [examples/qcodes_bench.yaml](examples/qcodes_bench.yaml).

### Streaming analysis

Every reading passes through an analyzer that knows about control actions (statistics restart and threshold rules wait out a settling time after a setting changes, so a sweep isn't an anomaly). It detects robust outliers, stuck sensors, and configurable threshold violations. Alerts go into the ledger, mark the run `flagged`, and are visible to agents through `get_alerts`. Simulated instruments accept injected faults (`drift`, `stuck`, `spikes`) to test that monitoring and agents respond.

## Architecture

```mermaid
flowchart LR
  subgraph Drivers["Agents and people"]
    A["Claude / any MCP client"]
    H["Dashboard and HTTP"]
    P["Python and CLI"]
  end
  A -- MCP --> T["Tool surface"]
  H --> T
  T --> B
  P --> B
  B["Bench<br/>envelopes, approvals, rate limits,<br/>protocols, streaming analyzer"]
  B --> S["Simulated instruments"]
  B --> V["SCPI over VISA"]
  B --> G["PyMeasure, QCoDeS, legacy and custom drivers"]
  B -. rehearse .-> TW["Simulated twin"]
  B --> L[("Run store<br/>hash-chained ledger, telemetry, data")]
  B --> K["Sinks: MQTT, web workspace ingest"]
```

| Module | What it does |
|---|---|
| [`labframe/instruments.py`](labframe/instruments.py) | `Instrument`, `Channel`, `Setting` (the safety envelope) |
| [`labframe/bench.py`](labframe/bench.py) | The control point: envelopes, interlocks, emergency stop, approvals and leases, telemetry, runs, twins |
| [`labframe/runs.py`](labframe/runs.py), [`ledger.py`](labframe/ledger.py) | Run store; hash-chained, file-locked ledgers |
| [`labframe/state.py`](labframe/state.py), [`signing.py`](labframe/signing.py) | Persistent approvals and stops; Ed25519 signed runs and bundles |
| [`labframe/adapters/`](labframe/adapters/) | PyMeasure and QCoDeS driver adapters |
| [`labframe/bluesky.py`](labframe/bluesky.py) | Safety layer under a Bluesky RunEngine; ophyd device wrapper; plan checks for agents |
| [`labframe/transport.py`](labframe/transport.py), [`hardware.py`](labframe/hardware.py), [`profiles/`](labframe/profiles/) | Serial, socket, and VISA transports; scan, connect, arm; instrument profiles |
| [`firmware/`](firmware/), [`labframe/rigs/`](labframe/rigs/) | Pico/Arduino reference rig firmware and its virtual twin |
| [`labframe/evals/`](labframe/evals/) | Labframe-Bench: tasks, harness, scripted and model agents |
| [`labframe/sim.py`](labframe/sim.py) | Simulated clock, Peltier stage, SMU + diode physics, fault injection |
| [`labframe/protocols.py`](labframe/protocols.py) | Settle, IV curve, temperature series, closed-loop calibration |
| [`labframe/rehearsal.py`](labframe/rehearsal.py) | Rehearse on a twin; rerun and check reproducibility |
| [`labframe/analysis.py`](labframe/analysis.py) | Streaming outlier / stuck / threshold detection |
| [`labframe/agent/`](labframe/agent/) | Tool surface, MCP server, scripted reference agent |
| [`labframe/scpi.py`](labframe/scpi.py), [`legacy.py`](labframe/legacy.py), [`sinks.py`](labframe/sinks.py) | SCPI-from-YAML, old-style drivers, MQTT and web forwarding |
| [`labframe/server.py`](labframe/server.py) | HTTP API, live stream, dashboard |

Where it's headed, and why: [docs/vision.md](docs/vision.md). One-page summary: [docs/one-pager.md](docs/one-pager.md).

## Status

Labframe is alpha ([v0.1.0](https://github.com/zackdonovan/lab-os/releases/tag/v0.1.0); `main` is heading to 0.2). The core (envelopes, interlocks, persistent approvals, signed ledgers, twins, protocols, MCP/HTTP/CLI, dashboard, benchmark) is implemented and tested on the simulated bench, on a simulated SCPI instrument via pyvisa-sim, and on PyMeasure and QCoDeS simulated/mock instruments; CI runs on Python 3.10–3.13. The hardware path (transports, scan/connect/arm, fault handling, Pico firmware) is tested against fake and simulated devices at the socket, serial, and VISA level, but **has not yet run on a physical instrument**, and the envelope is a software safeguard: it complements, and never replaces, hardware interlocks and a lab's own safety rules.

### The earlier prototype

This repository also holds Labframe's first prototype, kept working and unchanged in role:

- [`web/`](web/): Next.js + Supabase research workspace (projects, experiment runs, files, AI analysis sessions). See [web/README.md](web/README.md). `labframe.sinks.WebIngestSink` forwards run events to its ingest endpoint.
- [`hub/`](hub/), [`sidecars/`](sidecars/), [`drivers/`](drivers/), [`workbench/`](workbench/): the original MQTT telemetry pipeline, FastAPI hub, and filesystem workbench. `labframe.legacy.LegacyDriver` runs its drivers on the new bench, `labframe.sinks.MqttSink` publishes in its topic format, and the new run store reads old workbench `run.json` files.

## Development

```bash
pip install -e ".[dev]" mcp
ruff check . && pytest -q
```

## License

MIT (see [LICENSE](LICENSE)).
