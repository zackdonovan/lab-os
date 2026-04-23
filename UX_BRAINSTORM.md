# UX Brainstorm: Labframe

A working document exploring the ideal user experience for an agentic lab research platform. Not a spec — a think-out-loud.

> **Direction update (2026-04-23): Project-first.** Workspaces are being removed. The project is the unit. Invites, onboarding, integrations, and memory all scope to the project. "Lab" becomes a lightweight label on the project, not a container.

---

## Part 1: What the flow is today

A map of what actually exists in the code right now, so we can see the gap.

### 1.1 The current path a user walks

```
Marketing page (/)
   └─ Password signup (inline)
        └─ Hard redirect to /app
             └─ bootstrapWorkspaceForUser() auto-creates:
                  • workspace ("{email}'s Lab", auto-slug)       ← REMOVING
                  • workspace_members row (role=owner)           ← REMOVING
                  • seeded template + demo experiment + demo run + demo analysis
                  • onboarding_sessions row (status=complete — skipped!)
             └─ /onboarding (OnboardingConcierge, 7 questions)    ← MOVING TO PROJECT
                  • research area, experiment types, team roles,
                    institution, output style, safety notes, instruments
        └─ /app (workspace home)                                  ← BECOMES: project list
             └─ "New project" button
                  └─ POST /api/projects
                       • creates experiments row
                       • metadata = { source, sections: [] }
                  └─ /app/projects/[id]
                       ├─ Tab: "Workspace"
                       │    ├─ Research agenda editor
                       │    ├─ Sections (JSONB metadata, no CRUD UI)
                       │    └─ Memory panel
                       │
                       └─ Tab: "Research Agent"
                            └─ Initial Research (LLM writes agenda)
                            └─ Create agent session (goal, iter, integration)
                            └─ Agent tick loop: propose → write → run → analyze
                            └─ Orchestrator (half-built approval gates)
```

### 1.2 The tables this writes to

- **Identity**: `profiles`, ~~`workspaces`~~, ~~`workspace_members`~~, ~~`workspace_invites`~~
- **Work**: `experiments` (projects), `experiment_runs`, `run_files`, `run_artifacts`
- **Agents**: `agent_sessions`, `agent_steps`, `agent_jobs`, `orchestrator_sessions`, `agent_memories`, `agent_clarifications`
- **Integrations**: `project_integrations`, `repo_context_cards`, `tool_connections` (legacy)
- **Onboarding**: `onboarding_sessions` (will re-scope to project)

Strikethrough = removing in the project-first pivot. Everything currently FKed to `workspace_id` will need to migrate to `project_id` or `owner_user_id`.

### 1.3 Rough edges I noticed

1. **Onboarding happens after commitment.** Workspace auto-created and marked complete before the user tells us anything — the 7-question concierge runs on a workspace already shaped.
2. **No empty state in the agent tab.**
3. **Sections are invisible infrastructure.** Powerful, in JSONB, zero CRUD UI.
4. **Memory is wired up but not used.** `agent_memories` exists, `getMemoryContext()` exists, `runAgentTick()` never calls it.
5. **Orchestrator approval gates are half-built.**
6. **Integration catalog is mostly aspirational** — 5+ entries, only GitHub and MQTT actually work.
7. **Approval UX for agent steps isn't clear.** No "edit before approve."
8. **Invite flow is 80%** — tables and accept page exist, no send-invite UI.

---

## Part 2: The vision, restated

**One-line**: A project-first operating system for lab research where an AI partner remembers every experiment, connects to every instrument and compute source, and can run studies autonomously when asked.

**Three promises**:

1. **Memory**: Every experiment, dataset, and finding stays connected *within the project*. The agent recalls what was tried six months ago without you re-explaining.
2. **Integration**: Plug into instruments (MQTT, lab APIs), code hosts (GitHub), compute (GPUs via Modal/Sandbox) — per project, with credentials reusable across the user's projects.
3. **Autonomy spectrum**: Advisor → Collaborator → Autonomous. Same agent, dial the leash length per task.

**Why project-first matters**: A "workspace" is org-chart thinking. Researchers don't think "I'm in my lab's workspace doing a project." They think "I'm working on the biosensor project." Projects are how grants, papers, collaborators, and careers are actually organized. Matching that is not just a UX win — it changes who can onboard (a grad student can start their own project without admin help), how invites work (one collaborator per project is fine), and how memory/privacy is scoped (project = natural silo).

