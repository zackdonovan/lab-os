import Link from "next/link";

import { env } from "@/lib/env";
import { loadLegacyWorkspaceSnapshot } from "@/lib/labframe/legacy-data";

export default async function MarketingPage() {
  const snapshot = await loadLegacyWorkspaceSnapshot();
  const project = snapshot.projects[0];

  return (
    <main className="lp-shell">

      {/* Nav */}
      <nav className="lp-nav">
        <Link href="/" className="lp-logo">
          <span className="lp-mark">LF</span>
          <strong>Labframe</strong>
        </Link>
        <Link href="/sign-in" className="lp-cta-nav">
          Sign in
        </Link>
      </nav>

      {/* Hero */}
      <section className="lp-hero">
        <p className="lp-proof">UC Berkeley · Stanford</p>
        <h1 className="lp-h1">
          Stop re-explaining<br />your experiment.
        </h1>
        <p className="lp-sub">
          Every time you open a new chat, you spend five minutes re-explaining
          what you're working on. Labframe remembers — the protocol, the controls,
          the failed runs, all of it.
        </p>
        <Link href="/sign-in" className="lp-cta-primary">
          Sign in
        </Link>
      </section>

      {/* Product preview */}
      <section className="lp-preview">
        <div className="lp-workspace-mock">
          <div className="lp-mock-bar">
            <span className="lp-mock-dot" />
            <span className="lp-mock-dot" />
            <span className="lp-mock-dot" />
            <span className="lp-mock-title">{project.name}</span>
          </div>
          <div className="lp-mock-body">
            <div className="lp-mock-left">
              <div className="lp-mock-label">Experiment structure</div>
              {project.sections.map((s) => (
                <div className="lp-mock-section" key={s.id}>
                  <span className="lp-mock-section-title">{s.title}</span>
                  <span className="lp-mock-section-sub">{s.items[0]}</span>
                </div>
              ))}
              <div className="lp-mock-section lp-mock-section-muted">
                <span className="lp-mock-section-title">+ Add section</span>
              </div>
            </div>
            <div className="lp-mock-right">
              <div className="lp-mock-label">AI copilot — Troubleshoot</div>
              <div className="lp-mock-chat lp-mock-chat-ai">
                What failed, and what did the controls look like?
              </div>
              <div className="lp-mock-chat lp-mock-chat-user">
                Signal was lower than expected in donor 2. Controls looked noisy.
              </div>
              <div className="lp-mock-chat lp-mock-chat-ai">
                Based on your week 1 baseline and the known donor 2 viability issue —
                likely compensation drift. Recommend re-running with fresh controls
                before adjusting the staining panel.
              </div>
              <div className="lp-mock-modes">
                {project.aiModes.slice(0, 3).map((m) => (
                  <span className="lp-mock-mode" key={m.id}>{m.label}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature 1 */}
      <section className="lp-feature lp-feature-dark">
        <div className="lp-feature-inner">
          <div className="lp-feature-copy">
            <span className="lp-feature-num">01</span>
            <h2>Context that survives every session.</h2>
            <p>
              When a run fails at 11pm, you log it. When you come back Tuesday, the AI
              already knows the experiment, what changed, and what the controls showed.
              It asks the right questions — not generic ones.
            </p>
            <p>
              Sessions are separated inside a project. Initial setup, run logs,
              troubleshooting, PI prep — each gets its own focused thread. One
              experiment never bleeds into another.
            </p>
          </div>
          <div className="lp-feature-visual">
            <div className="lp-session-list">
              {project.sessions.map((s) => (
                <div className="lp-session-item" key={s.id}>
                  <div className="lp-session-type">{s.type}</div>
                  <div className="lp-session-title">{s.title}</div>
                  <div className="lp-session-summary">{s.summary}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Feature 2 */}
      <section className="lp-feature lp-feature-light">
        <div className="lp-feature-inner lp-feature-inner-reverse">
          <div className="lp-feature-copy">
            <span className="lp-feature-num">02</span>
            <h2>A workspace built for your assay, not a blank doc.</h2>
            <p>
              Describe what you're working on. Labframe generates a structured workspace —
              objective, conditions, controls, run log, troubleshooting, results, handoff
              notes — all tailored to your experiment type.
            </p>
            <p>
              Edit any section. Delete what doesn't fit. Save the structure as a reusable
              template for the whole lab.
            </p>
          </div>
          <div className="lp-feature-visual">
            <div className="lp-scaffold-list">
              {[
                { label: "Objective", detail: "Define activation comparison and readouts" },
                { label: "Conditions & Controls", detail: "Condition A · Condition B · Unstimulated" },
                { label: "Protocol", detail: "PBMC thaw · staining panel · acquisition" },
                { label: "Run Log", detail: "3 sessions — 1 active, 2 complete" },
                { label: "Troubleshooting", detail: "Donor 2 low signal — investigating" },
                { label: "Handoff / Report", detail: "PI summary in progress" },
              ].map((item) => (
                <div className="lp-scaffold-row" key={item.label}>
                  <span className="lp-scaffold-label">{item.label}</span>
                  <span className="lp-scaffold-detail">{item.detail}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Team */}
      <section className="lp-team">
        <p className="lp-team-label">Built by</p>
        <div className="lp-team-row">
          <div className="lp-person">
            <span className="lp-person-name">Benjamin Franc</span>
            <span className="lp-person-bio">UC Berkeley EECS. RLHF and agentic AI research.</span>
          </div>
          <div className="lp-team-divider" />
          <div className="lp-person">
            <span className="lp-person-name">Zack Donovan</span>
            <span className="lp-person-bio">Stanford Physics & CS. Research in Prof. Hollberg's atomic physics lab on optical frequency standards.</span>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="lp-bottom-cta">
        <h2>Your first workspace is free.</h2>
        <p>No API keys. No setup. Describe your experiment and go.</p>
        <div className="lp-cta-row">
          <Link href="/sign-in" className="lp-cta-primary">
            Create your workspace
          </Link>
          <a href={`mailto:${env.marketingContactEmail}`} className="lp-cta-ghost">
            Talk to the team
          </a>
        </div>
        <span className="lp-cta-note">Used in UC Berkeley and Stanford labs</span>
      </section>

    </main>
  );
}
