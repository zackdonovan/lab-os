"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { AgentSessionRecord, AgentStepRecord } from "@/lib/labframe/types";

type Proposal = {
  id: string;
  title: string;
  summary: string;
  section_type: string;
  items: string[];
  created_at: string;
};

type MasterChatProps = {
  projectId: string;
};

export function MasterChat({ projectId }: MasterChatProps) {
  const [session, setSession] = useState<AgentSessionRecord | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [loading, setLoading] = useState(true);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const refresh = useCallback(async () => {
    const [sessionRes, proposalsRes] = await Promise.all([
      fetch(`/api/projects/${projectId}/master`),
      fetch(`/api/projects/${projectId}/section-proposals`),
    ]);
    if (sessionRes.ok) {
      const { session } = (await sessionRes.json()) as { session: AgentSessionRecord };
      setSession(session);
    }
    if (proposalsRes.ok) {
      const { proposals } = (await proposalsRes.json()) as { proposals: Proposal[] };
      setProposals(proposals);
    }
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Poll while the agent is working or awaiting.
  useEffect(() => {
    if (!session) return;
    const pollable = ["running", "running_async", "awaiting_approval"].includes(session.status);
    if (!pollable) return;
    const i = setInterval(refresh, 3000);
    return () => clearInterval(i);
  }, [session, refresh]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session?.steps, proposals]);

  // Auto-grow the chat textarea as the user types.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 260)}px`;
  }, [input]);

  async function sendMessage() {
    const msg = input.trim();
    if (!msg || !session) return;
    setSending(true);
    try {
      await fetch(`/api/projects/${projectId}/agent/${session.id}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg }),
      });
      setInput("");
      setTimeout(refresh, 400);
    } finally {
      setSending(false);
    }
  }

  async function stopSession() {
    if (!session) return;
    setStopping(true);
    try {
      await fetch(`/api/projects/${projectId}/agent/${session.id}/stop`, { method: "POST" });
      await refresh();
    } finally {
      setStopping(false);
    }
  }

  async function approveProposal(id: string) {
    await fetch(`/api/projects/${projectId}/section-proposals/${id}`, { method: "POST" });
    refresh();
  }

  async function rejectProposal(id: string) {
    await fetch(`/api/projects/${projectId}/section-proposals/${id}`, { method: "DELETE" });
    refresh();
  }

  function toggleStep(id: string) {
    setExpandedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  if (loading) {
    return (
      <div className="master-chat master-chat-loading">
        <span className="sidebar-label">Master session</span>
        <p>Loading…</p>
      </div>
    );
  }

  const steps = session?.steps ?? [];
  const status = session?.status ?? "idle";
  const working = status === "running" || status === "running_async";
  const awaiting = status === "awaiting_approval";
  const complete = status === "complete";
  const placeholder = complete
    ? "Session finished. Send a new direction to continue…"
    : working
    ? "Agent is working. Interrupt or add context…"
    : "Ask the agent, give direction, or describe what you observed…";

  return (
    <div className="master-chat">
      <div className="master-chat-header">
        <span className="sidebar-label">Master session</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {session && (
            <span className={`as-session-status as-status-${session.status}`}>{session.status}</span>
          )}
          {(working || awaiting) && session && (
            <button
              className="ghost-link"
              style={{ color: "rgba(200,60,60,0.8)", fontSize: "0.76rem" }}
              onClick={stopSession}
              disabled={stopping}
            >
              {stopping ? "Stopping…" : "Stop"}
            </button>
          )}
        </div>
      </div>

      <div className="master-chat-body">
        {steps.length === 0 && proposals.length === 0 && (
          <div className="master-chat-empty">
            <p>
              This is the ongoing conversation for the project. Everything the agent does branches off
              here. Ask it something to get started.
            </p>
          </div>
        )}

        {steps.map((step) => (
          <MasterStep
            key={step.id}
            step={step}
            expanded={!!expandedSteps[step.id]}
            onToggle={() => toggleStep(step.id)}
          />
        ))}

        {proposals.length > 0 && (
          <div className="master-proposals">
            <span className="sidebar-label">Section proposals</span>
            {proposals.map((p) => (
              <div key={p.id} className="cp-section-card master-proposal">
                <div className="master-proposal-head">
                  <strong>{p.title}</strong>
                  <span className="cp-integration-chip">{p.section_type}</span>
                </div>
                <p className="cp-section-summary">{p.summary}</p>
                {p.items.length > 0 && (
                  <ul className="cp-section-items">
                    {p.items.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                )}
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="primary-button" style={{ fontSize: "0.8rem", padding: "6px 14px" }} onClick={() => approveProposal(p.id)}>
                    Add section
                  </button>
                  <button
                    className="ghost-link"
                    style={{ color: "rgba(200,60,60,0.7)" }}
                    onClick={() => rejectProposal(p.id)}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        className="configure-input-row cp-chat-input-row"
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
      >
        <textarea
          ref={inputRef}
          className="configure-input cp-chat-input"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              sendMessage();
            }
          }}
          placeholder={placeholder}
          disabled={sending || !session}
        />
        <button className="configure-send" type="submit" disabled={!input.trim() || sending}>
          {complete ? "Resume" : "Send"}
        </button>
      </form>
    </div>
  );
}

function MasterStep({
  step,
  expanded,
  onToggle,
}: {
  step: AgentStepRecord;
  expanded: boolean;
  onToggle: () => void;
}) {
  if (step.type === "user_message") {
    return (
      <div className="configure-bubble configure-bubble-user">
        <p>{step.content}</p>
      </div>
    );
  }

  // Agent steps — render as an assistant bubble with a prominent high-level
  // title (from the tool call) and expandable detail body.
  const typeTag = typeLabel(step.type);
  const input = (step.toolInput ?? {}) as Record<string, unknown>;
  const headline = pickHeadline(step.type, input, step.title);
  const detail = pickDetail(step.type, input, step.content ?? "");
  const expandable = detail.length > 0;

  return (
    <div className="configure-bubble configure-bubble-assistant master-step">
      <div className="master-step-header">
        <span className="configure-sender">{typeTag}</span>
      </div>
      <p className="master-step-headline">{headline}</p>
      {expandable && (
        <>
          {expanded ? (
            <pre className="master-step-detail">{detail}</pre>
          ) : null}
          <button type="button" className="ghost-link master-step-toggle" onClick={onToggle}>
            {expanded ? "Hide detail" : "Show detail"}
          </button>
        </>
      )}
      {step.sandboxResult && (
        <pre className="op-log-stdout" style={{ marginTop: 6 }}>
          {(step.sandboxResult.stdout || step.sandboxResult.stderr || "").slice(-600)}
        </pre>
      )}
    </div>
  );
}

function typeLabel(type: string): string {
  const map: Record<string, string> = {
    think: "Thinking",
    propose_experiment: "Proposes experiment",
    write_code: "Writing code",
    run_code: "Running code",
    submit_job: "Submitting job",
    analyze: "Analysis",
    propose_iteration: "Next step",
    propose_section: "Proposes section",
    conclude: "Conclusion",
  };
  return map[type] ?? "Agent";
}

// Extract a short, high-level title from a tool call. Falls back progressively
// so old steps (pre-title-required schema) still read well.
function pickHeadline(
  type: string,
  input: Record<string, unknown>,
  storedTitle: string | null
): string {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title) return title;
  if (storedTitle && storedTitle !== type) return storedTitle;

  // Legacy steps — derive something short from the payload.
  if (type === "analyze") {
    const insights = input.insights as string[] | undefined;
    if (insights && insights[0]) return truncate(insights[0], 100);
    const findings = String(input.findings ?? "");
    return truncate(findings.split(/[.!?]/)[0] ?? findings, 100);
  }
  if (type === "conclude") {
    const findings = input.key_findings as string[] | undefined;
    if (findings && findings[0]) return truncate(findings[0], 100);
    return truncate(String(input.summary ?? ""), 100);
  }
  if (type === "propose_iteration") {
    const changes = input.changes_from_last as string[] | undefined;
    if (changes && changes[0]) return truncate(changes[0], 100);
    return truncate(String(input.rationale ?? ""), 100);
  }
  if (type === "propose_experiment") {
    return truncate(String(input.hypothesis ?? "New experiment"), 100);
  }
  if (type === "propose_section") {
    return truncate(String(input.summary ?? input.title ?? "New section"), 100);
  }
  return typeLabel(type);
}

function pickDetail(type: string, input: Record<string, unknown>, fallback: string): string {
  if (type === "analyze") {
    const parts: string[] = [];
    if (input.findings) parts.push(String(input.findings));
    const insights = input.insights as string[] | undefined;
    if (insights?.length) parts.push(`Insights:\n- ${insights.join("\n- ")}`);
    const nextQ = input.next_questions as string[] | undefined;
    if (nextQ?.length) parts.push(`Open questions:\n- ${nextQ.join("\n- ")}`);
    return parts.join("\n\n");
  }
  if (type === "conclude") {
    const parts: string[] = [];
    if (input.summary) parts.push(String(input.summary));
    const kf = input.key_findings as string[] | undefined;
    if (kf?.length) parts.push(`Key findings:\n- ${kf.join("\n- ")}`);
    const rec = input.recommendations as string[] | undefined;
    if (rec?.length) parts.push(`Recommendations:\n- ${rec.join("\n- ")}`);
    return parts.join("\n\n");
  }
  if (type === "propose_iteration") {
    const parts: string[] = [];
    if (input.rationale) parts.push(String(input.rationale));
    if (input.next_hypothesis) parts.push(`Hypothesis: ${String(input.next_hypothesis)}`);
    const changes = input.changes_from_last as string[] | undefined;
    if (changes?.length) parts.push(`Changes:\n- ${changes.join("\n- ")}`);
    return parts.join("\n\n");
  }
  if (type === "propose_experiment") {
    const parts: string[] = [];
    if (input.hypothesis) parts.push(`Hypothesis: ${String(input.hypothesis)}`);
    if (input.expected_outcome) parts.push(`Expected: ${String(input.expected_outcome)}`);
    return parts.join("\n\n");
  }
  if (type === "write_code") {
    return String(input.code ?? fallback);
  }
  return fallback;
}

function truncate(text: string, n: number) {
  return text.length <= n ? text : `${text.slice(0, n)}…`;
}
