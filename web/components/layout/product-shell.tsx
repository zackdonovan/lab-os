import Link from "next/link";
import type { ReactNode } from "react";

import { ThemeToggle } from "@/components/ui/theme-toggle";
import type { Viewer, WorkspaceRecord } from "@/lib/labframe/types";

type ProductShellProps = {
  viewer: Viewer;
  workspace: WorkspaceRecord;
  mode: "legacy" | "supabase";
  children: ReactNode;
};

const navItems = [
  { href: "/app", label: "Projects" },
  { href: "/app/projects/new", label: "New project" },
  { href: "/settings", label: "Settings" },
] as const;

export function ProductShell({
  viewer,
  workspace,
  children
}: ProductShellProps) {
  return (
    <div className="product-shell">
      <aside className="product-sidebar">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark">LF</span>
          <div>
            <strong>Labframe</strong>
            <span>← Back to home</span>
          </div>
        </Link>

        <div className="workspace-card">
          <span className="sidebar-label">Workspace</span>
          <h1>{workspace.name}</h1>
          <p>{workspace.domain ?? "Personal workspace"}</p>
        </div>

        <nav className="product-nav" aria-label="Product navigation">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div style={{ marginTop: "auto" }}>
          <ThemeToggle />
        </div>
      </aside>

      <main className="product-main">{children}</main>
    </div>
  );
}
