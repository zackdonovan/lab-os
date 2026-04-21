import Link from "next/link";

import { WorkspaceSetup } from "@/components/workspace/workspace-setup";

export default function WorkspaceNewPage() {
  return (
    <main className="setup-shell">
      <nav className="setup-nav">
        <Link href="/" className="lp-logo">
          <span className="lp-mark">LF</span>
          <strong>Labframe</strong>
        </Link>
        <span className="setup-step">Step 1 of 3 — Workspace</span>
      </nav>

      <div className="setup-body">
        <div className="setup-header">
          <h1 className="setup-h1">Set up your workspace.</h1>
          <p className="setup-sub">
            A workspace holds your experiments, templates, and team.
            You can always add members or change the name later.
          </p>
        </div>
        <WorkspaceSetup />
      </div>
    </main>
  );
}
