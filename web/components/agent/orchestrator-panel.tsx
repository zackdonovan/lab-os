"use client";

import { useState, useEffect, useCallback } from "react";
import type { ResearchQuestion } from "@/lib/labframe/types";

type OrchestratorPanelProps = {
  projectId: string;
};

type OrchestratorStub = {
  id: string;
  title: string;
  status: string;
  research_agenda: string;
  research_questions: ResearchQuestion[];
  synthesis: string;
  plan_md: string | null;
  config: Record<string, unknown>;
  created_at: string;
};

type WaveProposal = {
  question_id: string;
  goal: string;
  inputs?: Record<string, unknown>;
  max_iterations: number;
};

type LiveSubAgent = {
  sessionId: string;
  questionId: string;
  question: string;
  status: string;
  role?: string;
  integration?: string;
  latestStep: string | null;
  latestStdout: string | null;
};

function statusLabel(status: string) {
  const map: Record<string, string> = {
    planning: "Planning…",
    awaiting_decomposition_approval: "Awaiting plan approval",
    awaiting_spawn_approval: "Awaiting wave approval",
    running: "Running",
    paused: "Paused",
    complete: "Complete",
    error: "Error",
  };
  return map[status] ?? status;
}

// Compute the "wave depth" (longest dependency chain) for DAG layout
function computeWaves(questions: ResearchQuestion[]): ResearchQuestion[][] {
  const depth = new Map<string, number>();
  function d(q: ResearchQuestion): number {
    if (depth.has(q.id)) return depth.get(q.id)!;
    const deps = q.dependsOn ?? [];
    if (deps.length === 0) { depth.set(q.id, 0); return 0; }
    const maxDep = Math.max(...deps.map(id => {
      const dep = questions.find(qq => qq.id === id);
      return dep ? d(dep) : 0;
    }));
    const depthVal = maxDep + 1;
    depth.set(q.id, depthVal);
    return depthVal;
  }
  questions.forEach(d);
  const maxDepth = Math.max(0, ...Array.from(depth.values()));
  const waves: ResearchQuestion[][] = Array.from({ length: maxDepth + 1 }, () => []);
  questions.forEach(q => waves[depth.get(q.id) ?? 0].push(q));
  return waves;
}

function questionIcon(status: string) {
  if (status === "complete") return "✓";
  if (status === "running") return "▶";
  if (status === "skipped") return "−";
  return "○";
}

