"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";

type IntegrationRow = {
  id: string;
  status: string;
  config: { owner: string; repo: string; branch: string };
  onboarding_session_id: string | null;
  has_token: boolean;
  updated_at: string;
};

type RepoCard = {
  id: string;
  integration_id: string;
  markdown: string;
  updated_at: string;
};

export function GithubPanel({ projectId }: { projectId: string }) {
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [cards, setCards] = useState<RepoCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [owner, setOwner] = useState("");
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [pat, setPat] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/projects/${projectId}/integrations/github`);
    if (res.ok) {
      const data = await res.json() as { integrations: IntegrationRow[]; cards: RepoCard[] };
      setIntegrations(data.integrations ?? []);
      setCards(data.cards ?? []);
    }
    setLoading(false);
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  // Poll while an onboarding session is running
  const hasRunning = integrations.some(i =>
    i.status === "connected" && i.onboarding_session_id && !cards.find(c => c.integration_id === i.id)
  );
  useEffect(() => {
    if (!hasRunning) return;
    const interval = setInterval(load, 4000);
    return () => clearInterval(interval);
  }, [hasRunning, load]);

  async function connect() {
    if (!owner || !repo || !pat) return;
    setConnecting(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/integrations/github`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, branch: branch || "main", pat }),
      });
      if (!res.ok) {
        const { error: err } = await res.json().catch(() => ({ error: "Connect failed" })) as { error?: string };
        throw new Error(err ?? "Connect failed");
      }
      setShowForm(false);
      setOwner(""); setRepo(""); setBranch("main"); setPat("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connect failed");
    } finally {
      setConnecting(false);
    }
  }

  async function disconnect(integrationId: string) {
    await fetch(`/api/projects/${projectId}/integrations/github?integration_id=${integrationId}`, {
      method: "DELETE",
    });
    await load();
  }

  if (loading) return null;

  return (
    <div className="gh-panel">
      <div className="gh-panel-header">
        <div>
          <h3 className="gh-panel-title">
            <span className="gh-icon">⚙</span> GitHub Repositories
          </h3>
          <p className="gh-panel-desc">
            Connect a repo. An onboarding agent will read it, research related papers, and build a Repo Context Card that every subagent inherits.
          </p>
        </div>
        {!showForm && (
          <button className="primary-button" style={{ fontSize: "0.82rem" }} onClick={() => setShowForm(true)}>
            + Connect repo
          </button>
        )}
      </div>

      {showForm && (
        <div className="gh-form">
          <div className="gh-form-grid">
            <label className="gh-field">
              <span>Owner</span>
              <input className="gh-input" placeholder="e.g. huggingface" value={owner} onChange={e => setOwner(e.target.value)} />
            </label>
            <label className="gh-field">
              <span>Repo</span>
              <input className="gh-input" placeholder="e.g. transformers" value={repo} onChange={e => setRepo(e.target.value)} />
            </label>
            <label className="gh-field">
              <span>Branch</span>
              <input className="gh-input" placeholder="main" value={branch} onChange={e => setBranch(e.target.value)} />
            </label>
            <label className="gh-field gh-field-full">
              <span>Personal access token (scopes: repo, read:org)</span>
              <input
                className="gh-input"
                type="password"
                placeholder="github_pat_..."
                value={pat}
                onChange={e => setPat(e.target.value)}
              />
            </label>
          </div>
          {error && <div className="notice notice-danger" style={{ fontSize: "0.82rem" }}>{error}</div>}
          <div className="gh-form-actions">
            <button className="ghost-link" onClick={() => { setShowForm(false); setError(null); }}>Cancel</button>
            <button
              className="primary-button"
              disabled={connecting || !owner || !repo || !pat}
              onClick={connect}
            >
              {connecting ? "Connecting…" : "Connect & start onboarding →"}
            </button>
          </div>
        </div>
      )}

      {integrations.length === 0 && !showForm && (
        <p className="gh-empty">No repositories connected yet.</p>
      )}

      {integrations.map(i => {
        const card = cards.find(c => c.integration_id === i.id);
        const onboarding = !card && i.onboarding_session_id;
        return (
          <div key={i.id} className="gh-integration">
            <div className="gh-integration-head">
              <div>
                <strong>{i.config.owner}/{i.config.repo}</strong>
                <span className="gh-branch">branch: {i.config.branch}</span>
              </div>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                {onboarding && (
                  <Link
                    href={`/app/projects/${projectId}/agent`}
                    className="sc-link-btn"
                    style={{ fontSize: "0.78rem" }}
                  >
                    Watch onboarding →
                  </Link>
                )}
                <button className="ghost-link" style={{ fontSize: "0.76rem", color: "rgba(200,60,60,0.7)" }} onClick={() => disconnect(i.id)}>
                  Disconnect
                </button>
              </div>
            </div>

            {onboarding && !card && (
              <div className="gh-status gh-status-onboarding">
                <span className="sc-pulse-dot" />
                <span>Onboarding agent is exploring the repo and researching related papers…</span>
              </div>
            )}

            {card && (
              <details className="gh-card" open>
                <summary className="gh-card-summary">Repo Context Card — updated {new Date(card.updated_at).toLocaleString()}</summary>
                <pre className="gh-card-md">{card.markdown}</pre>
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}
