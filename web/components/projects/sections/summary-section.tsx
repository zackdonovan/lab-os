"use client";

import { useState } from "react";

type SummarySectionProps = {
  projectId: string;
  activityLabel: string;
  workspaceContext?: string;
  initialSummary?: string;
};

export function SummarySection({ projectId, activityLabel, workspaceContext, initialSummary }: SummarySectionProps) {
  const [summary, setSummary] = useState(initialSummary ?? "");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setGenerating(true);
    setError(null);
    const res = await fetch(`/api/projects/${projectId}/summary`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceContext }),
    });
    if (res.ok) {
      const data = await res.json() as { summary: string };
      setSummary(data.summary);
    } else {
      setError("Failed to generate summary.");
    }
    setGenerating(false);
  }

  return (
    <div className="pw-section-analysis">
      {summary ? (
        <>
          <div className="els-analysis">
            <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.7 }}>{summary}</p>
          </div>
          <button className="pw-analysis-cta" onClick={generate} disabled={generating}>
            {generating ? "Regenerating…" : "Regenerate summary →"}
          </button>
        </>
      ) : (
        <>
          <p className="pw-section-summary">
            Generate an AI summary of all {activityLabel}s in this project — key patterns, unresolved questions, and next steps.
          </p>
          <button className="pw-analysis-cta" onClick={generate} disabled={generating}>
            {generating ? "Generating…" : "Generate summary →"}
          </button>
        </>
      )}
      {error && <p style={{ color: "var(--danger)", fontSize: "0.84rem" }}>{error}</p>}
    </div>
  );
}
