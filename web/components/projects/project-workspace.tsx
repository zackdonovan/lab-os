"use client";

import { useState, useEffect, useTransition } from "react";
import Link from "next/link";

import { ThemeToggle } from "@/components/ui/theme-toggle";
import { ProjectTabBar } from "@/components/projects/project-tab-bar";
import { GithubPanel } from "@/components/projects/github-panel";
import { MasterChat } from "@/components/projects/master-chat";
import type { MemoryRecord, MemoryType, ProjectAutonomy } from "@/lib/labframe/types";

const AGENDA_TEMPLATE = `# Research Agenda

## Goal
What are you trying to achieve?

## Hypotheses
- Hypothesis 1
- Hypothesis 2

## Things to Try
- [ ] Experiment idea 1
- [ ] Experiment idea 2

## Experiments Log
| Run | Config | Result | Notes |
|-----|--------|--------|-------|
|     |        |        |       |

## Key Findings
What have you learned so far?

## Next Steps
What should the agent try next?
`;

const MEMORY_TYPE_LABELS: Record<MemoryType, string> = {
  experiment_result: "Experiment Result",
  error_fix: "Error Fix",
  code_snippet: "Code Snippet",
  finding: "Finding",
  model_checkpoint: "Model Checkpoint",
  dataset_info: "Dataset Info",
};

const MEMORY_TYPE_COLORS: Record<MemoryType, string> = {
  experiment_result: "#2bbfd4",
  error_fix: "#e86d6d",
  code_snippet: "#9b6de8",
  finding: "#4a9970",
  model_checkpoint: "#d4921e",
  dataset_info: "#4f7cff",
};

type WorkspaceSection = "master" | "agenda" | "integrations" | "data";

type ProjectWorkspaceProps = {
  projectId: string;
  name: string;
  experimentType: string;
  labTag?: string | null;
  autonomy?: ProjectAutonomy;
  researchAgendaMd?: string;
};