export function OrchestratorPanel({ projectId }: OrchestratorPanelProps) {
  const [orchestrators, setOrchestrators] = useState<OrchestratorStub[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [active, setActive] = useState<OrchestratorStub | null>(null);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [agenda, setAgenda] = useState("");
  const [agendaTitle, setAgendaTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [approving, setApproving] = useState(false);

  // Plan editor
  const [planMd, setPlanMd] = useState("");
  const [planDirty, setPlanDirty] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);

  // Live logs for all running sub-agents
  const [liveSubAgents, setLiveSubAgents] = useState<LiveSubAgent[]>([]);

  const fetchDetail = useCallback(async (id: string) => {
    const res = await fetch(`/api/projects/${projectId}/orchestrator/${id}`);
    if (!res.ok) return;
    const { orchestrator } = (await res.json()) as { orchestrator: OrchestratorStub };
    setActive(orchestrator);
    setOrchestrators(prev => prev.map(o => o.id === id ? { ...o, status: orchestrator.status } : o));
  }, [projectId]);

  useEffect(() => {
    setPlanMd(active?.plan_md ?? "");
    setPlanDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  // Orchestrator polling
  useEffect(() => {
    if (!activeId || !active) return;
    if (["complete", "error", "paused"].includes(active.status)) return;
    const interval = setInterval(() => fetchDetail(activeId), 3500);
    return () => clearInterval(interval);
  }, [activeId, active?.status, fetchDetail, active]);

  // Live log polling for ALL running sub-agents in parallel
  const runningQuestions = active?.research_questions?.filter(q => q.status === "running" && q.sessionId) ?? [];
  const runningKey = runningQuestions.map(q => q.sessionId).join(",");

  useEffect(() => {
    if (runningQuestions.length === 0) {
      setLiveSubAgents([]);
      return;
    }
    let cancelled = false;
    async function pollAll() {
      const results = await Promise.all(runningQuestions.map(async q => {
        const res = await fetch(`/api/projects/${projectId}/agent/${q.sessionId}`);
        if (!res.ok) return null;
        const { session } = (await res.json()) as { session: Record<string, unknown> };
        const steps = (session.steps as Record<string, unknown>[] ?? []);
        const last = steps[steps.length - 1];
        return {
          sessionId: q.sessionId!,
          questionId: q.id,
          question: q.question,
          status: session.status as string,
          role: q.role,
          integration: q.integration,
          latestStep: last ? `${last.type as string}${last.title ? ` — ${last.title as string}` : ""}` : null,
          latestStdout: (last?.sandbox_result as { stdout?: string } | null)?.stdout ?? null,
        } as LiveSubAgent;
      }));
      if (cancelled) return;
      setLiveSubAgents(results.filter((r): r is LiveSubAgent => r !== null));
    }
    pollAll();
    const i = setInterval(pollAll, 3000);
    return () => { cancelled = true; clearInterval(i); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runningKey, projectId]);

  useEffect(() => {
    async function load() {
      const res = await fetch(`/api/projects/${projectId}/orchestrator`);
      if (res.ok) {
        const { orchestrators: list } = (await res.json()) as { orchestrators: OrchestratorStub[] };
        setOrchestrators(list ?? []);
        if (list?.length > 0) {
          setActiveId(list[0].id);
          await fetchDetail(list[0].id);
        }
      }
      setLoading(false);
    }
    load();
  }, [projectId, fetchDetail]);

  async function createAgenda() {
    if (!agenda.trim()) return;
    setCreating(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/orchestrator`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: agendaTitle || agenda.slice(0, 80), researchAgenda: agenda }),
      });
      if (!res.ok) return;
      const { id } = (await res.json()) as { id: string };
      const detailRes = await fetch(`/api/projects/${projectId}/orchestrator/${id}`);
      const { orchestrator } = (await detailRes.json()) as { orchestrator: OrchestratorStub };
      setOrchestrators(prev => [orchestrator, ...prev]);
      setActiveId(id);
      setActive(orchestrator);
      setAgenda("");
      setAgendaTitle("");
      setShowForm(false);
    } finally {
      setCreating(false);
    }
  }

  async function approveDecomposition() {
    if (!activeId) return;
    setApproving(true);
    try {
      await fetch(`/api/projects/${projectId}/orchestrator/${activeId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "decomposition" }),
      });
      setTimeout(() => fetchDetail(activeId), 1500);
    } finally {
      setApproving(false);
    }
  }

  async function approveWave(subset?: string[]) {
    if (!activeId) return;
    setApproving(true);
    try {
      await fetch(`/api/projects/${projectId}/orchestrator/${activeId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "wave", questionIds: subset }),
      });
      await fetchDetail(activeId);
    } finally {
      setApproving(false);
    }
  }

  async function savePlan() {
    if (!activeId) return;
    setSavingPlan(true);
    try {
      await fetch(`/api/projects/${projectId}/orchestrator/${activeId}/plan`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planMd }),
      });
      setPlanDirty(false);
      await fetchDetail(activeId);
    } finally {
      setSavingPlan(false);
    }
  }

  async function acceptProposedPlan() {
    if (!activeId || !proposedPlanUpdate) return;
    setSavingPlan(true);
    try {
      setPlanMd(proposedPlanUpdate);
      await fetch(`/api/projects/${projectId}/orchestrator/${activeId}/plan`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planMd: proposedPlanUpdate }),
      });
      setPlanDirty(false);
      await fetchDetail(activeId);
    } finally {
      setSavingPlan(false);
    }
  }

  const pendingWave = (active?.config?.pending_wave as WaveProposal[] | null | undefined) ?? null;
  const planRationale = active?.config?.plan_rationale as string | null | undefined;
  const proposedPlanUpdate = active?.config?.proposed_plan_update as string | null | undefined;
  const waves = active ? computeWaves(active.research_questions ?? []) : [];

  if (loading) return <div style={{ padding: "20px", color: "var(--muted)" }}>Loading…</div>;

  return (
    <div className="as-body" style={{ overflow: "hidden" }}>
      {/* Sidebar: agenda list */}
      <div className="as-sidebar">
        <div className="as-sidebar-section">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <span className="as-sidebar-label" style={{ marginBottom: 0 }}>Research Agendas</span>
            <button className="sc-new-btn" onClick={() => setShowForm(f => !f)}>+ New</button>
          </div>

          {showForm && (
            <div className="op-form">
              <input
                className="op-input"
                placeholder="Title (optional)"
                value={agendaTitle}
                onChange={e => setAgendaTitle(e.target.value)}
              />
              <textarea
                className="op-textarea"
                placeholder="What do you want to investigate?"
                value={agenda}
                onChange={e => setAgenda(e.target.value)}
                rows={4}
              />
              <button
                className="primary-button"
                style={{ width: "100%", fontSize: "0.8rem" }}
                disabled={creating || !agenda.trim()}
                onClick={createAgenda}
              >
                {creating ? "Creating…" : "Create →"}
              </button>
            </div>
          )}

          {orchestrators.length === 0 && !showForm && (
            <p className="as-sidebar-empty">No agendas yet</p>
          )}
          {orchestrators.map(o => (
            <button
              key={o.id}
              className={`as-session-item${activeId === o.id ? " as-session-active" : ""}`}
              onClick={async () => { setActiveId(o.id); await fetchDetail(o.id); }}
            >
              <span className="as-session-title">{o.title}</span>
              <span className={`as-session-status as-status-${o.status}`}>{statusLabel(o.status)}</span>
            </button>
          ))}
        </div>
      </div>

      {active ? (
        <div className="op-main-parallel">
          {/* Top: Plan DAG */}
          <div className="op-plan-dag">
            <div className="op-plan-dag-header">
              <div>
                <h2 className="op-title" style={{ margin: 0 }}>{active.title}</h2>
                <span className={`op-status-badge op-status-${active.status}`}>{statusLabel(active.status)}</span>
              </div>
              <div style={{ display: "flex", gap: "16px", alignItems: "center", fontSize: "0.78rem", color: "var(--muted)" }}>
                <span>{waves.flat().filter(q => q.status === "complete").length} / {waves.flat().length} complete</span>
                <span>{waves.flat().filter(q => q.status === "running").length} running</span>
              </div>
            </div>

            <p className="op-agenda-text" style={{ fontSize: "0.84rem" }}>{active.research_agenda}</p>

            {planRationale && (
              <p style={{ fontSize: "0.8rem", color: "var(--muted)", fontStyle: "italic", margin: 0 }}>
                Planner rationale: {planRationale}
              </p>
            )}

            {/* DAG rendered as horizontal waves */}
            {waves.length > 0 && (
              <div className="op-waves">
                {waves.map((wave, i) => (
                  <div key={i} className="op-wave">
                    <div className="op-wave-label">Wave {i + 1}{i === 0 ? " (parallel)" : ""}</div>
                    <div className="op-wave-tasks">
                      {wave.map(q => (
                        <div key={q.id} className={`op-task op-task-${q.status}`}>
                          <div className="op-task-head">
                            <span className="op-task-icon">{questionIcon(q.status)}</span>
                            <span className="op-task-id">[{q.id}]</span>
                            {q.role && <span className="op-task-role">{q.role}</span>}
                            {q.integration === "modal" && <span className="op-task-gpu">GPU</span>}
                          </div>
                          <p className="op-task-text">{q.question}</p>
                          {q.dependsOn && q.dependsOn.length > 0 && (
                            <span className="op-task-deps">depends on: {q.dependsOn.join(", ")}</span>
                          )}
                          {q.summary && <p className="op-task-summary">{q.summary}</p>}
                          {q.outputs && (
                            <div className="op-task-outputs">
                              {Object.entries(q.outputs).map(([k, v]) => (
                                <span key={k} className="op-task-output-kv">
                                  <span className="op-task-output-k">{k}:</span>
                                  <span className="op-task-output-v">{String(v).slice(0, 50)}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Approval gates */}
            {active.status === "awaiting_decomposition_approval" && (
              <div className="op-approval-gate">
                <p className="op-approval-label">The orchestrator generated the plan above. Approve to start executing.</p>
                <button className="primary-button" disabled={approving} onClick={approveDecomposition}>
                  {approving ? "Approving…" : "Approve plan →"}
                </button>
              </div>
            )}

            {active.status === "awaiting_spawn_approval" && pendingWave && pendingWave.length > 0 && (
              <div className="op-approval-gate">
                <h3 className="op-section-title">
                  Ready to spawn {pendingWave.length} sub-agent{pendingWave.length > 1 ? "s in parallel" : ""}
                </h3>
                <div className="op-wave-proposals">
                  {pendingWave.map(p => {
                    const q = active.research_questions.find(qq => qq.id === p.question_id);
                    return (
                      <div key={p.question_id} className="op-wave-proposal">
                        <div className="op-wave-proposal-head">
                          <strong>[{p.question_id}]</strong>
                          {q?.role && <span className="op-task-role">{q.role}</span>}
                          {q?.integration === "modal" && <span className="op-task-gpu">GPU</span>}
                          <span style={{ fontSize: "0.72rem", color: "var(--muted)", marginLeft: "auto" }}>
                            max {p.max_iterations} iter
                          </span>
                        </div>
                        <p className="op-wave-proposal-goal">{p.goal}</p>
                        {p.inputs && Object.keys(p.inputs).length > 0 && (
                          <div className="op-task-outputs">
                            {Object.entries(p.inputs).map(([k, v]) => (
                              <span key={k} className="op-task-output-kv">
                                <span className="op-task-output-k">{k}:</span>
                                <span className="op-task-output-v">{String(v).slice(0, 60)}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button className="primary-button" disabled={approving} onClick={() => approveWave()}>
                    {approving ? "Spawning…" : `Spawn all ${pendingWave.length} in parallel →`}
                  </button>
                </div>
              </div>
            )}

            {active.status === "complete" && (
              <div className="as-done" style={{ marginTop: "16px" }}>Research agenda complete.</div>
            )}
          </div>

          {/* Bottom split: plan editor + live subagent logs */}
          <div className="op-bottom-split">
            <div className="op-col-plan">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="op-section-title" style={{ margin: 0 }}>Plan Document</span>
                {planDirty && (
                  <button
                    className="primary-button"
                    style={{ fontSize: "0.72rem", padding: "3px 10px" }}
                    disabled={savingPlan}
                    onClick={savePlan}
                  >
                    {savingPlan ? "Saving…" : "Save"}
                  </button>
                )}
              </div>
              <textarea
                className="op-textarea"
                style={{ flex: 1, minHeight: "200px", fontSize: "0.78rem" }}
                placeholder={"## Goal\n...\n\n## Hypotheses\n- ...\n\n## Key Findings\n(updated by orchestrator)\n"}
                value={planMd}
                onChange={e => { setPlanMd(e.target.value); setPlanDirty(true); }}
              />
              {proposedPlanUpdate && proposedPlanUpdate !== planMd && (
                <div className="op-proposed-banner">
                  <span className="op-proposed-label">LLM proposed a plan update</span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      className="primary-button"
                      style={{ fontSize: "0.72rem", padding: "3px 10px" }}
                      disabled={savingPlan}
                      onClick={acceptProposedPlan}
                    >
                      Accept
                    </button>
                    <button
                      className="ghost-link"
                      style={{ fontSize: "0.72rem" }}
                      onClick={() => setPlanMd(proposedPlanUpdate)}
                    >
                      Preview
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="op-col-logs">
              <span className="op-section-title" style={{ margin: 0 }}>
                Live Sub-Agents ({liveSubAgents.length})
              </span>
              {liveSubAgents.length === 0 ? (
                <p style={{ fontSize: "0.8rem", color: "var(--muted)", margin: 0 }}>
                  No sub-agents currently running.
                </p>
              ) : (
                liveSubAgents.map(sa => (
                  <div key={sa.sessionId} className="op-log-step">
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                      <span className="op-task-id" style={{ fontSize: "0.72rem" }}>[{sa.questionId}]</span>
                      {sa.role && <span className="op-task-role">{sa.role}</span>}
                      <span className={`as-session-status as-status-${sa.status}`} style={{ fontSize: "0.68rem" }}>
                        {sa.status}
                      </span>
                    </div>
                    <span style={{ fontSize: "0.75rem", color: "var(--text)" }}>
                      {sa.question.slice(0, 70)}{sa.question.length > 70 ? "…" : ""}
                    </span>
                    {sa.latestStep && (
                      <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: "4px" }}>
                        → {sa.latestStep}
                      </div>
                    )}
                    {sa.latestStdout && (
                      <pre className="op-log-stdout">{sa.latestStdout.slice(-400)}</pre>
                    )}
                    <a
                      href={`/app/projects/${projectId}/agent`}
                      className="sc-link-btn"
                      style={{ fontSize: "0.7rem", marginTop: "4px" }}
                    >
                      Open in chat →
                    </a>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="as-main">
          <div className="as-empty-feed">
            <p>Create a research agenda to get started.</p>
          </div>
        </div>
      )}
    </div>
  );
}
