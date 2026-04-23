"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import type { AgentSessionRecord, AgentStepRecord } from "@/lib/labframe/types";

type Props = {
  session: AgentSessionRecord;
  projectId: string;
  onApprove: (stepId: string, editedContent?: string) => void;
  onSkip: (stepId: string) => void;
  onStop: () => void;
  onResume: (direction?: string) => void;
  onSendMessage: (message: string) => void;
  onSwitchIntegration: (integration: string) => void;
  resuming?: boolean;
  sendingMessage?: boolean;
  switchingIntegration?: boolean;
};

export function SessionChat({
  session,
  onApprove,
  onSkip,
  onStop,
  onResume,
  onSendMessage,
  onSwitchIntegration,
  resuming,
  sendingMessage,
  switchingIntegration,
}: Props) {
  const [input, setInput] = useState("");
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [sandboxOpen, setSandboxOpen] = useState(true);
  const [thinkExpanded, setThinkExpanded] = useState<Record<string, boolean>>({});
  const [editingCode, setEditingCode] = useState<Record<string, string>>({});
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const steps = session.steps ?? [];
  const isRunning = session.status === "running" || session.status === "running_async";
  const isAwaiting = session.status === "awaiting_approval";
  const isStopped = session.status === "stopped";
  const isComplete = session.status === "complete";
  const isError = session.status === "error";

  // Auto-select the latest code-execution step for the sandbox panel
  const latestExec = useMemo(() => {
    for (let i = steps.length - 1; i >= 0; i--) {
      const s = steps[i];
      if (s.type === "write_code" || s.type === "submit_job") return s;
    }
    return null;
  }, [steps]);

  const selectedStep = selectedStepId
    ? steps.find(s => s.id === selectedStepId) ?? latestExec
    : latestExec;

  // Auto-scroll to bottom when new steps arrive or status changes
  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    if (nearBottom) {
      chatBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [steps.length, session.status]);

  function handleSubmit() {
    const text = input.trim();
    if (!text) return;
    if (isRunning || isAwaiting) {
      // Queue as an interject message
      onSendMessage(text);
    } else if (isStopped || session.status === "idle") {
      // Resume with this as new direction
      onResume(text);
    } else {
      onSendMessage(text);
    }
    setInput("");
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  const statusBadge = isRunning
    ? { label: "running", tone: "run" }
    : isAwaiting
    ? { label: "awaiting approval", tone: "warn" }
    : isStopped
    ? { label: "stopped", tone: "stop" }
    : isComplete
    ? { label: "complete", tone: "done" }
    : isError
    ? { label: "error", tone: "err" }
    : { label: session.status, tone: "idle" };

  return (
    <div className="sc-root">
      {/* Top bar */}
      <div className="sc-topbar">
        <div className="sc-topbar-left">
          <span className="sc-session-title" title={session.title}>{session.title}</span>
          <span className={`sc-badge sc-badge-${statusBadge.tone}`}>{statusBadge.label}</span>
          {isRunning && <span className="sc-pulse-dot" />}
        </div>
        <div className="sc-topbar-right">
          <select
            className="sc-select"
            value={session.integration ?? "vercel-sandbox"}
            onChange={e => onSwitchIntegration(e.target.value)}
            disabled={switchingIntegration || isRunning}
            title={isRunning ? "Stop the session before switching integration" : "Change execution backend"}
          >
            <option value="vercel-sandbox">Vercel Sandbox (CPU)</option>
            <option value="modal">Modal (GPU)</option>
          </select>
          <button
            className="sc-icon-btn"
            onClick={() => setSandboxOpen(o => !o)}
            title={sandboxOpen ? "Hide output panel" : "Show output panel"}
          >
            {sandboxOpen ? "⇥" : "⇤"}
          </button>
          {(isRunning || isAwaiting) && (
            <button className="sc-stop-btn" onClick={onStop}>Stop</button>
          )}
        </div>
      </div>

      {/* Chat + Sandbox split */}
      <div className="sc-split">
        {/* Chat column */}
        <div className="sc-chat-col">
          <div className="sc-chat-scroll" ref={chatScrollRef}>
            <div className="sc-chat-inner">
              {/* Session goal as the first "user" message */}
              {session.goal && (
                <ChatBubble role="user" timestamp="goal">
                  {session.goal}
                </ChatBubble>
              )}

              {steps.length === 0 && !isRunning && (
                <div className="sc-empty">
                  Agent hasn&apos;t started yet. Send a message to begin.
                </div>
              )}

              {steps.map(step => (
                <StepMessage
                  key={step.id}
                  step={step}
                  isSelected={selectedStep?.id === step.id}
                  thinkExpanded={thinkExpanded[step.id] ?? false}
                  editingCode={editingCode[step.id]}
                  onToggleThink={() => setThinkExpanded(s => ({ ...s, [step.id]: !s[step.id] }))}
                  onStartEditCode={() => setEditingCode(s => ({ ...s, [step.id]: step.content ?? "" }))}
                  onCancelEditCode={() => setEditingCode(s => { const n = { ...s }; delete n[step.id]; return n; })}
                  onSetEditCode={txt => setEditingCode(s => ({ ...s, [step.id]: txt }))}
                  onApprove={onApprove}
                  onSkip={onSkip}
                  onOpenOutput={() => { setSelectedStepId(step.id); setSandboxOpen(true); }}
                />
              ))}

              {isRunning && (
                <div className="sc-thinking">
                  <span className="sc-pulse-dot sc-pulse-inline" />
                  <span className="sc-thinking-text">
                    {session.status === "running_async" ? "Running on Modal GPU…" : "Agent is working…"}
                  </span>
                </div>
              )}

              {isComplete && (
                <div className="sc-system-msg sc-system-done">Session complete.</div>
              )}
              {isStopped && (
                <div className="sc-system-msg sc-system-stop">
                  Session stopped. Type a message below to resume with new direction.
                </div>
              )}
              {isError && (
                <div className="sc-system-msg sc-system-err">
                  Session errored. Type a message to retry.
                </div>
              )}

              <div ref={chatBottomRef} />
            </div>
          </div>

          {/* Input */}
          <div className="sc-input-wrap">
            <textarea
              className="sc-input"
              placeholder={
                isRunning
                  ? "Interject — agent will see this on its next step…"
                  : isAwaiting
                  ? "Reply while reviewing the pending approval…"
                  : isStopped || isError
                  ? "Resume with new direction…"
                  : isComplete
                  ? "Session complete. Start a new one to continue."
                  : "Message the agent…"
              }
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              disabled={isComplete || sendingMessage || resuming}
            />
            <button
              className="sc-send-btn"
              onClick={handleSubmit}
              disabled={!input.trim() || isComplete || sendingMessage || resuming}
            >
              {sendingMessage || resuming ? "…" : isStopped || isError || session.status === "idle" ? "Resume ↑" : "Send ↑"}
            </button>
          </div>
        </div>

        {/* Sandbox / output column */}
        {sandboxOpen && (
          <div className="sc-sandbox-col">
            <div className="sc-sandbox-header">
              <strong className="sc-sandbox-title">Sandbox Output</strong>
              {selectedStep && (
                <span className="sc-sandbox-step">Step #{selectedStep.stepNumber}</span>
              )}
            </div>
            <div className="sc-sandbox-body">
              {!selectedStep && (
                <div className="sc-sandbox-empty">
                  Code executions will appear here. Select any code step in the chat to inspect it.
                </div>
              )}
              {selectedStep && <SandboxPanel step={selectedStep} />}
            </div>
            {selectedStep && selectedStep.approvalStatus === "pending" && (selectedStep.type === "write_code" || selectedStep.type === "submit_job") && (
              <div className="sc-sandbox-approvals">
                <button className="ghost-link" onClick={() => onSkip(selectedStep.id)}>Skip</button>
                <button className="primary-button sc-approve-btn" onClick={() => onApprove(selectedStep.id)}>
                  Approve & run →
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Chat bubble base ──────────────────────────────────────────────────────

function ChatBubble({
  role,
  timestamp,
  children,
  className = "",
}: {
  role: "user" | "agent" | "system";
  timestamp?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`sc-msg sc-msg-${role} ${className}`}>
      <div className="sc-msg-meta">
        <span className="sc-msg-role">{role === "user" ? "You" : role === "agent" ? "Agent" : "System"}</span>
        {timestamp && <span className="sc-msg-ts">· {timestamp}</span>}
      </div>
      <div className="sc-msg-body">{children}</div>
    </div>
  );
}

// ── Per-step rendering ────────────────────────────────────────────────────

type StepProps = {
  step: AgentStepRecord;
  isSelected: boolean;
  thinkExpanded: boolean;
  editingCode: string | undefined;
  onToggleThink: () => void;
  onStartEditCode: () => void;
  onCancelEditCode: () => void;
  onSetEditCode: (txt: string) => void;
  onApprove: (stepId: string, editedContent?: string) => void;
  onSkip: (stepId: string) => void;
  onOpenOutput: () => void;
};

function StepMessage(p: StepProps) {
  const { step } = p;
  const toolInput = step.toolInput ?? {};
  const isPending = step.approvalStatus === "pending";

  // User direction — right-aligned user bubble
  if (step.type === "user_message") {
    return (
      <ChatBubble role="user" timestamp={relativeTime(step.createdAt)}>
        {step.content}
      </ChatBubble>
    );
  }

  // Think — a collapsible gray note
  if (step.type === "think") {
    return (
      <div className="sc-think" onClick={p.onToggleThink}>
        <span className="sc-think-arrow">{p.thinkExpanded ? "▾" : "▸"}</span>
        <span className="sc-think-label">Thinking</span>
        {p.thinkExpanded ? (
          <p className="sc-think-body">{step.content}</p>
        ) : (
          <span className="sc-think-preview">
            {(step.content ?? "").slice(0, 120)}
            {(step.content ?? "").length > 120 ? "…" : ""}
          </span>
        )}
      </div>
    );
  }

  // Propose experiment — agent bubble with hypothesis card + approval
  if (step.type === "propose_experiment") {
    return (
      <ChatBubble role="agent" timestamp={relativeTime(step.createdAt)}>
        <div className="sc-card sc-card-propose">
          <div className="sc-card-tag">Proposed experiment</div>
          <p className="sc-card-title">{String(toolInput.hypothesis ?? step.content ?? "")}</p>
          {toolInput.parameters ? (
            <div className="sc-params">
              {Object.entries(toolInput.parameters as Record<string, unknown>).map(([k, v]) => (
                <div key={k} className="sc-param">
                  <span className="sc-param-k">{k}</span>
                  <span className="sc-param-v">{String(v)}</span>
                </div>
              ))}
            </div>
          ) : null}
          {toolInput.expected_outcome ? (
            <p className="sc-card-note">Expected: {String(toolInput.expected_outcome)}</p>
          ) : null}
          <ApprovalBar step={step} onApprove={p.onApprove} onSkip={p.onSkip} />
        </div>
      </ChatBubble>
    );
  }

  // Write code / submit job
  if (step.type === "write_code" || step.type === "submit_job") {
    const code = p.editingCode ?? step.approvedContent ?? step.content ?? "";
    const isEditing = p.editingCode !== undefined;
    const result = step.sandboxResult;
    return (
      <ChatBubble role="agent" timestamp={relativeTime(step.createdAt)}>
        <div className="sc-card sc-card-code">
          <div className="sc-card-tag">
            {step.type === "submit_job" ? "GPU job" : "Code"}
            {result && (
              <span className={`sc-code-badge ${result.success ? "sc-code-ok" : "sc-code-fail"}`}>
                {result.success ? "ran" : "failed"}
              </span>
            )}
          </div>
          {isEditing ? (
            <textarea
              className="sc-code-edit"
              value={p.editingCode ?? ""}
              onChange={e => p.onSetEditCode(e.target.value)}
              rows={Math.min(20, (code.match(/\n/g)?.length ?? 0) + 3)}
              spellCheck={false}
            />
          ) : (
            <pre className="sc-code">{code}</pre>
          )}
          <div className="sc-code-actions">
            <button
              className={`sc-link-btn ${p.isSelected ? "sc-link-btn-active" : ""}`}
              onClick={p.onOpenOutput}
            >
              {result ? "View output →" : "Preview →"}
            </button>
            {isPending && step.type === "write_code" && (
              <button className="sc-link-btn" onClick={isEditing ? p.onCancelEditCode : p.onStartEditCode}>
                {isEditing ? "Cancel edit" : "Edit code"}
              </button>
            )}
            <ApprovalBar
              step={step}
              onApprove={(id) => p.onApprove(id, isEditing ? (p.editingCode ?? "") : undefined)}
              onSkip={p.onSkip}
              inline
            />
          </div>
        </div>
      </ChatBubble>
    );
  }

  // Analyze
  if (step.type === "analyze") {
    return (
      <ChatBubble role="agent" timestamp={relativeTime(step.createdAt)}>
        <div className="sc-analysis">
          <div className="sc-card-tag">Analysis</div>
          <p className="sc-analysis-body">{String(toolInput.findings ?? step.content ?? "")}</p>
          {Array.isArray(toolInput.insights) && (toolInput.insights as string[]).length > 0 && (
            <ul className="sc-insights">
              {(toolInput.insights as string[]).map((ins, i) => <li key={i}>{ins}</li>)}
            </ul>
          )}
        </div>
      </ChatBubble>
    );
  }

  // Propose iteration
  if (step.type === "propose_iteration") {
    return (
      <ChatBubble role="agent" timestamp={relativeTime(step.createdAt)}>
        <div className="sc-card sc-card-iteration">
          <div className="sc-card-tag">Next iteration</div>
          <p className="sc-card-title">{String(toolInput.next_hypothesis ?? step.content ?? "")}</p>
          <p className="sc-card-note">{String(toolInput.rationale ?? "")}</p>
          {Array.isArray(toolInput.changes_from_last) && (
            <ul className="sc-changes">
              {(toolInput.changes_from_last as string[]).map((c, i) => <li key={i}>→ {c}</li>)}
            </ul>
          )}
          <ApprovalBar step={step} onApprove={p.onApprove} onSkip={p.onSkip} />
        </div>
      </ChatBubble>
    );
  }

  // Conclude
  if (step.type === "conclude") {
    return (
      <ChatBubble role="agent" timestamp={relativeTime(step.createdAt)}>
        <div className="sc-conclude">
          <div className="sc-card-tag sc-card-tag-done">★ Conclusion</div>
          <p className="sc-conclude-summary">{String(toolInput.summary ?? step.content ?? "")}</p>
          {Array.isArray(toolInput.key_findings) && (toolInput.key_findings as string[]).length > 0 && (
            <div className="sc-conclude-section">
              <strong>Key findings</strong>
              <ul>
                {(toolInput.key_findings as string[]).map((f, i) => <li key={i}>{f}</li>)}
              </ul>
            </div>
          )}
          {Array.isArray(toolInput.recommendations) && (toolInput.recommendations as string[]).length > 0 && (
            <div className="sc-conclude-section">
              <strong>Recommendations</strong>
              <ul>
                {(toolInput.recommendations as string[]).map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </div>
          )}
        </div>
      </ChatBubble>
    );
  }

  // Fallback
  return (
    <ChatBubble role="agent" timestamp={relativeTime(step.createdAt)}>
      <div className="sc-card">
        <div className="sc-card-tag">{step.type}</div>
        <p>{step.content}</p>
      </div>
    </ChatBubble>
  );
}

function ApprovalBar({
  step,
  onApprove,
  onSkip,
  inline,
}: {
  step: AgentStepRecord;
  onApprove: (stepId: string, editedContent?: string) => void;
  onSkip: (stepId: string) => void;
  inline?: boolean;
}) {
  if (step.approvalStatus === "pending") {
    return (
      <div className={`sc-approve-bar ${inline ? "sc-approve-inline" : ""}`}>
        <button className="sc-skip-btn" onClick={() => onSkip(step.id)}>Skip</button>
        <button className="sc-approve-btn-primary" onClick={() => onApprove(step.id)}>
          Approve →
        </button>
      </div>
    );
  }
  if (step.approvalStatus === "approved" || step.approvalStatus === "edited") {
    return <span className="sc-approved-badge">✓ approved{step.approvalStatus === "edited" ? " (edited)" : ""}</span>;
  }
  if (step.approvalStatus === "skipped") {
    return <span className="sc-skipped-badge">skipped</span>;
  }
  return null;
}

// ── Sandbox output panel ──────────────────────────────────────────────────

function SandboxPanel({ step }: { step: AgentStepRecord }) {
  const result = step.sandboxResult;
  const code = step.approvedContent ?? step.content ?? "";

  return (
    <div className="sc-sb">
      <div className="sc-sb-section">
        <div className="sc-sb-section-head">Code</div>
        <pre className="sc-sb-code">{code}</pre>
      </div>

      {result ? (
        <>
          <div className="sc-sb-section">
            <div className="sc-sb-section-head">
              stdout
              <span className={`sc-sb-exit ${result.success ? "sc-sb-ok" : "sc-sb-fail"}`}>
                exit {result.exitCode ?? (result as { exit_code?: number }).exit_code ?? 0}
              </span>
            </div>
            <pre className="sc-sb-out">{result.stdout || "(no stdout)"}</pre>
          </div>
          {result.stderr && (
            <div className="sc-sb-section">
              <div className="sc-sb-section-head sc-sb-section-err">stderr</div>
              <pre className="sc-sb-err">{result.stderr}</pre>
            </div>
          )}
        </>
      ) : step.approvalStatus === "pending" ? (
        <div className="sc-sb-waiting">Awaiting your approval before running.</div>
      ) : step.status === "running" ? (
        <div className="sc-sb-waiting sc-sb-pulse">Running…</div>
      ) : (
        <div className="sc-sb-waiting">No output yet.</div>
      )}
    </div>
  );
}

function relativeTime(iso: string): string {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  const now = Date.now();
  const s = Math.floor((now - then) / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}
