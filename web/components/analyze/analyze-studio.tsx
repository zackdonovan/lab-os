"use client";

import { useState, useTransition } from "react";

import type { ExperimentRecord, RunRecord } from "@/lib/labframe/types";

type AnalyzeStudioProps = {
  workspaceId: string;
  experiments: ExperimentRecord[];
  runs: RunRecord[];
};

type AnalysisResult = {
  summary: string;
  recommendations: string[];
};

// ── helpers ──────────────────────────────────────────────────────────────────

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function diffParams(a: Record<string, unknown>, b: Record<string, unknown>) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  return keys
    .map((key) => ({ key, aVal: a[key], bVal: b[key], changed: JSON.stringify(a[key]) !== JSON.stringify(b[key]) }))
    .filter((item) => item.changed);
}

// ── sub-components ───────────────────────────────────────────────────────────

function RunCheckbox({
  run,
  checked,
  onChange,
  disabled,
}: {
  run: RunRecord;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
}) {
  const artifactSize = run.artifacts.reduce((sum, a) => {
    const s = (a as { sizeBytes?: number }).sizeBytes ?? (a.metadata as Record<string, unknown> | undefined)?.size_bytes;
    return sum + (typeof s === "number" ? s : 0);
  }, 0);

  return (
    <label
      className={`run-checkbox-row${checked ? " run-checkbox-row--selected" : ""}${disabled && !checked ? " run-checkbox-row--disabled" : ""}`}
      style={{ cursor: disabled && !checked ? "not-allowed" : "pointer" }}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled && !checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div className="run-checkbox-meta">
        <strong>{run.title}</strong>
        <div className="run-meta">
          <span>{run.experimentName}</span>
          {run.instrumentName ? <span>{run.instrumentName}</span> : null}
          <span>{run.artifacts.length} artifact{run.artifacts.length !== 1 ? "s" : ""}{artifactSize > 0 ? ` · ${formatBytes(artifactSize)}` : ""}</span>
          <span>{new Date(run.createdAt).toLocaleDateString()}</span>
        </div>
        <div className="chip-row">
          {run.tags.slice(0, 4).map((tag) => (
            <span className="chip" key={tag}>{tag}</span>
          ))}
        </div>
      </div>
    </label>
  );
}

