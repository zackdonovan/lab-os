# Labframe

**A safety and permission layer for AI agents operating lab equipment, plus a benchmark that measures whether it helps.**

A motor controller advertises ±25 mm. The installed stage can travel only ±12 mm. A model that trusts the driver can crash the stage while following the instructions perfectly. Labframe checks each requested move against the lab’s own limits before it reaches the driver.

Use it with PyMeasure, QCoDeS, ophyd and Bluesky. Give an untrusted agent only the HTTP or MCP tools. Keep shell access, raw device connections, configuration, storage and the operator token outside the agent’s reach.

- **Limits enforced below the model.** Every setting has an envelope (range, max step, rate limit, approval threshold), intersected with the driver's own limits, and cross-instrument interlocks are checked on fresh readings. Out-of-envelope requests are refused with a structured reason the agent can act on.
- **People approve the risky part.** Requests above a threshold wait for a person, who grants a bounded, time-limited lease. Agents can't approve, reset an emergency stop, or reconnect a faulted instrument: those need an operator token agents never see.
- **Every action is evidence.** A hash-chained ledger records each set, refusal, approval, alert and fault, attributed to whoever asked. Runs can be signed (Ed25519) and shared as bundles anyone can verify.
- **Rehearse, then run.** Plans dry-run on a simulated twin, and Bluesky plans are checked before the first move.
- **Works where labs already are.** It runs under a Bluesky RunEngine (ophyd and ophyd-async), over EPICS Channel Access, with PyMeasure and QCoDeS drivers, and with SCPI instruments over LAN, USB and GPIB. Agents connect over MCP (Claude, Cursor, …), HTTP, or Python.
- **Measured in simulation.** [Labframe-Bench](benchmark.md) runs agents on 13 lab tasks with Labframe and with an ordinary driver, and records simulated damage. Results include where Labframe *doesn't* help and where it *costs* ([leaderboard](leaderboard.md)).

**Keep hardware interlocks and independent protection systems in place.** Labframe is alpha software with a written [threat model](threat-model.md) that has been red-teamed.


![Labframe dashboard](img/demo.gif)

Start with the [Quickstart](quickstart.md). It takes about a minute and needs no hardware and no API key.
