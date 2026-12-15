# Changelog

## 0.1.0 (unreleased)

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