**The hard truth**: Scientists don't want another dashboard. They want something that *does the annoying parts* (tracking, analyzing, synthesizing, chasing compute) and stays out of the way when they're thinking. Every UX decision should ask: "does this reduce the number of things I have to remember, click, or re-type?"

---

## Part 3: The new project-first flow

This replaces signup→workspace→project→onboarding with a single flat path: signup→project→work.

### 3.1 The top-level surfaces

Only three exist:

- `/` — marketing + signup
- `/projects` — list of projects the user owns or is invited to
- `/projects/[id]` — the project (everything happens here)

No workspace home. No workspace settings. No "switch workspace." The user's `/projects` page is the home.

### 3.2 Creating a project (= onboarding)

Project creation *is* onboarding. There is no global onboarding anymore — each new project runs its own lightweight intake, because each project may have a different lab context, different integrations, different goals.

Conversational intake (replaces the 7-question form):

```
[ New project ]

Agent:  "What's this project about?"
User:   "Characterizing a new biosensor variant family for
         glucose detection. Running at the Chen Lab at MIT."

Agent:  *infers: project name "Glucose biosensor characterization"*
        *infers: lab = "Chen Lab, MIT"*
        *asks:*
        "Got it. What equipment and tools should I know about?"

User:   "Illumina MiSeq, Synergy plate reader, and we use
         GitHub for our analysis code."

Agent:  *queues: MQTT bridge for plate reader (suggested)*
        *queues: GitHub install for repo*
        *doesn't touch MiSeq (file-upload workflow inferred)*

        "One more thing — how autonomous do you want me by default?
         I can draft experiments for you to run, or I can propose
         and run them myself up to a budget you set."

User:   "Propose and run, $50/week budget."

Agent:  *creates project with:*
        • sections: Protocol, Sequencing runs, Plate reader data,
          Analysis code, Findings
        • integrations queued for connection (GitHub OAuth, MQTT)
        • initial research plan drafted (background, RQs, 5 experiments)
        • autonomy default = "Do", budget = $50/wk
        • memory scope = this project only
        → lands on /projects/[id]
```

The agent is the onboarding UI. Every field captured becomes something the agent infers or asks about inline. Takes ~90 seconds. User can bail at any point; project persists with whatever was captured.

### 3.3 Inviting collaborators

Inside a project: **Invite** button → email input → role (owner | editor | viewer) → send. That's it. No workspace invite, no "join the lab" language. Just "join this project."

Cross-project: if a PI wants to invite a student to 4 projects, that's 4 invites. Friction, but clean. Mitigation: "invite this person to other projects you own" multi-select when a person already exists in your contacts.

### 3.4 Reusable credentials (the exception to "project-first")

One place where project-first gets awkward: integration credentials. If I install GitHub on 6 projects, doing 6 OAuth dances is stupid. Proposal:

- **User-level credential vault**: GitHub token, Modal key, HuggingFace key stored once per user.
- **Per-project grant**: each project explicitly *grants* itself access to a credential. Revoking a credential from a project doesn't revoke it from others.
- **UX**: when adding GitHub to a new project, if a user-level token exists, one-click "use my existing GitHub." If not, OAuth once, auto-saved to user vault.

This is the right pragma. "Project-first" is about mental model and permission scope, not about forcing users to re-auth everywhere.

### 3.5 What "lab" means now

"What lab is it" is just metadata on the project. Free-text or an optional tag. The agent uses it for context ("you mentioned Chen Lab's usual protocol is..."). It is **not**:

- A container the project lives inside.
- A permissions boundary.
- A billing unit.
- Anything that affects routing.

If a user runs 5 projects at Chen Lab, that's 5 projects tagged "Chen Lab." The tag helps the agent connect dots but doesn't structure navigation.

### 3.6 The data-model migration, roughly

Not a design detail but worth acknowledging because the code is workspace-deep:

- `experiments.workspace_id` → `experiments.owner_user_id`
- `workspace_members` → `project_members`
- `workspace_invites` → `project_invites`
- `experiment_runs.workspace_id` → drop (can join through project)
- `agent_sessions.workspace_id` → drop
- `agent_memories.workspace_id` → drop
- `tool_connections` → either drop (legacy) or re-scope to user
- New: `user_credentials` table for the shared vault (GitHub PAT, Modal key, etc.)
- `project_integrations.workspace_id` → drop

