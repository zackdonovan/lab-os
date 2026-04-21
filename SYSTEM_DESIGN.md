# Labframe — System Design

## Overview

Labframe is an AI-native research workspace. Each **project** is a persistent workspace with typed sections, chronological logs, and an AI assistant that has full project context. Labs can range from wet-lab biology to robotics/ML — the system adapts to the domain at project creation time via typed sections and an activity label.

---

## Data Model

### Workspaces (`workspaces`)
```
id               uuid (PK)
name             text
slug             text
domain           text
metadata         jsonb
  .config
    .context     text   — free-text lab description used as AI context
  .onboarding_complete  boolean
```

### Projects (`experiments` table — "projects" in the UI)
```
id               uuid (PK)
workspace_id     uuid (FK → workspaces)
name             text
experiment_type  text
status           "active" | "archived"
metadata         jsonb
  .source        "blank" | "ai-generated" | "prior-project" | "lab-template"
  .activityLabel "run" | "experiment" | "trial" | "session" | "test"
  .intake        { goal, systemSample, stage, constraints, priorAttempts, success }
  .sections      ProjectSectionRecord[]
```

### Project Sessions (`project_sessions`)
```
id               uuid (PK)
workspace_id     uuid (FK → workspaces)
project_id       uuid (FK → experiments)
title            text
session_type     text
transcript       jsonb   — Array<{ role: "assistant"|"user"; content: string }>
summary          text
status           "active" | "complete"
created_by       uuid (FK → auth.users)
created_at       timestamptz
updated_at       timestamptz
```

### Workspace Members (`workspace_members`)
```
id               uuid (PK)
workspace_id     uuid (FK)
user_id          uuid (FK → auth.users)
role             "owner" | "member"
```

---

## Section Types

Each project section has a `sectionType` that determines its UI and purpose. The AI chooses 3–5 section types at project creation time based on intake answers.

| Type        | Description                                          | UI                                     |
|-------------|------------------------------------------------------|----------------------------------------|
| `objective` | Goals, success criteria, constraints                 | Prominent summary card                 |
| `data-log`  | Chronological log of experiments/runs                | Timestamped entry list + Log entry     |
| `analysis`  | AI analysis workspace                                | "Analyze with AI" CTA → opens chat     |
| `protocol`  | Step-by-step SOP or procedure                        | Numbered steps list                    |
| `corpus`    | Dataset/file management (robotics, genomics, ML)     | Dataset list + Add dataset             |
| `results`   | Key metrics, outcomes, conclusions                   | Summary + items card                   |
| `notes`     | Free-form notes and observations                     | Editable text card                     |
| `timeline`  | Milestones and checkpoints                           | Milestone list with status icons       |
| `literature`| Papers, references, reading list                     | Citation list                          |

**Domain heuristics (AI selection):**
- Robotics / ML: `corpus` + `analysis` + `objective` + `results`
- Wet-lab biology: `protocol` + `data-log` + `objective` + `results`
- Data analysis: `corpus` + `analysis` + `objective` + `results`
- qPCR / molecular: `protocol` + `data-log` + `objective` + `results`

### Section Schema

```typescript
type ProjectSectionRecord = {
  id: string;
  title: string;
  sectionType?: SectionType;
  summary: string;
  items: string[];
  entries?: DataEntry[];   // data-log and corpus sections
};

type DataEntry = {
  id: string;
  ts: string;     // display timestamp
  text: string;
  tags?: string[];
};
```

Entries are stored inline in the section JSONB — no separate table needed.

---

## Activity Label

Each project has an `activityLabel` ("run", "experiment", "trial", "session", "test") determined by the AI from intake answers. This label is used throughout the UI:
- "Log run" vs "Log experiment"
- "Analyze runs" vs "Analyze experiments"
- Session history labels and placeholders

---

## Key Flows

### 1. Workspace Setup
1. User creates workspace (personal or lab type)
2. Free-text "lab context" textarea → saved as `metadata.config.context`
3. AI uses this context string as background knowledge for all project + session generation

