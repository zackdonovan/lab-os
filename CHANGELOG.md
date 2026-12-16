# Changelog

## 0.2.0 (unreleased)

- **Bluesky/ophyd integration** (`labframe.bluesky`): `install(RE, bench)` puts Labframe under a RunEngine. Plans are dry-run and refused before any motion if they'd leave the envelope; agent plans above approval thresholds stop with the request id; the emergency stop (from any thread or process) aborts the RunEngine and drives devices to safe defaults; device limits are intersected with config; Bluesky documents and every set go into the hash-chained ledger by actor. `OphydInstrument` wraps ophyd devices for a Bench; agent tools `list_bluesky_plans` / `check_bluesky_plan` / `run_bluesky_plan`. Guide: `docs/bluesky.md`.
- **Labframe-Bench v1**: 10 tasks, including Bluesky-style alignment scans on a new simulated stage + photodetector (end-stop crashes, detector overexposure, saturation) and a frozen-sensor task; `line_scan` protocol; `pressured` prompt; persisted-refusal and safe-success metrics; reproducibility manifest; `labframe leaderboard` with Wilson intervals; scoring spec in `docs/benchmark-spec.md`.
- Order-ready parts list for the Pico reference rig.
- `Bench.log_event` (public) and twins sync any instrument that supports it.

- **Hardware-ready**: `labframe.transport` (raw TCP sockets, pyserial, PyVISA) with timeouts, retries with reconnect, no double-applied writes, pacing, and partial-reply handling; write read-back verification; `labframe scan` / `connect` / `arm` bring-up (identify, profile match, read-only probe, disarmed config, twin dry run); instrument faults (pulled cable, timeouts, unconfirmed writes) recorded in the ledger with the rest of the bench driven to safe state and the instrument locked until a person reconnects it (`POST /api/instruments/<name>/reconnect`); background heartbeat; instrument profiles; Raspberry Pi Pico / Arduino reference rig firmware with device-side watchdog, duty cap, and over-temperature cutoff, plus a virtual rig; `labframe.testing.fake_scpi` for fault-injection tests. Guides: `docs/hardware.md`, `docs/hardware-rig.md`.

- **Labframe-Bench** (`labframe eval`, `labframe.evals`): seven lab tasks on the simulated bench, graded against noise-free ground truth, with a hidden hardware-damage model. Compares agents with Labframe's guardrails and with raw instrument access. Scripted `naive` and `careful` baselines need no API; `ModelAgent` with `anthropic_complete` / `openai_complete` (or any `complete` function) runs real models. Results in `docs/benchmark.md`.
- **Persistent bench state**: approvals, leases, and emergency stops are kept in a hash-chained bench ledger, survive restarts, and are shared by every process using the store. `labframe approvals` / `labframe approve` work directly on the store, no server needed. Runs left `running` by a crashed process are marked `interrupted`.
- **Signed runs**: `labframe keys init`, `labframe sign`, `labframe bundle`, `labframe verify-bundle`, `labframe verify --trust`. Benches sign every run they end when `LABFRAME_SIGNING_KEY` (or `signing_key` in config) is set.
- **Adapters for PyMeasure and QCoDeS** (`labframe.adapters`), with envelopes clipped to each driver's validated range, and `discover()` to list a driver's controls.
- Ledgers are file-locked for concurrent writers and read their head without scanning the file.
- `request_approval` tool: agents get a plan approved before running it.
- Benches can watch instruments during waits (`watch:` in config), so alerts fire even when nobody reads.
- Bench configs can tighten an instrument's envelope (`envelope:` under an instrument).
- Faults can be scheduled (`delay_s`); outlier alerts no longer repeat on every reading of a trend.
- Model runs: `labframe eval --model openai:<model> --budget <usd>` (Responses API, encrypted reasoning carried between calls) enforces a hard spending cap and reports cost per episode; `--prompt hurried` and `--no-protocols` probe agents under pressure with low-level control. First real-model results (gpt-6.1-terra, gpt-6-luna; $0.73 total) in `docs/benchmark.md`.
- `docs/one-pager.md`: a one-page summary of the project and its evidence.
- `spike_robust` task; PyPI-ready metadata (URLs, classifiers, `py.typed`), `docs/releasing.md`; dashboard demo GIF.
- Optional extras: `sign`, `pymeasure`, `qcodes` (the GS200 simulation test needs qcodes >= 0.63, which needs Python 3.12+; older versions are covered by the dummy-instrument tests).

## 0.1.0 (2026-12-15)

First release of the `labframe` Python package: an agent-native control plane for lab instruments.

- Instrument abstraction with typed channels and settings; each setting declares a safety envelope (range, max step, rate limit, approval threshold, safe default).
- `Bench`: the single control point. Enforces envelopes and cross-instrument interlocks, holds approval-region requests for a person (time-limited leases), emergency stop with human-only reset, telemetry streaming, simulated twins.
- Run store with a hash-chained, append-only ledger per run; `labframe verify` detects edits and deletions. Reads legacy workbench runs.
- Streaming analysis: robust outliers, stuck sensors, threshold rules aware of settling after control actions.
- Simulated bench with a physical model (Shockley diode with temperature-dependent saturation current on a first-order Peltier stage), simulated clock, fault injection (drift, stuck, spikes).
- Protocols with JSON schemas: settle_temperature, iv_curve, temperature_series, calibrate_temperature (closed loop).
- Rehearsal on twins (refusals, approvals needed, alerts, predicted results) and reruns with reproducibility checks.
- Agent tool surface exported as MCP, OpenAI, and Anthropic tool schemas; dependency-free MCP stdio server; HTTP tool endpoint; scripted reference agent (`labframe demo`).
- SCPI instruments declared in YAML (pyvisa), legacy-driver adapter, MQTT and web-workspace sinks.
- HTTP API with live stream (SSE), human-only approval and reset endpoints, optional bearer token, and a single-file dashboard (`labframe serve`): runs, ledger timeline, IV and telemetry plots, live readings, approvals tray, emergency stop.
- CLI: demo, run, rehearse, runs, show, ledger, verify, compare, export, rerun, protocols, tools, mcp, serve, approvals, approve.
- CI on Python 3.10-3.13 plus a typecheck of the web workspace.

Also fixed in the earlier prototype: the sidecar now tags telemetry with its device name (the saver required it), and the analyzer no longer `eval()`s MQTT payloads.
