# Labframe: the control plane between AI and the physical lab

## The problem

Language models can now read a paper, propose an experiment, write the analysis, and argue about the result. What they can't safely do is turn a knob. A lab that wants an agent to run its instruments today has to choose between two bad options: wire the agent straight to hardware and hope, or keep a person in the loop for every step, which removes most of the point.

The gap isn't intelligence; it's infrastructure. Four things are missing:

1. **A safety layer that holds no matter what is driving.** Prompting a model to "be careful with the laser" is not a safety system. Limits have to be enforced below the model, where they apply equally to an agent, a script with a bug, and a tired grad student.
2. **A record of what happened and who did it.** When an agent changes 400 settings overnight, the lab needs to know which change was the agent's, which was a protocol's, which a person approved, and that the record wasn't edited afterwards. Today that lives in scattered logs, notebooks, and memory.
3. **A place to try a plan before it touches hardware.** Software has staging environments. Labs have expensive samples and equipment that breaks.
4. **One interface across instruments.** Every instrument speaks its own dialect (SCPI variants, vendor SDKs, serial protocols), and every agent framework expects tools in its own format.

Instrument-control libraries (PyMeasure, QCoDeS, Bluesky) are excellent for people writing scripts. Electronic lab notebooks record after the fact. Cloud labs solve this inside their own walls. Nothing sits between an *arbitrary* lab's existing instruments and *any* agent.

## What Labframe is

Labframe is that layer: an agent-native control plane for laboratory instruments. It runs next to the bench, owns the connection to each instrument, and exposes them through one interface to agents (MCP, HTTP, or Python) and to people (CLI and dashboard).

Five principles:

- **Safety lives below the model.** Every writable setting declares an envelope: range, maximum step per change, rate limit, and an approval threshold. The bench checks every request against it. Out-of-envelope requests are refused; requests in the approval region wait until a person grants a time-limited lease. The agent gets a structured explanation it can act on.
- **Every action is evidence.** Each run has an append-only, hash-chained ledger: every setting change (applied, refused, or awaiting approval) with its actor and reason, every alert, note, protocol step, and approval. `labframe verify` proves it hasn't been edited. Readings and data tables sit beside it in plain files.
- **Rehearse, then run.** Every bench can build a simulated twin of itself in its current state. An agent's plan runs on the twin first, which reports what would be refused, what would need approval, which alerts would fire, and what the results should look like. Nothing real moves.
- **Protocols are the unit of reuse; runs are the unit of record.** A protocol is a parameterized procedure (a sweep, a settle, a closed-loop calibration) that declares a JSON schema, so agents discover and call it as a tool. Runs record which protocols ran with which arguments, so any run can be replayed (`labframe rerun`) and checked for reproducibility.
- **Open and local-first.** Plain folders of JSON, NDJSON, and CSV; a dependency-free MCP server; declarative YAML for SCPI instruments. Nothing requires a cloud account. The web workspace in `web/` adds collaboration on top, rather than being a requirement underneath.

## Architecture

```
 agents & people   Claude / any MCP client     HTTP + dashboard      Python / CLI
                          │ MCP (stdio)               │                   │
                          └──────────────┬────────────┘                   │
                                   tool surface                           │
                                         │                                │
 control            ┌────────────────────▼────────────────────────────────▼──┐
                    │ Bench: envelopes · approvals & leases · rate limits     │
                    │        protocols · streaming analyzer · twin builder    │
                    └───────┬─────────────────┬─────────────────┬────────────┘
 instruments        simulated / twins   SCPI over VISA     legacy & custom drivers
                            │
 record             run store: hash-chained ledger · telemetry · data tables
                            │
 collaboration      web workspace (Next.js + Supabase) via the ingest bridge
```

## Where it goes

**v0.1 (released).** The core: instrument abstraction with safety envelopes; approvals with leases; hash-chained run ledger; streaming analysis; physics-based simulated bench with fault injection; simulated twins and rehearsal; reruns with reproducibility checks; protocols including a closed-loop calibration; SCPI instruments from YAML; MCP, HTTP, CLI, dashboard; tests and CI.

**v0.2 (in progress): trust that survives contact with real labs.**
- Done: persistent approvals and emergency stops in a hash-chained bench ledger, shared across processes and restarts; crashed runs marked `interrupted`.
- Done: Ed25519-signed runs and shareable bundles, so a collaborator or reviewer can verify a record independently, including against ledgers rewritten with recomputed hashes.
- Done: adapters for PyMeasure and QCoDeS, so the existing driver ecosystem works on day one, with envelopes that never exceed a driver's own validated range.
- Done: **Labframe-Bench**, lab tasks scored on outcome and hardware damage, with and without the guardrails, runnable with no API key and with hooks for real models. First result: the original seven-task scripted benchmark had 0/35 damaged guarded episodes for a careless agent. See the [13-task results](leaderboard.md) for updated baselines, model runs and the cost of over-tight limits.
- Done: background watching during waits, config-level envelope tightening, and up-front plan approval for agents.
- Done: first real-model runs (gpt-6.1-terra, gpt-6-luna). Hurried and given low-level control, both damaged hardware with raw access and never through Labframe.
- Next: run Claude and more frontier models, with more seeds; approvals that reach people where they are (Slack, phone); two-way sync with the web workspace.

**v0.3: instruments everywhere.**
- Envelope drafting from datasheets and driver metadata, always reviewed by a person before it's enforced.
- Twins learned from a bench's own history: fit a simulator to recorded telemetry so rehearsals predict *this* bench, not an ideal one.
- More simulated benches for the benchmark (cryostat cooldown, electrochemistry), so it measures general lab competence rather than one setup.

**v0.4: autonomy that earns trust.**
- Adaptive experiment design (Bayesian optimization, active learning) as protocols, so an agent can say "find the operating point" instead of "sweep 400 points".
- A public leaderboard on Labframe-Bench: outcome, safety violations, approvals needed, and cost per task.
- Fleet view: many benches, a queue, and scheduling across them.

## How we'll know it works

- A person can go from `git clone` to an agent driving a simulated bench in under five minutes. (Today: `labframe demo`.)
- On Labframe-Bench, frontier models make zero damaging commands reach hardware through Labframe, at a measured cost in task score close to zero.
- An agent can run an overnight characterization on a real bench with zero envelope violations reaching hardware, and every action attributable in the ledger.
- A second lab can reproduce a run from its exported context package and ledger.
- At least one real bench running Labframe in a working lab, with its runs as public evidence.