### 2. Project Creation (AI-generated path)
1. 6 intake questions answered in a chat interface (goal, system/sample, stage, constraints, prior attempts, success definition)
2. `POST /api/projects/generate` → `generateProjectWorkspace()` in `ai.ts`
3. AI returns: `name` (short specific title), `experimentType`, `activityLabel`, 3–5 typed `sections`
4. User previews and edits section cards
5. `POST /api/projects` → saves to `experiments` with full metadata

### 3. Project Workspace
- Sections rendered per `sectionType` — each type has distinct UI
- **data-log**: timestamped entry form, entries stored in `section.entries[]`
- **corpus**: dataset list, entries stored in `section.entries[]`
- **analysis**: "Analyze with AI" CTA opens chat pre-loaded with section context
- **Primary CTA**: "Analyze [activityLabel]s" for data-heavy projects, "Ask AI" otherwise
- Session history in sidebar (right column)

### 4. AI Chat Session
1. User opens chat via primary CTA or session item in sidebar
2. Full project context injected: name, type, activityLabel, all sections + entries
3. `POST /api/projects/[id]/sessions` → `generateSessionMessage()` in `ai.ts`
4. Transcript persisted in `project_sessions.transcript`
5. Session appears in sidebar with type badge + title

### 5. Project Reconfiguration
1. "Reconfigure" button in project header opens a full-screen overlay
2. Intake questions shown, pre-filled with existing `metadata.intake` answers
3. User modifies answers → `POST /api/projects/generate`
4. New sections shown in preview cards
5. "Accept and replace sections" → `PATCH /api/projects/[id]` with new sections + intake

---

## API Surface

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/workspaces` | Create workspace |
| PATCH | `/api/workspaces/[id]` | Update workspace config |
| POST | `/api/projects` | Create project |
| GET | `/api/projects` | List workspace projects |
| PATCH | `/api/projects/[id]` | Update sections, activityLabel, intake |
| POST | `/api/projects/generate` | AI-generate project structure from intake |
| GET | `/api/projects/[id]/sessions` | List sessions for project |
| POST | `/api/projects/[id]/sessions` | Send message, persist session transcript |
| POST | `/api/invites/accept` | Accept workspace invite by token |

---

## AI Functions (`lib/labframe/ai.ts`)

| Function | Input | Output |
|----------|-------|--------|
| `generateProjectWorkspace` | 6 intake fields | `{ project: { name, experimentType, activityLabel, sections[], nextSteps } }` |
| `generateSessionMessage` | projectContext, transcript, userMessage | `{ reply: string }` |
| `generateOnboardingResponse` | transcript | `{ assistantMessage, playbook, ... }` |
| `generateCrossRunAnalysis` | runs[], question | `{ summary, recommendations }` |

All functions degrade gracefully to heuristic fallbacks when `OPENAI_API_KEY` is not set.

---

## Theme System

- Default: dark (`--bg: #111111`, CSS custom properties on `:root`)
- Light mode: `[data-theme="light"]` overrides on `html` element
- Toggle stored in `localStorage('theme')`
- Flash-prevention inline script in root `layout.tsx` reads localStorage before first paint

---

## Route Structure

```
web/app/
  (product)/                  — Sidebar layout (workspace nav + theme toggle)
    app/page.tsx              — /app — projects list
    app/projects/new/         — /app/projects/new — project creation wizard
    settings/page.tsx         — /settings — workspace config
  app/projects/[id]/          — /app/projects/[id] — STANDALONE (no sidebar)
  workspace/new/              — /workspace/new — workspace setup
  sign-in/                    — /sign-in — auth
  account/password/           — /account/password — password reset
```

The project detail page is intentionally outside the `(product)` route group — it renders full-screen with only the project name as the primary heading.

---

## Why sections-as-JSONB

Each project type needs a different section structure (qPCR vs robotics vs cell biology). Encoding this in relational tables would require either a rigid enum or per-type tables. JSONB sections let the AI decide structure freely, users reshape it, and we read/write with one column. When a section pattern stabilizes, it can become a named template.

The `sectionType` field is a UI hint stored in the same JSONB — it controls rendering without requiring a schema change per new type.
