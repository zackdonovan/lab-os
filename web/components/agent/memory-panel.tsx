"use client";

import { useState, useEffect } from "react";
import type { MemoryRecord, MemoryType } from "@/lib/labframe/types";

type MemoryPanelProps = {
  projectId: string;
};

const MEMORY_TYPES: { value: MemoryType | "all"; label: string }[] = [
  { value: "all", label: "All types" },
  { value: "experiment_result", label: "Experiment Results" },
  { value: "error_fix", label: "Error Fixes" },
  { value: "finding", label: "Findings" },
  { value: "model_checkpoint", label: "Checkpoints" },
  { value: "dataset_info", label: "Datasets" },
  { value: "code_snippet", label: "Code Snippets" },
];

function importanceStars(n: number) {
  return "★".repeat(n) + "☆".repeat(5 - n);
}

function typeLabel(type: MemoryType) {
  return MEMORY_TYPES.find(t => t.value === type)?.label ?? type;
}

function metaForMemory(mem: MemoryRecord): string[] {
  const parts: string[] = [];
  if (mem.type === "experiment_result" && mem.data) {
    const d = mem.data as Record<string, unknown>;
    if (d.metrics && typeof d.metrics === "object") {
      const metrics = d.metrics as Record<string, number>;
      parts.push(...Object.entries(metrics).map(([k, v]) => `${k}: ${typeof v === "number" ? v.toFixed(4) : v}`));
    }
    if (d.duration_s) parts.push(`${Math.round(Number(d.duration_s) / 60)}min`);
    if (d.model) parts.push(String(d.model));
  }
  if (mem.type === "error_fix" && mem.data) {
    const d = mem.data as Record<string, unknown>;
    if (d.error_type) parts.push(String(d.error_type));
  }
  if (mem.type === "model_checkpoint" && mem.data) {
    const d = mem.data as Record<string, unknown>;
    if (d.modal_volume) parts.push(`vol: ${d.modal_volume}`);
  }
  return parts;
}

export function MemoryPanel({ projectId }: MemoryPanelProps) {
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<MemoryType | "all">("all");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 400);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const params = new URLSearchParams({ limit: "50" });
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (debouncedQuery) params.set("q", debouncedQuery);
      const res = await fetch(`/api/projects/${projectId}/memories?${params}`);
      if (res.ok) {
        const { memories: m } = (await res.json()) as { memories: MemoryRecord[] };
        setMemories(m ?? []);
      }
      setLoading(false);
    }
    load();
  }, [projectId, typeFilter, debouncedQuery]);

  return (
    <div className="mp-shell">
      <div className="mp-toolbar">
        <select
          className="as-select"
          value={typeFilter}
          onChange={e => setTypeFilter(e.target.value as MemoryType | "all")}
        >
          {MEMORY_TYPES.map(t => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <input
          className="mp-search"
          placeholder="Search memories…"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </div>

      {loading ? (
        <p className="mp-empty">Loading…</p>
      ) : memories.length === 0 ? (
        <p className="mp-empty">No memories yet. They&apos;ll appear after agent sessions complete.</p>
      ) : (
        <div className="mp-list">
          {memories.map(mem => {
            const meta = metaForMemory(mem);
            return (
              <div key={mem.id} className="mp-card">
                <div className="mp-card-header">
                  <span className="mp-stars">{importanceStars(mem.importance ?? 3)}</span>
                  <span className="mp-type-badge">{typeLabel(mem.type)}</span>
                </div>
                <p className="mp-card-title">{mem.title}</p>
                {meta.length > 0 && (
                  <p className="mp-meta">{meta.join(" · ")}</p>
                )}
                {mem.content && (
                  <p className="mp-content">{mem.content}</p>
                )}
                {mem.tags && mem.tags.length > 0 && (
                  <div className="mp-tags">
                    {mem.tags.map(tag => (
                      <span key={tag} className="mp-tag">{tag}</span>
                    ))}
                  </div>
                )}
                <p className="mp-date">{new Date(mem.createdAt).toLocaleDateString()}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
