import type { ReactNode } from "react";

type PanelProps = {
  title?: string;
  eyebrow?: string;
  children: ReactNode;
  className?: string;
};

export function Panel({ title, eyebrow, children, className }: PanelProps) {
  return (
    <section className={`panel ${className ?? ""}`.trim()}>
      {(eyebrow || title) && (
        <header className="panel-header">
          {eyebrow ? <span className="panel-eyebrow">{eyebrow}</span> : null}
          {title ? <h2>{title}</h2> : null}
        </header>
      )}
      {children}
    </section>
  );
}