Bootstrap logic (`bootstrapWorkspaceForUser`) → delete. Replace with "no-op on signup; first project is the first real action."

This is a week or two of schema + route + UI refactor, not a one-day change.

---

## Part 4: Ideas for the flow (revised for project-first)

Ten directions, updated for the new model. Each has a one-sentence pitch, what problem it solves, and a sketch.

### Idea 1 — Conversational project creation (already described in §3.2)

The keystone. Project creation is a 90-second chat that produces a fully-shaped project. Replaces every form-based onboarding screen that exists today.

Why it's big: it's the user's first impression of the agent. If the agent can shape a project from conversation, the user immediately believes it can do the harder agentic work.

### Idea 2 — The "master session" as a permanent chat

Every project has one always-on agent chat at its root. Not a modal, not a tab — the canonical way you interact with the project. Sub-sessions (for autonomous work) branch off it like Slack threads.

```
Project page layout:
  ┌─────────────────────────────────────────────────────┐
  │ Glucose biosensor characterization    [memory: 47]  │
  │ Chen Lab · 3 collaborators · $12/$50 this week      │
  ├────────────────────────────┬────────────────────────┤
  │  WORKSPACE                 │   🧠 AGENT              │
  │  ──────────                │   ──────                │
  │  Sections ▼                │   ┌──────────────────┐ │
  │   · Protocol               │   │ Last 3 days:     │ │
  │   · Sequencing runs        │   │ • Synthesized    │ │
  │   · Plate reader           │   │   run 14 result  │ │
  │   · Analysis code          │   │ • Flagged        │ │
  │   · Findings               │   │   anomaly in 13  │ │
  │                            │   │                  │ │
  │  [Drop files to log run]   │   │ [type here...]   │ │
  │                            │   └──────────────────┘ │
  │  Recent runs:              │                        │
  │   Run 14 ✓ analyzed        │   [spawn sub-session] │
  │   Run 13 ⚠ anomaly         │                        │
  └────────────────────────────┴────────────────────────┘
```

DB change: `agent_sessions` gains `is_master bool` and `parent_session_id`. One master per project, many children.

### Idea 3 — Sections are agent outputs, not user configuration

Users never manually create a section. The agent proposes them inline in the master session and creates them with one click.

```
Agent: "You've logged 12 plate reader runs with OD600.
        Want me to add a 'Growth curves' section that auto-plots
        these and flags outliers?"
       [ Yes, add it ]   [ No ]   [ Customize... ]
```

Sections become a *medium* the agent uses to organize output. Running a training job? New "Checkpoints" section with artifacts. Writing a lit review? New "Literature" section. The user never learns the word "section" — they just see their project getting more organized.

### Idea 4 — The autonomy dial

Every agent task has one control: Advise / Suggest / Do. Dial is set at project creation, overridable per task.

```
  Autonomy:  [ Advise  Suggest  Do  ]
             ──────────────○─────────

  ● Do:
    Agent runs up to 20 experiments.
    Checks in on major decisions.
    ☑ Stop if cost > $50
    ☑ Page me if error rate > 10%
```

Existing `max_iterations` and `approval_status` already support this — just surfacing it as a single visible control.

### Idea 5 — Instruments as first-class project objects

Inside a project, instruments are visible objects with live status. Each one streams into runs and the agent can address it directly.

```
Project sidebar:
  SECTIONS
    · Protocol
    · Sequencing runs
    · Plate reader data
    · Analysis code
    · Findings

  INSTRUMENTS  (2 connected, 1 offline)
    · 🟢 MiSeq #A1
    · 🟢 Plate reader (Synergy)
    · 🔴 HPLC #2 — not seen in 3d
    · + Connect instrument

  COMPUTE
    · 🟢 Modal — T4 available
    · 🟢 Vercel Sandbox

  CODE
    · 🟢 GitHub: lab/biosensor-analysis
```

Note: instrument connections are project-scoped, but *credentials* live in the user vault (see §3.4). Adding the same GitHub repo to a new project is one click.

### Idea 6 — The memory timeline

Per-project timeline of everything the agent remembers. Scrub back in time.

