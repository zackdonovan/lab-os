"use client";

import { useState, useEffect, useRef, useTransition, useCallback } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { IntegrationFieldDefinition } from "@/lib/labframe/integrations";

type RunFile = {
  id: string;
  filename: string;
  storage_path: string;
  file_size: number;
  mime_type: string;
};

type Run = {
  id: string;
  title: string;
  description: string;
  status: string;
  ai_analysis: string | null;
  ai_analysis_status: string;
  metrics: Record<string, unknown>;
  created_at: string;
  fileCount: number;
  section_id?: string | null;
  integration_slug?: string | null;
};

type ExperimentLogSectionProps = {
  projectId: string;
  activityLabel: string;
  projectContext?: string;
  sectionId?: string;
  integrationSlug?: string;
  recordLabel?: string;
  recordLabelPlural?: string;
  acceptedData?: string[];
  suggestedFields?: IntegrationFieldDefinition[];
};

function formatBytes(bytes: number) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function getMetricPreview(metrics: Record<string, unknown>) {
  return Object.entries(metrics)
    .filter(([, value]) => typeof value === "string" || typeof value === "number")
    .slice(0, 4);
}

function coerceMetricValue(field: IntegrationFieldDefinition, value: string) {
  if (field.inputType === "number") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

export function ExperimentLogSection({
  projectId,
  activityLabel,
  projectContext,
  sectionId,
  integrationSlug,
  recordLabel,
  recordLabelPlural,
  acceptedData = [],
  suggestedFields = [],
}: ExperimentLogSectionProps) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedFiles, setExpandedFiles] = useState<Record<string, RunFile[]>>({});
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newStatus, setNewStatus] = useState("complete");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [uploadProgress, setUploadProgress] = useState<string>("");
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const singularLabel = recordLabel ?? activityLabel;
  const pluralLabel = recordLabelPlural ?? `${singularLabel}s`;

  const loadRuns = useCallback(async () => {
    const params = new URLSearchParams();
    if (sectionId) params.set("sectionId", sectionId);
    const query = params.toString();
    const res = await fetch(`/api/projects/${projectId}/runs${query ? `?${query}` : ""}`);
    if (res.ok) {
      const data = await res.json() as { runs: Run[] };
      setRuns(data.runs);
    }
    setLoading(false);
  }, [projectId, sectionId]);

  useEffect(() => { loadRuns(); }, [loadRuns]);

  async function loadFiles(runId: string) {
    if (expandedFiles[runId]) return;
    const res = await fetch(`/api/projects/${projectId}/runs/${runId}/files`);
    if (res.ok) {
      const data = await res.json() as { files: RunFile[] };
      setExpandedFiles(prev => ({ ...prev, [runId]: data.files }));
    }
  }

  function toggleExpand(runId: string) {
    if (expandedId === runId) {
      setExpandedId(null);
    } else {
      setExpandedId(runId);
      loadFiles(runId);
    }
  }

  // Drag-and-drop
  function onDragOver(e: React.DragEvent) { e.preventDefault(); }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files);
    setPendingFiles(prev => [...prev, ...dropped]);
  }
  function onFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    setPendingFiles(prev => [...prev, ...picked]);
  }

  async function submitRun() {
    if (!newTitle.trim()) return;
    startTransition(async () => {
      // 1. Create the run record
      const res = await fetch(`/api/projects/${projectId}/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDescription,
          status: newStatus,
          metrics: Object.fromEntries(
            suggestedFields
              .map((field) => [field.key, fieldValues[field.key]])
              .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
              .map(([key, value]) => {
                const field = suggestedFields.find((item) => item.key === key)!;
                return [key, coerceMetricValue(field, value as string)];
              })
          ),
          sectionId,
          integrationSlug,
        }),
      });
      if (!res.ok) return;
      const { runId } = await res.json() as { runId: string };

      // 2. Upload files to Supabase Storage directly from browser
      const supabase = getSupabaseBrowserClient();
      for (const file of pendingFiles) {
        const path = `${projectId}/${runId}/${file.name}`;
        setUploadProgress(`Uploading ${file.name}…`);
        if (supabase) {
          const { error } = await supabase.storage.from("run-data").upload(path, file, { upsert: true });
          if (error) { setUploadProgress(`Upload failed: ${file.name}`); continue; }
        }
        // Record metadata
        await fetch(`/api/projects/${projectId}/runs/${runId}/files`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: file.name,
            storagePath: path,
            fileSize: file.size,
            mimeType: file.type || "application/octet-stream",
            sectionId,
            integrationSlug,
          }),
        });
      }
      setUploadProgress("");

      // 3. Reset form
      setCreating(false);
      setNewTitle("");
      setNewDescription("");
      setPendingFiles([]);
      setFieldValues({});
      await loadRuns();
    });
  }

  async function analyzeRun(runId: string) {
    setAnalyzing(runId);
    const res = await fetch(`/api/projects/${projectId}/runs/${runId}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceContext: projectContext }),
    });
    if (res.ok) {
      await loadRuns();
      // Reload files for this run
      setExpandedFiles(prev => { const n = { ...prev }; delete n[runId]; return n; });
      await loadFiles(runId);
    }
    setAnalyzing(null);
  }

  const Label = singularLabel.charAt(0).toUpperCase() + singularLabel.slice(1);
  const pluralLabelDisplay = pluralLabel.charAt(0).toUpperCase() + pluralLabel.slice(1);
  const acceptedDataHint = acceptedData.length > 0
    ? acceptedData.join(", ")
    : "CSV, JSON, binary, ROS bags, images";

  return (
    <div className="els-shell">
      {loading && <p className="pw-section-empty">Loading {pluralLabel}…</p>}

      {!loading && runs.length === 0 && !creating && (
        <p className="pw-section-empty">No {pluralLabel} logged yet.</p>
      )}

      {runs.map(run => (
        <div
          key={run.id}
          className={`els-run-card ${expandedId === run.id ? "els-run-card-open" : ""}`}
          draggable
          onDragStart={e => {
            e.dataTransfer.setData(
              "application/labframe-run",
              JSON.stringify({ id: run.id, title: run.title })
            );
            e.dataTransfer.effectAllowed = "copy";
          }}
        >
          <button className="els-run-header" onClick={() => toggleExpand(run.id)}>
            <div className="els-run-meta">
              <span className={`els-status els-status-${run.status}`}>{run.status}</span>
              <strong className="els-run-title">{run.title}</strong>
              <span className="els-run-date">{new Date(run.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
              {run.fileCount > 0 && <span className="els-file-badge">{run.fileCount} file{run.fileCount !== 1 ? "s" : ""}</span>}
            </div>
            <span className="els-chevron">{expandedId === run.id ? "▲" : "▼"}</span>
          </button>

          {expandedId === run.id && (
            <div className="els-run-body">
              {run.description && <p className="els-run-desc">{run.description}</p>}

              {getMetricPreview(run.metrics).length > 0 && (
                <div className="els-metric-grid">
                  {getMetricPreview(run.metrics).map(([key, value]) => (
                    <div key={key} className="els-metric-pill">
                      <span>{key}</span>
                      <strong>{String(value)}</strong>
                    </div>
                  ))}
                </div>
              )}

              {/* Files */}
              {(expandedFiles[run.id] ?? []).length > 0 && (
                <div className="els-files">
                  {(expandedFiles[run.id] ?? []).map(f => (
                    <div key={f.id} className="els-file-item">
                      <span className="els-file-icon">📄</span>
                      <span className="els-file-name">{f.filename}</span>
                      <span className="els-file-size">{formatBytes(f.file_size)}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* AI Analysis */}
              {run.ai_analysis_status === "complete" && run.ai_analysis && (
                <div className="els-analysis">
                  <span className="els-analysis-label">AI Analysis</span>
                  <p>{run.ai_analysis}</p>
                </div>
              )}

              {run.ai_analysis_status === "pending" && (
                <p className="pw-section-empty">Analyzing…</p>
              )}

              <div className="els-run-actions">
                <button
                  className="pw-analysis-cta"
                  onClick={() => analyzeRun(run.id)}
                  disabled={analyzing === run.id || run.ai_analysis_status === "pending"}
                >
                  {analyzing === run.id ? "Analyzing…" : run.ai_analysis ? "Re-analyze" : "Analyze with AI →"}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      {/* New run form */}
      {creating ? (
        <div className="els-new-form">
          <input
            className="pw-section-title-input"
            placeholder={`${Label} title…`}
            value={newTitle}
            onChange={e => setNewTitle(e.target.value)}
            autoFocus
          />
          <textarea
            className="pw-section-content-input"
            rows={3}
            placeholder="Describe what you observed, measured, or produced…"
            value={newDescription}
            onChange={e => setNewDescription(e.target.value)}
          />

          {suggestedFields.length > 0 && (
            <div className="els-field-grid">
              {suggestedFields.map((field) => (
                <label key={field.key} className="els-field-card">
                  <span className="els-field-label">{field.label}</span>
                  {field.inputType === "select" ? (
                    <select
                      className="els-status-select"
                      value={fieldValues[field.key] ?? ""}
                      onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    >
                      <option value="">Select…</option>
                      {(field.options ?? []).map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="pw-section-title-input"
                      type={field.inputType === "number" ? "number" : "text"}
                      placeholder={field.placeholder}
                      value={fieldValues[field.key] ?? ""}
                      onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    />
                  )}
                  {field.helpText && <small className="els-field-help">{field.helpText}</small>}
                </label>
              ))}
            </div>
          )}

          <select
            className="els-status-select"
            value={newStatus}
            onChange={e => setNewStatus(e.target.value)}
          >
            <option value="draft">Draft</option>
            <option value="complete">Complete</option>
            <option value="failed">Failed</option>
          </select>

          {/* Drag-and-drop zone */}
          <div
            ref={dropRef}
            className={`els-drop-zone ${pendingFiles.length > 0 ? "els-drop-zone-active" : ""}`}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            {pendingFiles.length === 0 ? (
              <>
                <span className="els-drop-icon">⬆</span>
                <span>Drop files or click to attach data</span>
                <span className="els-drop-hint">{acceptedDataHint} — up to 5 GB per file</span>
              </>
            ) : (
              <div className="els-pending-files">
                {pendingFiles.map((f, i) => (
                  <div key={i} className="els-file-item">
                    <span className="els-file-name">{f.name}</span>
                    <span className="els-file-size">{formatBytes(f.size)}</span>
                    <button className="ghost-link" onClick={e => { e.stopPropagation(); setPendingFiles(prev => prev.filter((_, j) => j !== i)); }}>✕</button>
                  </div>
                ))}
                <span className="els-drop-hint" style={{ textAlign: "center" }}>Click or drop more files</span>
              </div>
            )}
          </div>
          <input ref={fileInputRef} type="file" multiple style={{ display: "none" }} onChange={onFileInput} />

          {uploadProgress && <p className="els-upload-progress">{uploadProgress}</p>}

          <div style={{ display: "flex", gap: "8px" }}>
            <button className="primary-button" style={{ fontSize: "0.84rem", padding: "9px 18px" }} onClick={submitRun} disabled={!newTitle.trim() || isPending}>
              {isPending ? (uploadProgress || "Saving…") : `Log ${singularLabel}`}
            </button>
            <button
              className="secondary-button"
              style={{ fontSize: "0.84rem", padding: "9px 18px" }}
              onClick={() => {
                setCreating(false);
                setPendingFiles([]);
                setFieldValues({});
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button className="pw-log-add-btn" onClick={() => setCreating(true)}>
          + Log {singularLabel}
        </button>
      )}
    </div>
  );
}
