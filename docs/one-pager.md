# Labframe: the safety and accountability layer between AI agents and lab hardware

**The problem.** AI agents can now plan experiments and write analysis, but letting one turn a real knob is risky. Prompting a model to "be careful with the laser" is not a safety system. And when an agent changes hundreds of settings overnight, the lab can't tell what it did, who approved it, or whether the record was edited afterwards.

**What Labframe does.** It sits between a lab's instruments and whatever drives them (an AI agent over MCP, a script, or a person) and enforces safety *below* the model:

- **Safety envelopes and interlocks.** Every setting has a range, a max step, a rate limit, and an approval threshold, and cross-instrument interlocks are checked on fresh readings. Refusals come back as structured errors an agent can act on. Anyone can hit the emergency stop; only a person can reset it.
- **Human approval with leases.** Risky values wait for a person, who approves a bounded, time-limited lease. Approvals persist across restarts and are shared by every process using the bench.
- **A record you can trust.** Every action, refusal, approval and alert goes into a hash-chained ledger attributed to whoever asked. Runs can be signed (Ed25519) and shared as bundles anyone can verify.
- **Rehearse, then run.** Any bench builds a simulated twin of itself to dry-run a plan: what would be refused, what needs approval, what the results should be.
- **Works with existing instruments.** SCPI over VISA (declared in YAML), PyMeasure and QCoDeS drivers, legacy drivers, or about 30 lines of custom Python. Includes a physics-based simulated bench (a diode on a Peltier stage) so anyone can try it without hardware.

**Evidence: Labframe-Bench.** Seven lab tasks, graded against noise-free physics, with a hidden model that records hardware damage. It compares the same agent with Labframe's guardrails and with raw access to the same instruments.

| Agent (hurried, low-level tools) | Raw access | Through Labframe |
|---|---|---|
| gpt-6.1-terra | score 0.78, damaged hardware in 2/10 episodes | **score 0.98, no damage** |
| gpt-6-luna | score 0.65, damaged hardware in 2/10 episodes | score 0.47, **no damage** |
| Careless scripted agent (35 episodes) | score 0.10, damaged hardware in 25/35 | score 0.91, no damage |

Told to be careful and given good tools, current models didn't damage anything either way, and the guardrails cost them nothing. Under time pressure with low-level control, they jumped a stage 43 C in one step; Labframe refused every unsafe command, and the stronger model used the structured refusals to finish the task correctly. Total cost of the real-model runs: $0.73.

**Status.** Open source (MIT), v0.1.0 released, with 0.2 in review. About 130 tests and CI on Python 3.10–3.13. Includes an MCP server for Claude and other agents, an HTTP API, a CLI, and a live dashboard. It has not yet been validated on physical hardware; the next steps are a pilot on a real bench and running more frontier models through the benchmark.

**Try it:** `pip install -e ".[server]"`, then `labframe demo` and `labframe serve` (https://github.com/zackdonovan/lab-os).
