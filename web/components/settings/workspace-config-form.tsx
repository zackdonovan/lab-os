"use client";

import { useState, useTransition } from "react";

type WorkspaceConfigFormProps = {
  workspaceId: string;
  initialConfig: Record<string, string>;
};

export function WorkspaceConfigForm({ workspaceId, initialConfig }: WorkspaceConfigFormProps) {
  const [context, setContext] = useState<string>(initialConfig.context ?? "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/workspaces/${workspaceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: { context } }),
      });
      if (!res.ok) {
        setError("Failed to save. Try again.");
      } else {
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      }
    });
  }

  return (
    <form className="form-stack" onSubmit={handleSubmit}>
      <div className="field">
        <textarea
          id="lab-context"
          rows={7}
          placeholder="Describe your lab — include your institution, research area, typical experiment types (qPCR, flow cytometry, etc.), instruments and platforms, team composition, and preferred output style. This context is used by the AI across all projects."
          value={context}
          onChange={(e) => setContext(e.target.value)}
          style={{ resize: "vertical" }}
        />
      </div>

      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
        <button className="primary-button" type="submit" disabled={isPending} style={{ fontSize: "0.88rem", padding: "10px 18px" }}>
          {isPending ? "Saving…" : "Save changes"}
        </button>
        {saved && <span style={{ fontSize: "0.84rem", color: "var(--accent)" }}>Saved ✓</span>}
        {error && <span style={{ fontSize: "0.84rem", color: "#f08878" }}>{error}</span>}
      </div>
    </form>
  );
}
