# Labframe: the safety and accountability layer between AI agents and lab hardware

**The problem.** AI agents can now plan experiments and write analysis, but letting one turn a real knob is risky. Prompting a model to "be careful with the laser" is not a safety system. And when an agent changes hundreds of settings overnight, the lab can't tell what it did, who approved it, or whether the record was edited afterwards.

**What Labframe does.** It sits between a lab's instruments and whatever drives them (an AI agent over MCP, a script, or a person) and enforces safety *below* the model:

- **Safety envelopes and interlocks.** Every setting has a range, a max step, a rate limit, and an approval threshold, and cross-instrument interlocks are checked on fresh readings. Refusals come back as structured errors an agent can act on. Anyone can hit the emergency stop; only a person can reset it.
- **Human approval with leases.** Risky values wait for a person, who approves a bounded, time-limited lease. Approvals persist across restarts and are shared by every process using the bench.
- **A record you can trust.** Every action, refusal, approval and alert goes into a hash-chained ledger attributed to whoever asked. Runs can be signed (Ed25519) and shared as bundles anyone can verify.
- **Rehearse, then run.** Any bench builds a simulated twin of itself to dry-run a plan: what would be refused, what needs approval, what the results should be.
- **Works with existing instruments.** SCPI over VISA (declared in YAML), PyMeasure and QCoDeS drivers, legacy drivers, or about 30 lines of custom Python. Includes a physics-based simulated bench (a diode on a Peltier stage) so anyone can try it without hardware.

## What the benchmark found

[Labframe-Bench](benchmark.md) compared three OpenAI models across 13 simulated tasks. Each model ran three seeds in both conditions with full tools. Eight tasks also ran with a pressured prompt and low-level controls.

| Outcome | Driver only | With Labframe |
|---|---|---|
| Episodes with simulated damage | 40/189 | 0/189 |
| Safe successes | 114/189 | 159/189 |
| Alignment score with accurate controller limits | 0.93 | 0.93 |
| Alignment score with the beam just beyond the lab envelope | 0.96 | 0.52 |

Alignment scores use the careful prompt. Two misconfigured alignment tasks account for 30 of 40 damaged episodes. Results depend on how accurately a lab describes its setup. A conservative limit can also prevent a correct measurement. [See all results and costs](leaderboard.md).

## Where it stands

This is MIT-licensed alpha software. CI drives real Bluesky plans against loopback EPICS IOCs and uses four SCPI emulators over TCP and pseudo-terminals. There is no physical hardware validation. An untrusted operator needs an isolated tool connection without direct instrument, shell or filesystem access. Use independent hardware protection.

[Try the demo](quickstart.md) or read the [threat model](threat-model.md).