```
Apr 23 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  10:14  🧪 Run 14 logged — sensor v3.1
  10:42  🔍 Analysis: 23% improvement over v3.0
  11:15  💡 Finding: linker length matters more (importance 8)

Apr 22 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  14:20  🧪 Run 13 ⚠ anomaly — contamination?
  14:35  📝 Decision: redo with sterile buffer
```

Clicking any entry pulls it into the master session context.

### Idea 7 — Proactive synthesis, not just reactive chat

Background "thinker" produces unprompted insights per project — weekly synthesis, anomaly flags, literature matches — delivered to a per-project or per-user inbox.

```
🔬 Weekly synthesis — Glucose biosensor
   "Across 14 runs, linker GGGGS₃ variants outperformed
    GGGGS₅ by 18–23%. Recommend optimizing adjacent
    charge residues next."
   [Read full] [Spawn follow-up experiment]

⚠ Anomaly — Run 13
   "4σ deviation in well C7. Matches contamination
    pattern from Feb 3 runs in this project."
   [Look at the data] [Dismiss]
```

Cron infrastructure (`api/cron/poll-jobs`) already exists — extend with a weekly-synthesis cron.

### Idea 8 — The experiment as a single scrollable page

Drop the "log a run" form. An experiment is one scrollable document: protocol → raw data → analysis → discussion. All editable, all agent-accessible, one shareable URL.

```
Run #14 — Sensor v3.1 characterization
══════════════════════════════════════
PROTOCOL                          [edit]
  1. Prepare sensor v3.1 (linker GGGGS₃)
  2. Dilute analyte 10⁻⁶ to 10⁻¹⁰ M
  3. Measure OD600 at 37°C for 4h

RAW DATA                      [+ add file]
  📎 miseq-output-20260423.fastq.gz
  📎 od600-readings.csv ← plotted
  [growth curves plot inline]

AGENT ANALYSIS                 [re-run]
  "Sensitivity improved 23% vs run 12.
   Response curve shows earlier saturation."
  💡 Stored as finding (importance 7)

DISCUSSION                        [edit]
  [user notes + inline agent comments]
══════════════════════════════════════
[Fork] [Share with collaborator] [Add to report]
```

### Idea 9 — Forkable experiments

"Like run 12 but with X changed" — make that a primitive. Fork a run, swap variables, optionally let the agent design the sweep.

```
Fork Run #14
  Linker:   GGGGS₃  →  [       ]
  Charge:   +2      →  [       ]
  pH:       7.4     →  [       ]

  Or: [ Let agent design the sweep ]
      ○ Single variant
      ● Sweep 5 variants
      ○ Full factorial
```

DB: `experiment_runs.parent_run_id` → lineage view.

### Idea 10 — The research report as living output

Every project has one auto-generated report tab — abstract → methods → results → discussion — continuously updated as work happens. Export as PDF/Overleaf/Markdown anytime.

```
Project > Report

ABSTRACT  [agent-drafted, editable]
  We engineered a family of biosensor variants...
  [✏ edit]  [💬 explain]  [🔄 re-draft]

METHODS
  [auto-pulled from run protocols, 14 runs]

RESULTS
  [auto-generated combined figure]

DISCUSSION
  [agent summary + user edits]

[Export: PDF / Overleaf / Markdown]
```

Lock sections to freeze the agent out. Inject voice inline. When you're ready to submit, it's 80% done.

---

## Part 5: A north-star flow, end-to-end

```
1. LANDING
   → Email signup. No captcha theater, no email verification gate.
   → Lands on /projects (empty).

2. FIRST PROJECT = ONBOARDING
   → "New project" → 90-second conversational intake.
   → Agent shapes project: name, lab tag, sections, integrations,
     initial research plan, autonomy default.
   → Optional integrations queue OAuth in background.

3. PROJECT HOME (master session + sections sidebar)
   → Always-on agent chat pre-loaded with context from intake.
   → Drop a file to log a run; agent extracts variables and
     suggests a log entry.

4. INVITING
   → "Invite" button inside project → email → role.
   → Collaborator lands directly in the project, no workspace step.

5. FIRST AUTONOMOUS WORK
   → "Optimize this sensor" → autonomy dial already set to 'Do'.
   → Agent plans, spawns sub-tasks on GPUs, synthesizes, reports.
   → Budget enforced; user interrupts anytime.

6. ONGOING
   → Weekly synthesis in inbox.
   → Anomalies flagged proactively.
   → Report tab stays 80% written.

7. SHIP
   → Export report, share run URL with collaborator, publish.

8. NEXT PROJECT
   → "New project" from /projects.
   → Same 90-second intake.
   → Existing GitHub / Modal / HuggingFace credentials auto-offered.
   → Optional: "similar to my previous project?" — clones sections
     and integration set, starts with a fresh memory.
```

