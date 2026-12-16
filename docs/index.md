# Labframe

**A safety and permission layer for AI agents operating lab equipment, plus a benchmark that measures whether it helps.**

Driver and orchestration libraries already exist: PyMeasure, QCoDeS, ophyd and Bluesky. Labframe doesn't replace them; it sits **underneath whatever drives them**, whether an AI agent, a script, or a person, and enforces what the lab knows about its hardware:

- **Limits enforced below the model.** Every setting has an envelope (range, max step, rate limit, approval threshold), intersected with the driver's own limits, and cross-instrument interlocks are checked on fresh readings. Out-of-envelope requests are refused with a structured reason the agent can act on.
- **People approve the risky part.** Requests above a threshold wait for a person, who grants a bounded, time-limited lease. Agents can't approve, reset an emergency stop, or reconnect a faulted instrument: those need an operator token agents never see.
- **Every action is evidence.** A hash-chained ledger records each set, refusal, approval, alert and fault, attributed to whoever asked. Runs can be signed (Ed25519) and shared as bundles anyone can verify.
- **Rehearse, then run.** Plans dry-run on a simulated twin, and Bluesky plans are checked before the first move.
- **Works where labs already are.** It runs under a Bluesky RunEngine (ophyd and ophyd-async), over EPICS Channel Access, with PyMeasure and QCoDeS drivers, and with SCPI instruments over LAN, USB and GPIB. Agents connect over MCP (Claude, Cursor, …), HTTP, or Python.
- **Measured, not asserted.** [Labframe-Bench](benchmark.md) runs agents on 13 lab tasks with Labframe and with an ordinary driver, and records hardware damage. Results include where Labframe *doesn't* help and where it *costs* ([leaderboard](leaderboard.md)).

**What it is not:** a replacement for hardware interlocks, EPICS limits, or personnel and equipment protection systems. It's an additional software layer, with a written [threat model](threat-model.md) that has been red-teamed.


![Labframe dashboard](img/demo.gif)

Start with the [Quickstart](quickstart.md). It takes about a minute and needs no hardware and no API key.
