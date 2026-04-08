"use client";

import { useState, useTransition } from "react";

import type { ExperimentRecord, RunRecord } from "@/lib/labframe/types";

type AnalyzeStudioProps = {
  workspaceId: string;
  experiments: ExperimentRecord[];
  runs: RunRecord[];
};

export function AnalyzeStudio({
  workspaceId,
  experiments,
  runs
}: AnalyzeStudioProps) {
  const [selectedExperimentId, setSelectedExperimentId] = useState(
    experiments[0]?.id ?? ""
  );
  const [selectedRunId, setSelectedRunId] = useState(runs[0]?.id ?? "");
  const [notes, setNotes] = useState("");
  const [question, setQuestion] = useState(
    "What do these artifacts and parameters suggest I should watch next?"
  );
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedRun = runs.find((run) => run.id === selectedRunId) ?? runs[0];

  return (
    <div className="analyze-grid">
      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Intake rail</span>
          <h2>Upload or attach context</h2>
        </div>
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            setStatus(null);

            const formData = new FormData(event.currentTarget);
            formData.set("workspaceId", workspaceId);

            startTransition(async () => {
              const response = await fetch("/api/runs", {
                method: "POST",
                body: formData
              });

              if (!response.ok) {
                setError("Unable to create a run from this upload yet.");
                return;
              }

              const payload = (await response.json()) as { run: RunRecord };
              setStatus(
                `Created ${payload.run.title}. Open the Run Trail to see the persisted record.`
              );
              setSelectedRunId(payload.run.id);
            });
          }}
        >
          <div className="field">
            <label htmlFor="experimentId">Experiment template</label>
            <select
              id="experimentId"
              name="experimentId"
              value={selectedExperimentId}
              onChange={(event) => setSelectedExperimentId(event.target.value)}
            >
              {experiments.map((experiment) => (
                <option key={experiment.id} value={experiment.id}>
                  {experiment.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="title">Run title</label>
            <input
              id="title"
              name="title"
              defaultValue={
                experiments.find((item) => item.id === selectedExperimentId)?.name ??
                "New Labframe run"
              }
            />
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
            <textarea
              id="notes"
              name="notes"
              placeholder="Capture instrument context, observed behavior, or what changed in this run."
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <div className="split-row">
            <div className="field">
              <label htmlFor="params">Parameters JSON</label>
              <textarea
                id="params"
                name="params"
                defaultValue='{"temperature_c": 25, "voltage_v": 5}'
              />
            </div>
            <div className="field">
              <label htmlFor="tags">Tags JSON</label>
              <textarea
                id="tags"
                name="tags"
                defaultValue='["baseline", "upload"]'
              />
            </div>
          </div>
          <button className="primary-button" type="submit" disabled={isPending}>
            {isPending ? "Creating run..." : "Save run context"}
          </button>
          {status ? <div className="notice notice-success">{status}</div> : null}
          {error ? <div className="notice notice-danger">{error}</div> : null}
        </form>
      </div>

      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Analysis canvas</span>
          <h2>Ask Labframe to reason over the full run</h2>
        </div>
        {selectedRun ? (
          <div className="form-stack">
            <div className="run-card">
              <h3>{selectedRun.title}</h3>
              <div className="run-meta">
                <span>{selectedRun.experimentName}</span>
                <span>{selectedRun.instrumentName ?? "No instrument attached"}</span>
                <span>{selectedRun.artifacts.length} artifact(s)</span>
              </div>
              <p className="body-copy">{selectedRun.notes || "No notes captured yet."}</p>
              <div className="chip-row">
                {selectedRun.tags.map((tag) => (
                  <span className="chip" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="question">Analysis question</label>
              <textarea
                id="question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
              />
            </div>

            <button
              className="primary-button"
              type="button"
              disabled={isPending || !selectedRun}
              onClick={() => {
                if (!selectedRun) {
                  return;
                }

                setError(null);
                startTransition(async () => {
                  const response = await fetch(`/api/runs/${selectedRun.id}/analyze`, {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ question })
                  });

                  if (!response.ok) {
                    setError("Analysis failed. Check your OpenAI or Supabase configuration.");
                    return;
                  }

                  const payload = (await response.json()) as {
                    analysis: { summary: string; recommendations: string[] };
                  };
                  setAnalysis(payload.analysis.summary);
                  setRecommendations(payload.analysis.recommendations);
                });
              }}
            >
              {isPending ? "Analyzing run..." : "Analyze this run"}
            </button>

            {analysis ? (
              <div className="notice">
                <strong>Summary</strong>
                <div>{analysis}</div>
                {recommendations.length > 0 ? (
                  <ul className="compact-list">
                    {recommendations.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : (
              <div className="empty-state">
                <strong>No AI output yet</strong>
                <p>
                  Attach artifacts, frame the question, and Labframe will generate a
                  stored analysis summary with actionable next steps.
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="empty-state">
            <strong>No run selected</strong>
            <p>Create a run from the intake rail or import your existing history.</p>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Context in scope</span>
          <h2>What the AI can see</h2>
        </div>
        {selectedRun ? (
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
                {selectedRun.artifacts.map((artifact) => (
                  <div className="data-row" key={artifact.id}>
                    <strong>{artifact.label}</strong>
                    <div className="run-meta">
                      <span>{artifact.kind}</span>
                      <code>{artifact.path}</code>
                    </div>
                  </div>
                ))}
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