function CompareContextPanel({ runs }: { runs: RunRecord[] }) {
  if (runs.length < 2) {
    return (
      <div className="empty-state">
        <strong>Select 2 or more runs</strong>
        <p>The diff panel will show what changed between params, results, and artifacts.</p>
      </div>
    );
  }

  const [runA, runB] = runs;
  const paramDiffs = diffParams(runA.params, runB.params);
  const resultDiffs = diffParams(runA.results, runB.results);

  return (
    <div className="stack">
      <div className="run-card">
        <h3>Runs being compared</h3>
        {runs.map((run, idx) => {
          const totalBytes = run.artifacts.reduce((sum, a) => {
            const s = (a as { sizeBytes?: number }).sizeBytes ?? (a.metadata as Record<string, unknown> | undefined)?.size_bytes;
            return sum + (typeof s === "number" ? s : 0);
          }, 0);
          return (
            <div className="data-row" key={run.id} style={{ borderLeft: `3px solid ${idx === 0 ? "var(--accent)" : "var(--signal)"}`, paddingLeft: "0.75rem", marginBottom: "0.5rem" }}>
              <strong>{idx === 0 ? "A" : "B"} — {run.title}</strong>
              <div className="run-meta">
                <span>{run.experimentType}</span>
                <span>{run.artifacts.length} artifact{run.artifacts.length !== 1 ? "s" : ""}{totalBytes > 0 ? ` · ${formatBytes(totalBytes)}` : ""}</span>
                <span>{new Date(run.createdAt).toLocaleDateString()}</span>
              </div>
            </div>
          );
        })}
      </div>

      {paramDiffs.length > 0 ? (
        <div className="run-card">
          <h3>Parameter differences</h3>
          <div className="template-list">
            {paramDiffs.map(({ key, aVal, bVal }) => (
              <div className="data-row" key={key}>
                <strong>{key}</strong>
                <div className="run-meta">
                  <span style={{ color: "var(--accent)" }}>A: {JSON.stringify(aVal)}</span>
                  <span style={{ color: "var(--signal)" }}>B: {JSON.stringify(bVal)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="run-card">
          <h3>Parameter differences</h3>
          <p className="body-copy" style={{ color: "var(--color-text-muted)" }}>Parameters are identical across selected runs.</p>
        </div>
      )}

      {resultDiffs.length > 0 ? (
        <div className="run-card">
          <h3>Result differences</h3>
          <div className="template-list">
            {resultDiffs.map(({ key, aVal, bVal }) => (
              <div className="data-row" key={key}>
                <strong>{key}</strong>
                <div className="run-meta">
                  <span style={{ color: "var(--accent)" }}>A: {JSON.stringify(aVal)}</span>
                  <span style={{ color: "var(--signal)" }}>B: {JSON.stringify(bVal)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="run-card">
        <h3>Artifacts across runs</h3>
        {runs.map((run, idx) => (
          <div key={run.id} style={{ marginBottom: "0.75rem" }}>
            <div style={{ fontWeight: 600, marginBottom: "0.25rem", color: idx === 0 ? "var(--accent)" : "var(--signal)" }}>
              {idx === 0 ? "A" : "B"} — {run.artifacts.length} artifact{run.artifacts.length !== 1 ? "s" : ""}
            </div>
            {run.artifacts.map((a) => {
              const bytes = (a as { sizeBytes?: number }).sizeBytes ?? (a.metadata as Record<string, unknown> | undefined)?.size_bytes;
              return (
                <div className="run-meta" key={a.id} style={{ marginLeft: "0.5rem" }}>
                  <span>{a.label}</span>
                  {typeof bytes === "number" ? <span>{formatBytes(bytes)}</span> : null}
                  <span className="chip">{a.kind}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── main component ────────────────────────────────────────────────────────────

export function AnalyzeStudio({
  workspaceId,
  experiments,
  runs,
}: AnalyzeStudioProps) {
  const [mode, setMode] = useState<"single" | "compare">("single");

  // single-run state
  const [selectedExperimentId, setSelectedExperimentId] = useState(experiments[0]?.id ?? "");
  const [selectedRunId, setSelectedRunId] = useState(runs[0]?.id ?? "");
  const [notes, setNotes] = useState("");

  // compare state
  const [compareRunIds, setCompareRunIds] = useState<string[]>([]);

  // shared analysis state
  const [question, setQuestion] = useState("What do these artifacts and parameters suggest I should watch next?");
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedRun = runs.find((r) => r.id === selectedRunId) ?? runs[0];
  const compareRuns = compareRunIds
    .map((id) => runs.find((r) => r.id === id))
    .filter((r): r is RunRecord => r !== undefined);

  function toggleCompareRun(id: string, checked: boolean) {
    setCompareRunIds((prev) =>
      checked ? [...prev, id] : prev.filter((x) => x !== id)
    );
    setAnalysis(null);
    setError(null);
  }

  function handleAnalyzeSingle() {
    if (!selectedRun) return;
    setError(null);
    setAnalysis(null);
    startTransition(async () => {
      const res = await fetch(`/api/runs/${selectedRun.id}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      if (!res.ok) { setError("Analysis failed. Check your OpenAI or Supabase configuration."); return; }
      const payload = (await res.json()) as { analysis: AnalysisResult };
      setAnalysis(payload.analysis);
    });
  }

  function handleAnalyzeCompare() {
    if (compareRunIds.length < 2) { setError("Select at least 2 runs to compare."); return; }
    setError(null);
    setAnalysis(null);
    startTransition(async () => {
      const res = await fetch("/api/runs/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runIds: compareRunIds, question }),
      });
      if (!res.ok) { setError("Comparison failed. Check your OpenAI or Supabase configuration."); return; }
      const payload = (await res.json()) as { analysis: AnalysisResult };
      setAnalysis(payload.analysis);
    });
  }

  return (
    <div className="analyze-grid">

      {/* ── LEFT: intake / run selector ─────────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Intake rail</span>
          <h2>{mode === "single" ? "Upload or attach context" : "Select runs to compare"}</h2>
        </div>

        <div className="mode-toggle" style={{ display: "flex", gap: "0.5rem", marginBottom: "1.25rem" }}>
          <button
            className={mode === "single" ? "primary-button" : "secondary-button"}
            type="button"
            onClick={() => { setMode("single"); setAnalysis(null); setError(null); }}
            style={{ flex: 1 }}
          >
            Single run
          </button>
          <button
            className={mode === "compare" ? "primary-button" : "secondary-button"}
            type="button"
            onClick={() => { setMode("compare"); setAnalysis(null); setError(null); setCompareRunIds([]); }}
            style={{ flex: 1 }}
          >
            Compare runs
          </button>
        </div>

        {mode === "single" ? (
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              setUploadStatus(null);
              const formData = new FormData(e.currentTarget);
              formData.set("workspaceId", workspaceId);
              startTransition(async () => {
                const res = await fetch("/api/runs", { method: "POST", body: formData });
                if (!res.ok) { setError("Unable to create a run from this upload yet."); return; }
                const payload = (await res.json()) as { run: RunRecord };
                setUploadStatus(`Created ${payload.run.title}. Open the Run Trail to see the persisted record.`);
                setSelectedRunId(payload.run.id);
              });
            }}
          >
            <div className="field">
              <label htmlFor="experimentId">Experiment template</label>
              <select id="experimentId" name="experimentId" value={selectedExperimentId} onChange={(e) => setSelectedExperimentId(e.target.value)}>
                {experiments.map((exp) => (
                  <option key={exp.id} value={exp.id}>{exp.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="runSelect">Active run</label>
              <select id="runSelect" value={selectedRunId} onChange={(e) => { setSelectedRunId(e.target.value); setAnalysis(null); }}>
                {runs.map((run) => (
                  <option key={run.id} value={run.id}>{run.title}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="title">Run title</label>
              <input id="title" name="title" defaultValue={experiments.find((e) => e.id === selectedExperimentId)?.name ?? "New Labframe run"} />
            </div>
            <div className="field">
              <label htmlFor="source">Ingestion mode</label>
              <select id="source" name="source" defaultValue="upload">
                <option value="upload">Upload artifact package</option>
                <option value="live">Use live connector snapshot</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="files">Artifacts</label>
              <input id="files" name="files" type="file" multiple />
            </div>
            <div className="field">
              <label htmlFor="notes">Notes and setup</label>
              <textarea id="notes" name="notes" placeholder="Capture instrument context, observed behavior, or what changed in this run." value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div className="split-row">
              <div className="field">
                <label htmlFor="params">Parameters JSON</label>
                <textarea id="params" name="params" defaultValue='{"temperature_c": 25, "voltage_v": 5}' />
              </div>
              <div className="field">
                <label htmlFor="tags">Tags JSON</label>
                <textarea id="tags" name="tags" defaultValue='["baseline", "upload"]' />
              </div>
            </div>
            <button className="primary-button" type="submit" disabled={isPending}>
              {isPending ? "Creating run..." : "Save run context"}
            </button>
            {uploadStatus ? <div className="notice notice-success">{uploadStatus}</div> : null}
            {error ? <div className="notice notice-danger">{error}</div> : null}
          </form>
        ) : (
          <div className="form-stack">
            <p className="body-copy" style={{ color: "var(--color-text-muted)", marginBottom: "0.75rem" }}>
              Select 2–4 runs to compare. The AI will identify what changed and what it means.
            </p>
            <div className="stack" style={{ gap: "0.5rem" }}>
              {runs.map((run) => (
                <RunCheckbox
                  key={run.id}
                  run={run}
                  checked={compareRunIds.includes(run.id)}
                  onChange={(checked) => toggleCompareRun(run.id, checked)}
                  disabled={compareRunIds.length >= 4 && !compareRunIds.includes(run.id)}
                />
              ))}
            </div>
            {compareRunIds.length > 0 && compareRunIds.length < 2 ? (
              <div className="notice notice-warning" style={{ marginTop: "0.75rem" }}>Select one more run to enable comparison.</div>
            ) : null}
          </div>
        )}
      </div>

      {/* ── CENTER: analysis canvas ──────────────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Analysis canvas</span>
          <h2>
            {mode === "single"
              ? "Ask Labframe to reason over the full run"
              : `Compare ${compareRunIds.length > 0 ? compareRunIds.length : ""} run${compareRunIds.length !== 1 ? "s" : ""}`}
          </h2>
        </div>

        <div className="form-stack">
          {mode === "single" && selectedRun ? (
            <div className="run-card">
              <h3>{selectedRun.title}</h3>
              <div className="run-meta">
                <span>{selectedRun.experimentName}</span>
                <span>{selectedRun.instrumentName ?? "No instrument attached"}</span>
                <span>{selectedRun.artifacts.length} artifact{selectedRun.artifacts.length !== 1 ? "s" : ""}</span>
              </div>
              <p className="body-copy">{selectedRun.notes || "No notes captured yet."}</p>
              <div className="chip-row">
                {selectedRun.tags.map((tag) => (
                  <span className="chip" key={tag}>{tag}</span>
                ))}
              </div>
            </div>
          ) : null}

          {mode === "compare" && compareRuns.length >= 2 ? (
            <div className="run-card">
              <h3>Comparing {compareRuns.length} runs</h3>
              {compareRuns.map((run, idx) => (
                <div key={run.id} className="run-meta" style={{ marginBottom: "0.25rem" }}>
                  <span style={{ fontWeight: 600, color: idx === 0 ? "var(--accent)" : "var(--signal)" }}>
                    {idx === 0 ? "A" : idx === 1 ? "B" : idx === 2 ? "C" : "D"}
                  </span>
                  <span>{run.title}</span>
                  <span>{new Date(run.createdAt).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="field">
            <label htmlFor="question">
              {mode === "single" ? "Analysis question" : "Comparison question"}
            </label>
            <textarea
              id="question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                mode === "compare"
                  ? "What changed between these runs and what does it mean for the experiment?"
                  : "What do these artifacts and parameters suggest I should watch next?"
              }
            />
          </div>

          <button
            className="primary-button"
            type="button"
            disabled={isPending || (mode === "single" ? !selectedRun : compareRunIds.length < 2)}
            onClick={mode === "single" ? handleAnalyzeSingle : handleAnalyzeCompare}
          >
            {isPending
              ? mode === "single" ? "Analyzing run..." : "Comparing runs..."
              : mode === "single" ? "Analyze this run" : `Compare ${compareRunIds.length} run${compareRunIds.length !== 1 ? "s" : ""}`}
          </button>

          {error ? <div className="notice notice-danger">{error}</div> : null}

          {analysis ? (
            <div className="notice">
              <strong>{mode === "compare" ? "Cross-run analysis" : "Summary"}</strong>
              <div style={{ marginTop: "0.5rem" }}>{analysis.summary}</div>
              {analysis.recommendations.length > 0 ? (
                <ul className="compact-list">
                  {analysis.recommendations.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <div className="empty-state">
              <strong>{mode === "compare" ? "No comparison yet" : "No AI output yet"}</strong>
              <p>
                {mode === "compare"
                  ? "Select 2+ runs on the left, frame your question, and Labframe will surface exactly what changed and why it matters."
                  : "Attach artifacts, frame the question, and Labframe will generate a stored analysis summary with actionable next steps."}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ── RIGHT: context in scope ──────────────────────────────────────── */}
      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Context in scope</span>
          <h2>{mode === "compare" ? "What changed" : "What the AI can see"}</h2>
        </div>

        {mode === "compare" ? (
          <CompareContextPanel runs={compareRuns} />
        ) : selectedRun ? (
          <div className="stack">
            <div className="run-card">
              <h3>Parameters</h3>
              <pre className="mono">{JSON.stringify(selectedRun.params, null, 2)}</pre>
            </div>
            <div className="run-card">
              <h3>Stored results</h3>
              <pre className="mono">{JSON.stringify(selectedRun.results, null, 2)}</pre>
            </div>
            <div className="run-card">
              <h3>Artifacts</h3>
              <div className="template-list">
                {selectedRun.artifacts.map((artifact) => {
                  const bytes = (artifact as { sizeBytes?: number }).sizeBytes ?? (artifact.metadata as Record<string, unknown> | undefined)?.size_bytes;
                  return (
                    <div className="data-row" key={artifact.id}>
                      <strong>{artifact.label}</strong>
                      <div className="run-meta">
                        <span>{artifact.kind}</span>
                        {typeof bytes === "number" ? <span>{formatBytes(bytes)}</span> : null}
                        <code>{artifact.path}</code>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <strong>Waiting for a run</strong>
            <p>The right rail becomes the explicit AI context ledger once a run is selected.</p>
          </div>
        )}
      </div>
    </div>
  );
}
