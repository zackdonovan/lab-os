"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";

import type { RunRecord } from "@/lib/labframe/types";

type HistoryConsoleProps = {
  runs: RunRecord[];
};

export function HistoryConsole({ runs }: HistoryConsoleProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const deferredQuery = useDeferredValue(query);

  const filteredRuns = runs.filter((run) => {
    const matchesQuery =
      deferredQuery.length === 0 ||
      [run.title, run.experimentName, run.instrumentName, run.notes, ...run.tags]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(deferredQuery.toLowerCase());

    const matchesStatus = statusFilter === "all" || run.status === statusFilter;

    return matchesQuery && matchesStatus;
  });

  return (
    <div className="history-grid">
      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Saved views</span>
          <h2>Run trail navigator</h2>
        </div>
        <div className="form-stack">
          <div className="field">
            <label htmlFor="history-query">Search runs, tags, notes, instruments</label>
            <input
              id="history-query"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="battery drift, scope1, baseline..."
            />
          </div>
          <div className="field">
            <label htmlFor="history-status">Status</label>
            <select
              id="history-status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="running">Running</option>
              <option value="queued">Queued</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div className="notice">
            {filteredRuns.length} run(s) visible. This page is designed to become the
            lab’s replayable audit trail once Supabase-backed filters and analysis search
            are populated.
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Timeline + table</span>
          <h2>Recent history</h2>
        </div>
        <div className="table-shell">
          <table>
            <thead>
              <tr>
                <th>Run</th>
                <th>Experiment</th>
                <th>Status</th>
                <th>Source</th>
                <th>Artifacts</th>
                <th>Open</th>
              </tr>
            </thead>
            <tbody>
              {filteredRuns.map((run) => (
                <tr key={run.id}>
                  <td>
                    <strong>{run.title}</strong>
                    <div className="run-meta">
                      <span>{new Date(run.createdAt).toLocaleString()}</span>
                      {run.instrumentName ? <span>{run.instrumentName}</span> : null}
                    </div>
                  </td>
                  <td>{run.experimentName}</td>
                  <td>{run.status}</td>
                  <td>{run.source}</td>
                  <td>{run.artifacts.length}</td>
                  <td>
                    <Link className="inline-button" href={`/runs/${run.id}`}>
                      Review
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
