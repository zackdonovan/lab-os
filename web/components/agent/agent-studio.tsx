"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ThemeToggle } from "@/components/ui/theme-toggle";
import { ProjectTabBar } from "@/components/projects/project-tab-bar";
import { SessionChat } from "@/components/agent/session-chat";
import { OrchestratorPanel } from "@/components/agent/orchestrator-panel";
import { MemoryPanel } from "@/components/agent/memory-panel";
import type { AgentSessionRecord } from "@/lib/labframe/types";

type AgentStudioProps = {
  projectId: string;
  projectName: string;
  initialResearchComplete?: boolean;
  initialResearchGoal?: string;
};

export function AgentStudio({
  projectId,
  projectName,
  initialResearchComplete = true,
  initialResearchGoal = "",
}: AgentStudioProps) {
  const router = useRouter();
  const [tab, setTab] = useState<"sessions" | "agenda" | "memory">("sessions");
  const [sessions, setSessions] = useState<AgentSessionRecord[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<AgentSessionRecord | null>(null);
  const [loading, setLoading] = useState(true);

  // New session form
  const [goal, setGoal] = useState("");
  const [maxIterations, setMaxIterations] = useState(5);
  const [integration, setIntegration] = useState<"vercel-sandbox" | "modal">("vercel-sandbox");
  const [starting, setStarting] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);

  // Mid-session actions
  const [resuming, setResuming] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [switchingIntegration, setSwitchingIntegration] = useState(false);

  // ── Load sessions on mount ───────────────────────────────────────────────
  useEffect(() => {
    async function loadInitialData() {
      const sessionsRes = await fetch(`/api/projects/${projectId}/agent`);
      if (sessionsRes.ok) {
        const { sessions: s } = await sessionsRes.json() as { sessions: Array<Record<string, unknown>> };
        const list: AgentSessionRecord[] = (s ?? []).map(r => mapSessionRow(r));
        setSessions(list);
        if (list.length > 0) {
          setActiveSessionId(list[0].id);
          const firstRes = await fetch(`/api/projects/${projectId}/agent/${list[0].id}`);
          if (firstRes.ok) {
            const { session } = await firstRes.json() as { session: AgentSessionRecord };
            setActiveSession(session);
          }
        } else {
          setComposeOpen(true);
        }
      }
      setLoading(false);
    }
    loadInitialData();
  }, [projectId]);

  // ── Poll active session ──────────────────────────────────────────────────
  const pollSession = useCallback(async (sessionId: string) => {
    const res = await fetch(`/api/projects/${projectId}/agent/${sessionId}`);
    if (!res.ok) return;
    const { session } = (await res.json()) as { session: AgentSessionRecord };
    setActiveSession(session);
    setSessions(prev =>
      prev.map(s => s.id === sessionId ? { ...s, status: session.status } : s)
    );
  }, [projectId]);

  useEffect(() => {
    if (!activeSessionId || !activeSession) return;
    // Poll while the agent is actively working or waiting on an approval
    const pollable = ["running", "running_async", "awaiting_approval"].includes(activeSession.status);
    if (!pollable) return;
    const interval = setInterval(() => pollSession(activeSessionId), 3000);
    return () => clearInterval(interval);
  }, [activeSessionId, activeSession?.status, activeSession, pollSession]);

  // ── Session actions ──────────────────────────────────────────────────────
  async function startSession() {
    if (!goal.trim()) return;
    setStarting(true);
    try {
      const createRes = await fetch(`/api/projects/${projectId}/agent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal,
          maxIterations,
          integration,
          contextRunIds: [],
        }),
      });
      if (!createRes.ok) return;
      const { sessionId } = (await createRes.json()) as { sessionId: string };
      await fetch(`/api/projects/${projectId}/agent/${sessionId}/start`, { method: "POST" });

      const sessionRes = await fetch(`/api/projects/${projectId}/agent/${sessionId}`);
      const { session } = (await sessionRes.json()) as { session: AgentSessionRecord };
      setSessions(prev => [session, ...prev]);
      setActiveSessionId(sessionId);
      setActiveSession(session);
      setGoal("");
      setComposeOpen(false);
    } finally {
      setStarting(false);
    }
  }

  async function handleApprove(stepId: string, editedContent?: string) {
    if (!activeSessionId) return;
    await fetch(
      `/api/projects/${projectId}/agent/${activeSessionId}/steps/${stepId}/approve`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ editedContent }),
      }
    );
    await pollSession(activeSessionId);
  }

  async function handleSkip(stepId: string) {
    if (!activeSessionId) return;
    await fetch(
      `/api/projects/${projectId}/agent/${activeSessionId}/steps/${stepId}/approve`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skip: true }),
      }
    );
    await pollSession(activeSessionId);
  }

  async function stopSession() {
    if (!activeSessionId || !activeSession) return;
    await fetch(`/api/projects/${projectId}/agent/${activeSessionId}/stop`, { method: "POST" });
    setActiveSession({ ...activeSession, status: "stopped" });
    setSessions(prev => prev.map(s => s.id === activeSessionId ? { ...s, status: "stopped" } : s));
  }

  async function resumeSession(direction?: string) {
    if (!activeSession) return;
    setResuming(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/agent/${activeSession.id}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direction: direction?.trim() || undefined }),
      });
      if (!res.ok) return;
      setActiveSession(prev => prev ? { ...prev, status: "running" } : prev);
      setSessions(prev => prev.map(s => s.id === activeSession.id ? { ...s, status: "running" } : s));
      // Poll immediately so the new user_message step shows up
      setTimeout(() => pollSession(activeSession.id), 500);
    } finally {
      setResuming(false);
    }
  }

  async function sendMessage(message: string) {
    if (!activeSession) return;
    setSendingMessage(true);
    try {
      await fetch(`/api/projects/${projectId}/agent/${activeSession.id}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      setTimeout(() => pollSession(activeSession.id), 400);
    } finally {
      setSendingMessage(false);
    }
  }

  async function switchIntegration(newIntegration: string) {
    if (!activeSession || activeSession.integration === newIntegration) return;
    setSwitchingIntegration(true);
    await fetch(`/api/projects/${projectId}/agent/${activeSession.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ integration: newIntegration }),
    });
    setActiveSession({ ...activeSession, integration: newIntegration });
    setSessions(prev => prev.map(s => s.id === activeSession.id ? { ...s, integration: newIntegration } : s));
    setSwitchingIntegration(false);
  }

  async function openSession(id: string) {
    setActiveSessionId(id);
    setComposeOpen(false);
    const res = await fetch(`/api/projects/${projectId}/agent/${id}`);
    if (!res.ok) return;
    const { session } = (await res.json()) as { session: AgentSessionRecord };
    setActiveSession(session);
  }

  // ── Render ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="pw-shell">
        <div className="pw-header">
          <div>
            <a href="/app" className="pw-back">← Projects</a>
            <h1 className="pw-title">{projectName}</h1>
          </div>
        </div>
        <ProjectTabBar projectId={projectId} />
        <div className="as-body" style={{ justifyContent: "center", alignItems: "center" }}>
          <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>Loading…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="pw-shell">
      {/* Header */}
      <div className="pw-header">
        <div>
          <Link href="/app" className="pw-back">← Projects</Link>
          <h1 className="pw-title">{projectName}</h1>
        </div>
        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <ThemeToggle />
        </div>
      </div>
      <ProjectTabBar projectId={projectId} />

      {/* Studio tabs */}
      <div className="as-tab-bar">
        <button
          className={`as-tab${tab === "sessions" ? " as-tab-active" : ""}`}
          onClick={() => setTab("sessions")}
        >
          Sessions
        </button>
        <button
          className={`as-tab${tab === "agenda" ? " as-tab-active" : ""}`}
          onClick={() => setTab("agenda")}
        >
          Research Agenda
        </button>
        <button
          className={`as-tab${tab === "memory" ? " as-tab-active" : ""}`}
          onClick={() => setTab("memory")}
        >
          Memory
        </button>
      </div>

      {tab === "agenda" && (
        <OrchestratorPanel projectId={projectId} />
      )}
      {tab === "memory" && (
        <MemoryPanel projectId={projectId} />
      )}

      {tab === "sessions" && (
        <div className="as-body">
          {/* Left: session list */}
          <div className="as-sidebar">
            <div className="as-sidebar-section">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                <span className="as-sidebar-label" style={{ marginBottom: 0 }}>Sessions</span>
                <button
                  className="sc-new-btn"
                  onClick={() => { setComposeOpen(true); setActiveSession(null); setActiveSessionId(null); }}
                >
                  + New
                </button>
              </div>
              {sessions.length === 0 && !composeOpen && (
                <p className="as-sidebar-empty">No sessions yet</p>
              )}
              {sessions.map(s => (
                <button
                  key={s.id}
                  className={`as-session-item${activeSessionId === s.id && !composeOpen ? " as-session-active" : ""}`}
                  onClick={() => openSession(s.id)}
                >
                  <span className="as-session-title">{s.title}</span>
                  <span className={`as-session-status as-status-${s.status}`}>{s.status}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Right: chat UI or compose form */}
          <div className="as-main">
            {composeOpen || !activeSession ? (
              initialResearchComplete ? (
                <NewSessionCompose
                  goal={goal}
                  setGoal={setGoal}
                  maxIterations={maxIterations}
                  setMaxIterations={setMaxIterations}
                  integration={integration}
                  setIntegration={setIntegration}
                  starting={starting}
                  onStart={startSession}
                  onCancel={sessions.length > 0 ? () => { setComposeOpen(false); if (sessions[0]) openSession(sessions[0].id); } : undefined}
                />
              ) : (
                <InitialResearchGate
                  projectId={projectId}
                  projectName={projectName}
                  initialGoal={initialResearchGoal}
                  onComplete={() => router.push(`/app/projects/${projectId}?section=agenda`)}
                />
              )
            ) : (
              <SessionChat
                session={activeSession}
                projectId={projectId}
                onApprove={handleApprove}
                onSkip={handleSkip}
                onStop={stopSession}
                onResume={resumeSession}
                onSendMessage={sendMessage}
                onSwitchIntegration={switchIntegration}
                resuming={resuming}
                sendingMessage={sendingMessage}
                switchingIntegration={switchingIntegration}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function mapSessionRow(r: Record<string, unknown>): AgentSessionRecord {
  return {
    id: r.id as string,
    projectId: (r.project_id ?? r.projectId ?? "") as string,
    title: r.title as string,
    goal: r.goal as string,
    status: r.status as AgentSessionRecord["status"],
    integration: (r.integration ?? "vercel-sandbox") as string,
    contextRunIds: (r.context_run_ids ?? r.contextRunIds ?? []) as string[],
    config: (r.config ?? {}) as Record<string, unknown>,
    iterationCount: (r.iteration_count ?? r.iterationCount ?? 0) as number,
    maxIterations: (r.max_iterations ?? r.maxIterations ?? 5) as number,
    createdAt: (r.created_at ?? r.createdAt ?? "") as string,
    updatedAt: (r.updated_at ?? r.updatedAt ?? "") as string,
    steps: [],
  };
}

function NewSessionCompose({
  goal, setGoal, maxIterations, setMaxIterations,
  integration, setIntegration, starting, onStart, onCancel,
}: {
  goal: string; setGoal: (v: string) => void;
  maxIterations: number; setMaxIterations: (v: number) => void;
  integration: "vercel-sandbox" | "modal"; setIntegration: (v: "vercel-sandbox" | "modal") => void;
  starting: boolean; onStart: () => void; onCancel?: () => void;
}) {
  return (
    <div className="sc-compose-wrap">
      <div className="sc-compose-inner">
        <h2 className="sc-compose-title">Start a new research session</h2>
        <p className="sc-compose-subtitle">Describe what you want the agent to investigate. It will run experiments, analyze results, and iterate.</p>

        <label className="sc-compose-label">Research goal</label>
        <textarea
          className="sc-compose-goal"
          placeholder="e.g. Compare SGD vs Adam on CIFAR-10 — identify which converges faster and which reaches a better optimum."
          value={goal}
          onChange={e => setGoal(e.target.value)}
          rows={5}
          autoFocus
        />

        <div className="sc-compose-opts">
          <div className="sc-compose-opt">
            <label className="sc-compose-label">Max iterations</label>
            <input
              type="number"
              className="sc-compose-num"
              min={1}
              max={20}
              value={maxIterations}
              onChange={e => setMaxIterations(Number(e.target.value))}
            />
          </div>
          <div className="sc-compose-opt">
            <label className="sc-compose-label">Execution backend</label>
            <select
              className="sc-compose-select"
              value={integration}
              onChange={e => setIntegration(e.target.value as "vercel-sandbox" | "modal")}
            >
              <option value="vercel-sandbox">Vercel Sandbox (CPU)</option>
              <option value="modal">Modal (GPU — T4/A100)</option>
            </select>
          </div>
        </div>

        <div className="sc-compose-actions">
          {onCancel && (
            <button className="ghost-link" onClick={onCancel}>← Back</button>
          )}
          <button
            className="primary-button"
            onClick={onStart}
            disabled={starting || !goal.trim()}
          >
            {starting ? "Starting…" : "Start →"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Initial research gate (runs ONCE per project before any session can start) ──
function InitialResearchGate({
  projectId,
  projectName,
  initialGoal,
  onComplete,
}: {
  projectId: string;
  projectName: string;
  initialGoal: string;
  onComplete: () => void;
}) {
  const [goal, setGoal] = useState(initialGoal);
  const [phase, setPhase] = useState<"idle" | "researching" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function kickOffResearch() {
    if (!goal.trim()) return;
    setPhase("researching");
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/initial-research`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal }),
      });
      if (!res.ok) {
        const { error: errMsg } = await res.json().catch(() => ({ error: "Unknown error" })) as { error?: string };
        throw new Error(errMsg ?? "Research failed");
      }
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Research failed");
      setPhase("error");
    }
  }

  return (
    <div className="sc-compose-wrap">
      <div className="sc-compose-inner" style={{ gap: "18px" }}>
        <div>
          <h2 className="sc-compose-title">Build your research plan</h2>
          <p className="sc-compose-subtitle">
            Before your first session on <strong>{projectName}</strong>, a research agent will review relevant literature and build a comprehensive plan —
            background, related work, research questions, experiments, evaluation metrics. You&apos;ll review it before any experiments run.
          </p>
          <p className="sc-compose-subtitle" style={{ marginTop: "4px", opacity: 0.7 }}>
            This runs once per project. Future sessions skip straight to execution.
          </p>
        </div>

        <label className="sc-compose-label">What do you want to investigate?</label>
        <textarea
          className="sc-compose-goal"
          placeholder="e.g. Fine-tune Llama-3.2-1B on medical QA and beat a strong in-context baseline — use LoRA and evaluate on PubMedQA."
          value={goal}
          onChange={e => setGoal(e.target.value)}
          rows={5}
          disabled={phase === "researching"}
          autoFocus
        />

        {phase === "researching" && (
          <div className="irg-progress">
            <span className="sc-pulse-dot" />
            <div>
              <strong className="irg-progress-title">Researching literature & building plan…</strong>
              <p className="irg-progress-sub">This takes ~30-60 seconds. You&apos;ll be redirected to the plan when it&apos;s ready to review.</p>
            </div>
          </div>
        )}

        {phase === "error" && error && (
          <div className="notice notice-danger" style={{ fontSize: "0.85rem" }}>
            {error}
          </div>
        )}

        <div className="sc-compose-actions">
          <button
            className="primary-button"
            onClick={kickOffResearch}
            disabled={phase === "researching" || !goal.trim()}
          >
            {phase === "researching" ? "Researching…" : "Research & build plan →"}
          </button>
        </div>
      </div>
    </div>
  );
}
