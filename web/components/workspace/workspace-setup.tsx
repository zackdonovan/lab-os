"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type WorkspaceType = "personal" | "lab" | "invite";
type Step = "setup" | "config";

const options: { id: WorkspaceType; title: string; description: string }[] = [
  {
    id: "personal",
    title: "Personal workspace",
    description: "Just you. Good for individual researchers or trying Labframe solo.",
  },
  {
    id: "lab",
    title: "Lab workspace",
    description: "A shared workspace for your whole lab. You'll be the owner and can invite members.",
  },
  {
    id: "invite",
    title: "Join an existing lab",
    description: "Someone from your lab invited you. Paste the invite token to join.",
  },
];


export function WorkspaceSetup() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("setup");
  const [workspaceId, setWorkspaceId] = useState("");

  // Step 1
  const [type, setType] = useState<WorkspaceType>("lab");
  const [name, setName] = useState("");
  const [token, setToken] = useState("");

  // Step 2
  const [labContext, setLabContext] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSetupSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (type === "invite") {
      if (!token.trim()) { setError("Paste your invite token to continue."); return; }
      startTransition(async () => {
        const res = await fetch("/api/invites/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: token.trim() }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({})) as { error?: string };
          setError(body.error ?? "Invalid or expired invite token.");
          return;
        }
        router.push("/app/projects/new");
      });
      return;
    }

    if (!name.trim()) { setError("Give your workspace a name to continue."); return; }

    startTransition(async () => {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, name: name.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        setError(body.error ?? "Something went wrong creating your workspace.");
        return;
      }
      const { workspaceId: id } = (await res.json()) as { workspaceId: string };
      setWorkspaceId(id);
      setStep("config");
    });
  }

  function handleConfigSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/workspaces/${workspaceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: { context: labContext } }),
      });
      if (!res.ok) {
        setError("Couldn't save configuration — you can update it later in Settings.");
      }
      router.push("/app/projects/new");
    });
  }

  // ── Step 1: workspace type + name ────────────────────────────────────────────

  if (step === "setup") {
    return (
      <form className="setup-form" onSubmit={handleSetupSubmit}>
        <div className="setup-options">
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`setup-option ${type === opt.id ? "setup-option-active" : ""}`}
              onClick={() => setType(opt.id)}
            >
              <strong>{opt.title}</strong>
              <span>{opt.description}</span>
            </button>
          ))}
        </div>

        {type !== "invite" ? (
          <div className="setup-field">
            <label htmlFor="workspace-name">Workspace name</label>
            <input
              id="workspace-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={type === "lab" ? "Nguyen Lab" : "My Research"}
              autoFocus
            />
          </div>
        ) : (
          <div className="setup-field">
            <label htmlFor="invite-token">Invite token</label>
            <input
              id="invite-token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste token from your invite email"
              autoFocus
            />
          </div>
        )}

        {error && <div className="setup-error">{error}</div>}

        <button className="setup-submit" type="submit" disabled={isPending}>
          {isPending ? "Creating…" : "Continue →"}
        </button>
      </form>
    );
  }

  // ── Step 2: workspace configuration ─────────────────────────────────────────

  return (
    <form className="setup-form" onSubmit={handleConfigSubmit}>
      <div className="setup-config-intro">
        <p>Tell us about your lab so the AI has context before you start your first project.</p>
        <span>All fields are optional — you can update these any time in Settings.</span>
      </div>

      <div className="setup-config-fields">
        <div className="setup-field">
          <textarea
            id="lab-context"
            rows={8}
            placeholder="Describe your lab — include your institution, research area, typical experiment types (qPCR, flow cytometry, etc.), instruments and platforms, team composition, and preferred output style. This context is used by the AI across all projects."
            value={labContext}
            onChange={(e) => setLabContext(e.target.value)}
            style={{ resize: "vertical" }}
            autoFocus
          />
        </div>
      </div>

      {error && <div className="setup-error">{error}</div>}

      <div style={{ display: "flex", gap: "10px" }}>
        <button className="setup-submit" type="submit" disabled={isPending}>
          {isPending ? "Saving…" : "Save and continue →"}
        </button>
        <button
          className="secondary-button"
          type="button"
          style={{ fontSize: "0.84rem" }}
          onClick={() => router.push("/app/projects/new")}
        >
          Skip for now
        </button>
      </div>
    </form>
  );
}
