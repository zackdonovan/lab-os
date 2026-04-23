"use client";

import { useState } from "react";
import type { AgentStepRecord } from "@/lib/labframe/types";

type Props = {
  step: AgentStepRecord;
  projectId: string;
  sessionId: string;
  onApprove: (stepId: string, editedContent?: string) => void;
  onSkip: (stepId: string) => void;
};

export function AgentStepCard({ step, onApprove, onSkip }: Props) {
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(step.content ?? "");

  const isPending = step.approvalStatus === "pending";
  const toolInput = step.toolInput ?? {};

  return (
    <div className={`as-step as-step-${step.type}${isPending ? " as-step-pending" : ""}`}>
      <div className="as-step-header" onClick={() => setExpanded(v => !v)}>
        <div className="as-step-meta">
          <span className={`as-step-icon as-icon-${step.type}`}>{STEP_ICON[step.type] ?? "○"}</span>
          <span className="as-step-label">{STEP_LABEL[step.type] ?? step.type}</span>
          {step.title && <span className="as-step-title">{step.title}</span>}
        </div>
        <div className="as-step-status">
          {isPending && <span className="as-badge-pending">Awaiting approval</span>}
          {step.approvalStatus === "approved" && <span className="as-badge-done">✓</span>}
          {step.approvalStatus === "edited" && <span className="as-badge-done">✓ edited</span>}
          {step.approvalStatus === "skipped" && <span className="as-badge-skip">skipped</span>}
          <span className="as-chevron">{expanded ? "▲" : "▼"}</span>
        </div>
      </div>

      {expanded && (
        <div className="as-step-body">
          {/* propose_experiment */}
          {step.type === "propose_experiment" && (
            <>
              <p className="as-step-text">{String(toolInput.hypothesis ?? step.content ?? "")}</p>
              {toolInput.parameters && (
                <div className="as-params">
                  {Object.entries(toolInput.parameters as Record<string, unknown>).map(([k, v]) => (
                    <div key={k} className="as-param-row">
                      <span className="as-param-key">{k}</span>
                      <span className="as-param-val">{String(v)}</span>
                    </div>
                  ))}
                </div>
              )}
              {toolInput.expected_outcome && (
                <p className="as-step-text as-step-muted">{String(toolInput.expected_outcome)}</p>
              )}
            </>
          )}

          {/* write_code */}
          {step.type === "write_code" && (
            <>
              {editing ? (
                <textarea
                  className="as-code-edit"
                  value={editText}
                  onChange={e => setEditText(e.target.value)}
                  rows={16}
                  spellCheck={false}
                />
              ) : (
                <pre className="as-code-block">{step.approvedContent ?? step.content ?? ""}</pre>
              )}
              {step.sandboxResult && (
                <div className={`as-terminal ${step.sandboxResult.success ? "" : "as-terminal-error"}`}>
                  <span className="as-terminal-label">
                    {step.sandboxResult.success ? "✓ Output" : "✗ Error"}
                  </span>
                  <pre className="as-terminal-out">
                    {step.sandboxResult.stdout || step.sandboxResult.stderr || "(no output)"}
                  </pre>
                </div>
              )}
            </>
          )}

          {/* analyze */}
          {step.type === "analyze" && (
            <>
              <p className="as-step-text">{String(toolInput.findings ?? step.content ?? "")}</p>
              {Array.isArray(toolInput.insights) && (toolInput.insights as string[]).length > 0 && (
                <ul className="as-bullet-list">
                  {(toolInput.insights as string[]).map((ins, i) => (
                    <li key={i}>{ins}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {/* propose_iteration */}
          {step.type === "propose_iteration" && (
            <>
              <p className="as-step-text">{String(toolInput.rationale ?? step.content ?? "")}</p>
              {toolInput.next_hypothesis && (
                <p className="as-next-hypothesis">{String(toolInput.next_hypothesis)}</p>
              )}
              {Array.isArray(toolInput.changes_from_last) && (
                <ul className="as-bullet-list as-changes">
                  {(toolInput.changes_from_last as string[]).map((c, i) => (
                    <li key={i}>→ {c}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {/* conclude */}
          {step.type === "conclude" && (
            <div className="as-conclude">
              <p className="as-step-text">{String(toolInput.summary ?? step.content ?? "")}</p>
              {Array.isArray(toolInput.key_findings) && (
                <div className="as-conclude-section">
                  <strong>Key findings</strong>
                  <ul className="as-bullet-list">
                    {(toolInput.key_findings as string[]).map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                </div>
              )}
              {Array.isArray(toolInput.recommendations) && (
                <div className="as-conclude-section">
                  <strong>Recommendations</strong>
                  <ul className="as-bullet-list">
                    {(toolInput.recommendations as string[]).map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Researcher direction */}
          {step.type === "user_message" && (
            <p className="as-step-text">{step.content ?? ""}</p>
          )}

          {/* think fallback */}
          {step.type === "think" && (
            <p className="as-step-text as-step-muted">{step.content ?? ""}</p>
          )}

          {/* Approval gate */}
          {isPending && (
            <div className="as-approval-gate">
              {step.type === "write_code" && !editing && (
                <button className="ghost-link" style={{ fontSize: "0.78rem" }} onClick={() => setEditing(true)}>
                  Edit code
                </button>
              )}
              {editing && (
                <button className="ghost-link" style={{ fontSize: "0.78rem" }} onClick={() => setEditing(false)}>
                  Cancel edit
                </button>
              )}
              <div className="as-approval-actions">
                <button
                  className="secondary-button"
                  style={{ fontSize: "0.8rem" }}
                  onClick={() => onSkip(step.id)}
                >
                  Skip
                </button>
                <button
                  className="primary-button"
                  style={{ fontSize: "0.8rem" }}
                  onClick={() => {
                    const edited = editing && editText !== step.content ? editText : undefined;
                    onApprove(step.id, edited);
                    setEditing(false);
                  }}
                >
                  {editing ? "Apply & Approve" : "Approve →"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const STEP_ICON: Record<string, string> = {
  think: "○",
  propose_experiment: "◈",
  write_code: "</>",
  run_code: "▶",
  analyze: "◎",
  propose_iteration: "↻",
  conclude: "★",
  user_message: "↩",
};

const STEP_LABEL: Record<string, string> = {
  think: "Reasoning",
  propose_experiment: "Proposed experiment",
  write_code: "Code",
  run_code: "Execution",
  analyze: "Analysis",
  propose_iteration: "Next iteration",
  conclude: "Conclusion",
  user_message: "Researcher direction",
};
