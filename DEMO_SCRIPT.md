# Labframe — Product Demo Script

**Format:** 1:1 investor or prospective customer  
**Length:** ~20 minutes  
**Setup required:** Local dev running (Next.js + FastAPI + MQTT broker), Supabase seeded with sample workspace, at least 2 experiments with 3+ runs each, one connector in "attention" state

---

## Pre-Demo Checklist

- [ ] `npm run dev` running in `/web` (port 3000)
- [ ] `uvicorn hub.api:app --reload --port 8002` running
- [ ] MQTT broker active (`mosquitto -c /tmp/mosq_demo.conf -v`)
- [ ] Browser open to `localhost:3000`, logged in as demo user
- [ ] At least one run with CSV artifacts uploaded
- [ ] Onboarding session seeded with 1-2 prior turns (shows continuity)
- [ ] Window zoomed in ~110% — make it readable for recording/screenshare
- [ ] Kill Slack notifications

---

## OPENING — 90 Seconds

### What to say

> "Every time a researcher asks an AI a question about their experiment, the first thing they do is re-explain everything. The instrument setup, the protocol, the last anomaly they saw, what changed last Tuesday. The AI has no memory. The lab has no memory. And that friction compounds — so most labs aren't using AI at all, or they're using it very shallowly.
>
> Labframe is the operating layer that fixes this. It connects your instruments, stores your runs with full context, and gives AI a complete picture of your experiment history — not just the one question you just asked."

**Pause. Let that land.**

> "Let me show you what that actually looks like."

---

## ACT 1 — The Workspace (2 minutes)

**Navigate to:** `/app` (workspace home)

### What to show

Point to the left rail — the experiment track cards.

> "This is the workspace. Each card is an active experiment track — voltage stability, impedance characterization, whatever your lab runs. These aren't just folders. Each one carries its protocol, its run history, and its connection to live instruments."

Point to the right rail — connector health pills.

> "On the right you see connector health. These are your live data surfaces — MQTT streams from oscilloscopes, CSV upload pipelines, manual bench notes. The status pills tell you what's actually working."

Point to the timeline in the center.

> "And the timeline is the lab's memory. Every run that's been captured, tagged, and stored — with who ran it, when, and what instrument it came from."

**Transition line:**
> "Now, when a new lab joins Labframe — they don't start with a blank slate. They start with a conversation."

---

## ACT 2 — Onboarding Concierge (4 minutes)

**Navigate to:** `/onboarding`

### What to show

The three-panel layout: chat history on the left, input in the center, suggestions building on the right.

> "This is the Onboarding Concierge. When a lab first shows up, instead of asking them to fill out forms or configure integrations manually, we just ask them to describe their work."

**Type or reveal an already-typed message in the center textarea:**

> *"We're an electrochemistry lab. We run cyclic voltammetry experiments using a Rigol oscilloscope and a Keithley source meter. Our biggest pain point is catching drift during long CV sweeps before it invalidates the whole run."*

**Submit it.** Watch the right panel populate.

Point to the right panel as the response comes in.

> "Watch the right panel. The AI isn't just acknowledging the message — it's generating operational structure. A playbook. Suggested experiment templates — `cv_sweep_standard`, `drift_characterization`. Suggested connectors — MQTT from the Rigol, CSV upload for Keithley exports."

**Point to the playbook bullets.**

> "It turned a paragraph into a configuration. And this persists — every time they come back to this workspace, the concierge remembers what's been said. The lab doesn't re-explain itself."

**Transition line:**
> "Once they're set up, the day-to-day workflow lives in Analyze."

---

## ACT 3 — Analyze Studio (6 minutes)

**Navigate to:** `/analyze`

### Panel tour — 30 seconds

Point across all three panels left to right.

> "Three panels. Left is intake — where you bring data in. Center is the analysis canvas — where you interact with the AI. Right is Context in Scope — this is the key panel. It shows you exactly what the AI can see when it answers your question."

### Step 1 — Intake (left panel)

> "Say a researcher just finished a CV sweep. They upload their raw output — the CSV — right here."

Drag in or reference an already-uploaded artifact (from `/robotics_data/`).

> "They pick the experiment template — `cv_sweep_standard` — add a note about what they changed this run, maybe a parameter tweak. Tag it `long-sweep`, `rigol-ch1`."

Point to the "Live connector snapshot" option.

> "Or if the instrument is live and streaming, they can pull a snapshot directly. Same intake, same lineage — just a different source."

### Step 2 — Context in Scope (right panel)

**Click an existing run to select it.** Watch the right panel populate.

> "Now look at the right panel. Parameters. Prior results from earlier analyses. The artifact list — raw data, any derived outputs, reports. The AI doesn't just see the file you uploaded. It sees the full record for this run."

**This is the key wow moment. Slow down here.**

> "This is what's different. Most AI tools see a file. Labframe sees an experiment. It knows the instrument, the protocol, what parameters changed, what the last analysis said. The researcher doesn't have to explain any of that — it's already in scope."

