import type { ReactNode } from "react";
import type { Metadata } from "next";

import "@/app/globals.css";

export const metadata: Metadata = {
  title: "Labframe — AI-native research workspaces",
  description:
    "Labframe gives labs a persistent workspace for every experiment — with AI that plans, troubleshoots, summarizes, and drafts handoffs. Used in UC Berkeley and Stanford labs."
};

export default function RootLayout({
  children
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      {/* Apply saved theme before first paint to prevent flash */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(function(){var t=localStorage.getItem('theme')||'dark';document.documentElement.dataset.theme=t;})();` }} />
      </head>
      <body className="app-root">{children}</body>
    </html>
  );
}
