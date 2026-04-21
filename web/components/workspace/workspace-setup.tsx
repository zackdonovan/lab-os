"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type WorkspaceType = "personal" | "lab" | "invite";

const options: { id: WorkspaceType; title: string; description: string }[] = [
  {
    id: "personal",
    title: "Personal workspace",
    description: "Just you. Good for individual researchers or trying Labframe solo before bringing in the lab."
  },
  {
    id: "lab",
    title: "Lab workspace",
    description: "A shared workspace for your whole lab. You'll be the owner and can invite members after orientation."
  },
  {
    id: "invite",
    title: "Join an existing lab",
    description: "Someone from your lab invited you. Paste the invite token below to join their workspace."
  }
];

export function WorkspaceSetup() {
  const router = useRouter();
  const [type, setType] = useState<WorkspaceType>("lab");
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (type === "invite") {
      if (!token.trim()) {
        setError("Paste your invite token to continue.");
        return;
      }
      startTransition(async () => {
        const res = await fetch(`/api/invites/accept`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: token.trim() })
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({})) as { error?: string };
          setError(body.error ?? "Invalid or expired invite token.");
          return;
        }
        router.push("/onboarding");
      });
      return;
    }

    const workspaceName = name.trim();
    if (!workspaceName) {
      setError("Give your workspace a name to continue.");
      return;
    }

    startTransition(async () => {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, name: workspaceName })
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        setError(body.error ?? "Something went wrong creating your workspace.");
        return;
      }

      router.push("/onboarding");
    });
  }

  const namePlaceholder = type === "lab" ? "Nguyen Lab" : "My Research";

  return (
    <form className="setup-form" onSubmit={handleSubmit}>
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
            placeholder={namePlaceholder}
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
        {isPending ? "Setting up…" : "Continue →"}
      </button>

      <p className="setup-note">
        Next: Orient the workspace so the AI knows your research area and experiment types.
      </p>
    </form>
  );
}