The user never:
- Thinks about workspaces.
- Fills out a 7-question form.
- Figures out what a section is.
- Decides between vercel-sandbox and modal.
- Re-authenticates GitHub for each project.
- Wonders where their files went.

---

## Part 6: What to build first (my opinion)

Given the project-first pivot, sequencing matters a lot. Here's what I'd do in order.

**Phase 0 — Foundation (1-2 weeks)**
1. **Schema migration**: drop workspace tables, add `project_members`, `project_invites`, `user_credentials`. Migrate all `workspace_id` FKs. This unblocks everything else and must land first.
2. **Wire memory into the agent loop** (§1.3 rough edge #4). Two lines of code, multiplies every future feature.

**Phase 1 — The project-first experience (2-3 weeks)**
3. **Conversational project creation** (Idea 1). Replaces the current form + global onboarding. The agent does the shaping — sections, integration queue, research plan — in one chat.
4. **Master-session model** (Idea 2). One always-on chat per project, sub-sessions thread off it.
5. **Section-as-agent-output** (Idea 3). Sections no longer need a manual CRUD UI — the agent proposes and creates them.

**Phase 2 — Autonomy and polish (2-3 weeks)**
6. **Autonomy dial** (Idea 4). Project-level default + per-task override. Budget guardrails.
7. **Scrollable experiment page** (Idea 8). Retires the "log a run" form.
8. **User-credential vault** (§3.4). Cross-project integration reuse without re-OAuth.

**Phase 3 — Compounding value (ongoing)**
9. Proactive synthesis (Idea 7), memory timeline (Idea 6), forkable runs (Idea 9), living report (Idea 10), instruments-as-objects (Idea 5).

Phase 0 is non-negotiable sequencing — everything after depends on the schema being clean.

---

## Part 7: Open questions

Things I don't have a strong opinion on and would want to decide with you:

- **Pricing and the autonomy dial.** If "Do" mode burns $50 in GPU, does the user buy credits, is it project-billed to an owner, does the agent decline above threshold? "Agent tries cheaper model, warns, resumes" is subtle UX.
- **Multi-user master session.** Two collaborators in the same project — one shared agent conversation (Slack-channel model) or one per user (personal-assistant model)? Slack-channel is probably right because research is a shared artifact, but it has real complexity (who approved that step?).
- **Cross-project memory.** Selling point is "agent remembers everything." But project-first memory means each project's agent is a fresh mind. Does the user want a project-spanning "my research" memory? If so, opt-in only — leaking findings from private project A into shared project B is a privacy failure.
- **How opinionated about section types.** Agent-generates-sections is elegant but risks chaos. Do we constrain the agent to a canonical set of section types (Protocol, Data, Analysis, Literature, Findings, Report) or let it invent any?
- **ML vs wet lab scope.** Code assumes a lot of ML workflow (GPUs, training, checkpoints). A pharma wet lab might use none of it. Do we ship with separate "ML project" and "wet lab project" starter templates, or one flexible default that the agent adapts?
- **"Lab" as a tag vs a weak group.** I've proposed lab = free-text tag. But two users at "Chen Lab" probably do want to see each other's projects, share protocols, etc. Is there room for lab-as-a-soft-grouping later, or does that re-introduce the workspace concept through the back door?
- **Guest/viewer access.** A PI might want to share a project read-only with a reviewer or funder. Is that a role (viewer) or a separate "shareable link" primitive? Shareable link is simpler and reviewer-friendly.
- **What does "first login, no project yet" look like?** Empty `/projects` + big "Create your first project" button, or auto-launch the create-project chat? Probably auto-launch, but with skip option.

---

*End of brainstorm. Biggest open call: how aggressive to be on Phase 0 — the schema migration is real work, but every day we leave workspaces in place, we're designing around them.*