export function ProjectWorkspace({
  projectId,
  name,
  experimentType,
  labTag = null,
  autonomy: initialAutonomy = "do",
  researchAgendaMd: initialAgenda = "",
}: ProjectWorkspaceProps) {
  const [section, setSection] = useState<WorkspaceSection>("master");
  const [agendaMd, setAgendaMd] = useState(initialAgenda || AGENDA_TEMPLATE);
  const [savedAgenda, setSavedAgenda] = useState(initialAgenda || AGENDA_TEMPLATE);
  const [saving, startSaving] = useTransition();
  const [autonomy, setAutonomy] = useState<ProjectAutonomy>(initialAutonomy);

  const [memories, setMemories] = useState<MemoryRecord[] | null>(null);
  const [loadingMemories, setLoadingMemories] = useState(false);
  const [memoryFilter, setMemoryFilter] = useState<MemoryType | "all">("all");
  const [memorySearch, setMemorySearch] = useState("");

  const isDirty = agendaMd !== savedAgenda;

  function saveAgenda() {
    startSaving(async () => {
      await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ researchAgendaMd: agendaMd }),
      });
      setSavedAgenda(agendaMd);
    });
  }

  async function updateAutonomy(next: ProjectAutonomy) {
    setAutonomy(next);
    await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ autonomy: next }),
    });
  }

  async function loadMemories(type?: MemoryType | "all", query?: string) {
    setLoadingMemories(true);
    const params = new URLSearchParams({ limit: "100" });
    if (type && type !== "all") params.set("type", type);
    if (query?.trim()) params.set("q", query.trim());
    const res = await fetch(`/api/projects/${projectId}/memories?${params}`);
    if (res.ok) {
      const { memories: m } = (await res.json()) as { memories: MemoryRecord[] };
      setMemories(m ?? []);
    }
    setLoadingMemories(false);
  }

  function switchToData() {
    setSection("data");
    if (memories === null) loadMemories();
  }

  useEffect(() => {
    if (section !== "data") return;
    loadMemories(memoryFilter, memorySearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memoryFilter]);

  const importanceDots = (n: number) =>
    Array.from({ length: 5 }, (_, i) => (
      <span key={i} className={`mem-dot${i < n ? " mem-dot-filled" : ""}`} />
    ));

  return (
    <div className="pw-shell">
      <div className="pw-header">
        <div>
          <Link href="/app" className="pw-back">← Projects</Link>
          <h1 className="pw-title">{name}</h1>
          {experimentType && experimentType !== "general" && (
            <span className="pw-type-badge">{experimentType}</span>
          )}
          {labTag && <span className="pw-type-badge">{labTag}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <AutonomyDialCompact value={autonomy} onChange={updateAutonomy} />
          <ThemeToggle />
        </div>
      </div>

      <ProjectTabBar projectId={projectId} />

      <div className="ws-section-nav">
        <button
          className={`ws-section-btn${section === "master" ? " ws-section-btn-active" : ""}`}
          onClick={() => setSection("master")}
        >
          Chat
        </button>
        <button
          className={`ws-section-btn${section === "agenda" ? " ws-section-btn-active" : ""}`}
          onClick={() => setSection("agenda")}
        >
          Research Agenda
        </button>
        <button
          className={`ws-section-btn${section === "integrations" ? " ws-section-btn-active" : ""}`}
          onClick={() => setSection("integrations")}
        >
          Integrations
        </button>
        <button
          className={`ws-section-btn${section === "data" ? " ws-section-btn-active" : ""}`}
          onClick={switchToData}
        >
          Data from Experiments
        </button>
      </div>

      <div className="ws-body">
        {section === "master" && <MasterChat projectId={projectId} />}

        {section === "agenda" && (
          <div className="ws-agenda">
            <div className="ws-agenda-toolbar">
              <span className="ws-agenda-hint">
                This is your master research document — write your goals, hypotheses, and findings here.
                The AI orchestrator reads this on every tick and proposes updates as experiments complete.
              </span>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                {isDirty && <span className="ws-dirty-badge">Unsaved</span>}
                <button
                  className="primary-button"
                  style={{ fontSize: "0.82rem", padding: "7px 16px" }}
                  onClick={saveAgenda}
                  disabled={saving || !isDirty}
                >
                  {saving ? "Saving…" : "Save"}
                </button>
                <Link
                  href={`/app/projects/${projectId}/agent`}
                  className="secondary-button"
                  style={{ fontSize: "0.82rem", padding: "7px 16px", textDecoration: "none" }}
                >
                  Run Experiments →
                </Link>
              </div>
            </div>
            <textarea
              className="ws-agenda-editor"
              value={agendaMd}
              onChange={(e) => setAgendaMd(e.target.value)}
              placeholder={AGENDA_TEMPLATE}
              spellCheck={false}
            />
          </div>
        )}

        {section === "integrations" && (
          <div className="ws-integrations">
            <div className="ws-integrations-header">
              <h2 className="ws-section-title">Integrations</h2>
              <p className="ws-section-desc">
                Connect execution backends to run experiments. Configure integrations in the Research Agent tab.
              </p>
            </div>

            <div className="ws-int-cards">
              <div className="ws-int-card">
                <div className="ws-int-card-header">
                  <span className="ws-int-icon">⚡</span>
                  <div>
                    <strong>Vercel Sandbox</strong>
                    <span className="ws-int-badge ws-int-badge-ready">Ready</span>
                  </div>
                </div>
                <p className="ws-int-desc">Fast CPU execution for data prep, analysis, and lightweight training.</p>
                <div className="ws-int-meta">
                  <span>CPU · Ephemeral · ~2s startup</span>
                </div>
              </div>

              <div className="ws-int-card">
                <div className="ws-int-card-header">
                  <span className="ws-int-icon">🚀</span>
                  <div>
                    <strong>Modal GPU</strong>
                    <span className="ws-int-badge ws-int-badge-gpu">T4 / A100</span>
                  </div>
                </div>
                <p className="ws-int-desc">Long-horizon GPU training on Modal. Set <code>MODAL_SUBMIT_URL</code> and <code>MODAL_POLL_URL</code> to enable.</p>
                <div className="ws-int-meta">
                  <span>GPU · Persistent jobs · Async polling</span>
                </div>
              </div>
            </div>

            <div className="ws-int-cta">
              <Link
                href={`/app/projects/${projectId}/agent`}
                className="primary-button"
                style={{ textDecoration: "none" }}
              >
                Open Research Agent →
              </Link>
              <p className="ws-int-cta-hint">Select your integration when starting a new agent session.</p>
            </div>

            <GithubPanel projectId={projectId} />
          </div>
        )}

        {section === "data" && (
          <div className="ws-data">
            <div className="ws-data-toolbar">
              <h2 className="ws-section-title" style={{ margin: 0 }}>Data from Experiments</h2>
              <div style={{ display: "flex", gap: "8px" }}>
                <select
                  className="as-select"
                  value={memoryFilter}
                  onChange={(e) => setMemoryFilter(e.target.value as MemoryType | "all")}
                >
                  <option value="all">All types</option>
                  <option value="experiment_result">Experiment Results</option>
                  <option value="finding">Findings</option>
                  <option value="model_checkpoint">Model Checkpoints</option>
                  <option value="error_fix">Error Fixes</option>
                  <option value="code_snippet">Code Snippets</option>
                  <option value="dataset_info">Dataset Info</option>
                </select>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadMemories(memoryFilter, memorySearch);
                  }}
                  style={{ display: "flex", gap: "6px" }}
                >
                  <input
                    className="as-input"
                    style={{ width: "200px" }}
                    placeholder="Search…"
                    value={memorySearch}
                    onChange={(e) => setMemorySearch(e.target.value)}
                  />
                  <button className="secondary-button" type="submit" style={{ fontSize: "0.82rem" }}>
                    Search
                  </button>
                </form>
              </div>
            </div>

            {loadingMemories && <p className="ws-data-empty">Loading…</p>}
            {!loadingMemories && memories !== null && memories.length === 0 && (
              <p className="ws-data-empty">No experiment data yet. Run some agent sessions to populate this.</p>
            )}
            {!loadingMemories && memories && memories.length > 0 && (
              <div className="ws-mem-grid">
                {memories.map((mem) => (
                  <div key={mem.id} className="ws-mem-card">
                    <div className="ws-mem-header">
                      <span
                        className="ws-mem-type"
                        style={{ color: MEMORY_TYPE_COLORS[mem.type] ?? "var(--muted)" }}
                      >
                        {MEMORY_TYPE_LABELS[mem.type] ?? mem.type}
                      </span>
                      <span className="ws-mem-importance">{importanceDots(mem.importance ?? 3)}</span>
                    </div>
                    <strong className="ws-mem-title">{mem.title}</strong>
                    {mem.content && (
                      <p className="ws-mem-content">
                        {mem.content.slice(0, 200)}
                        {mem.content.length > 200 ? "…" : ""}
                      </p>
                    )}
                    {mem.tags && mem.tags.length > 0 && (
                      <div className="ws-mem-tags">
                        {mem.tags.map((t) => (
                          <span key={t} className="ws-mem-tag">
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                    <span className="ws-mem-date">{new Date(mem.createdAt).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function AutonomyDialCompact({
  value,
  onChange,
}: {
  value: ProjectAutonomy;
  onChange: (v: ProjectAutonomy) => void;
}) {
  const options: ProjectAutonomy[] = ["advise", "suggest", "do"];
  const labels: Record<ProjectAutonomy, string> = {
    advise: "Advise",
    suggest: "Suggest",
    do: "Do",
  };
  return (
    <div className="autonomy-dial autonomy-dial-sm" title="Autonomy: how hands-on the agent is by default">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          className={`autonomy-opt${value === opt ? " autonomy-opt-active" : ""}`}
          onClick={() => onChange(opt)}
        >
          <strong>{labels[opt]}</strong>
        </button>
      ))}
    </div>
  );
}
