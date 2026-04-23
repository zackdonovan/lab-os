import Link from "next/link";
import type { ReactNode } from "react";

import { ThemeToggle } from "@/components/ui/theme-toggle";
import type { Viewer } from "@/lib/labframe/types";

type ProductShellProps = {
  viewer: Viewer;
  children: ReactNode;
};

const navItems = [
  { href: "/app", label: "Projects" },
  { href: "/app/projects/new", label: "New project" },
] as const;

export function ProductShell({ viewer, children }: ProductShellProps) {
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

        {viewer.authenticated && (
          <div className="workspace-card">
            <span className="sidebar-label">Signed in as</span>
            <h1>{viewer.name ?? viewer.email ?? "Researcher"}</h1>
            <p>{viewer.email ?? ""}</p>
          </div>
        )}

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
