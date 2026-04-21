import Link from "next/link";
import type { ReactNode } from "react";

import { StatusPill } from "@/components/ui/status-pill";
import type { Viewer, WorkspaceRecord } from "@/lib/labframe/types";

type ProductShellProps = {
  viewer: Viewer;
  workspace: WorkspaceRecord;
  mode: "legacy" | "supabase";
  children: ReactNode;
};

const navItems = [
  { href: "/app", label: "Home" },
  { href: "/app#projects", label: "Experiments" },
  { href: "/app#templates", label: "Templates" },
  { href: "/journey", label: "Journey" },
  { href: "/onboarding", label: "Orientation" },
  { href: "/connectors", label: "Instruments" },
  { href: "/settings", label: "Settings" }
] as const;

export function ProductShell({
  viewer,
  workspace,
  mode,
  children
}: ProductShellProps) {
  return (
    <div className="product-shell">
      <aside className="product-sidebar">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark">LF</span>
          <div>
            <strong>Labframe</strong>
            <span>AI-native operating layer for modern labs</span>
          </div>
        </Link>

        <div className="workspace-card">
          <span className="sidebar-label">Workspace</span>
          <h1>{workspace.name}</h1>
          <p>{workspace.institution ?? workspace.domain}</p>
          <div className="workspace-metrics">
            <div>
              <strong>{workspace.activeExperiments}</strong>
              <span>projects</span>
            </div>
            <div>
              <strong>{workspace.activeRuns}</strong>
              <span>active sessions</span>
            </div>
            <div>
              <strong>{workspace.memberCount}</strong>
              <span>members</span>
            </div>
          </div>
        </div>

        <nav className="product-nav" aria-label="Product navigation">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="sidebar-footer">
          <StatusPill tone={mode === "supabase" ? "success" : "warning"}>
            {mode === "supabase" ? "Supabase connected" : "Legacy demo mode"}
          </StatusPill>
          <p>
            {viewer.authenticated
              ? `Signed in as ${viewer.email ?? viewer.name ?? "workspace member"}`
              : "Sign in to use invite-only workspace data and Supabase-backed actions."}
          </p>
        </div>
      </aside>

      <main className="product-main">{children}</main>
    </div>
  );
}