### Step 3 — Analysis Canvas (center panel)

Type into the analysis question field:

> *"The CV curve looks compressed compared to last week's run. Is there drift building in the voltage baseline, and if so, where in the sweep does it start?"*

**Click "Analyze this run".**

> "The AI gets the full context automatically — run metadata, parameters, artifacts, prior analysis history — and returns a targeted answer."

When results come back, point to the summary and recommendations.

> "A summary. And concrete, enumerated recommendations — not generic advice, but specific to this run's data, this instrument, this experiment. And this analysis is now persisted to the run record, which means the next time anyone opens this run, they see the full history of how it was understood."

**Transition line:**
> "Over time, this accumulates. That's what Run Trail is for."

---

## ACT 4 — Run Trail (3 minutes)

**Navigate to:** `/history`

### What to show

> "Run Trail is the experiment memory. Every run that's ever been captured — searchable, filterable, with full lineage."

Type a search query: `"drift"` or `"rigol"`. Watch the table filter.

> "Full-text search across run titles, tags, notes, instruments. If a researcher remembers something happened 'last month during the long sweeps,' they can find it."

**Click into a run.**

> "Inside a run you get the complete picture — parameters, results, the artifact list, and the analyses timeline showing every question that was ever asked about this run and what the AI said."

Point to the analyses timeline on the right.

> "This is the lab's institutional memory. When someone new joins the team, they don't start from scratch. They open a run, read the analysis trail, and they're up to speed."

**Point to the `parentRunId` or comparison group concept (if visible).**

> "And runs can be linked — you can compare this week's sweep against last week's baseline directly."

---

## ACT 5 — Connectors (2 minutes)

**Navigate to:** `/connectors`

### What to show

> "Connectors are how live instruments talk to Labframe. Each panel is one data surface."

Point to the connector in "attention" state.

> "This one's flagged — it hasn't synced in the expected window. A lab manager sees this immediately, before a run fails silently."

**Click "Sync connector".**

> "One click triggers a sync attempt. If the instrument comes back, the status clears. If it doesn't, the error is logged and linked to any runs that were depending on it."

> "Under the hood, this is MQTT — industry-standard telemetry protocol. The Rigol publishes to the broker, Labframe subscribes and ingests. No custom drivers required for supported instruments. For anything else, there's CSV upload or the REST ingest endpoint."

---

## CLOSING — 2 minutes

**Navigate back to:** `/app`

### What to say

> "So the full loop is: onboarding concierge turns your lab's context into structure — once. Analyze gives the AI everything it needs to give you a real answer — every time. Run Trail builds the institutional memory so nothing is ever lost."

**Pause.**

> "Labs today are running AI on context-free prompts. They're getting generic answers and re-explaining themselves every session. Labframe makes the AI as familiar with the experiment as the researcher is."

**One more pause.**

> "The underlying ML — the drift detection, the anomaly scoring on live streams — that runs in the background, continuously. It's not a feature you invoke. It's just on, watching."

> "What questions do you have?"

---

## Objection Handles

**"We already use Jupyter notebooks / Excel / a LIMS."**
> "Labframe doesn't replace those — it sits on top. You can upload whatever comes out of your current workflow as an artifact. The value isn't in replacing your tools, it's in giving AI the context those tools don't carry."

**"How does the AI actually access instrument data?"**
> "Two ways: live MQTT streams from supported instruments, or file upload. The ingest pipeline normalizes both into the same run record format. The AI sees a structured context object — it never touches raw bytes directly."

**"Is this only for physics labs?"**
> "No. The instrument layer is domain-specific, but the core — run capture, context-aware AI, analysis history — applies to any experimental workflow. We're talking to robotics labs, materials science groups, and quality control teams."

**"What's the data privacy story?"**
> "Everything lives in your Supabase instance — you control the database, the auth, the storage. Labframe doesn't exfiltrate run data. The OpenAI calls are the only external dependency, and those can be scoped or replaced."

**"What does the ML anomaly detection run on?"**
> "Isolation Forest on a rolling buffer, with EMA-based drift scoring. It runs in the FastAPI service, incrementally trained as new data arrives. No batch training cycle. No manual configuration — it calibrates to the baseline of whatever you're measuring."

---

## Demo Environment Notes

| Service | Port | Command |
|---|---|---|
| Next.js (web) | 3000 | `cd web && npm run dev` |
| FastAPI (hub) | 8002 | `uvicorn hub.api:app --reload --port 8002` |
| MQTT broker | 1883 | `mosquitto -c /tmp/mosq_demo.conf -v` |

Seed data lives in `supabase/migrations/20260407_labframe_init.sql`. Run via Supabase CLI after `supabase start`.

For a live instrument demo: plug in Rigol scope, run `sidecars/generic_sidecar.py --device rigol_scope --topic scope1`. For simulation: run the demo driver in `drivers/demo/`.
