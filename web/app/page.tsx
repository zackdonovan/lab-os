import Link from "next/link";

import { EmailAuthForm } from "@/components/auth/email-auth-form";
import { PasswordAuthForm } from "@/components/auth/password-auth-form";
import { env } from "@/lib/env";

export default function MarketingPage() {
  return (
    <main className="lp-shell">

      {/* Nav */}
      <nav className="lp-nav">
        <Link href="/" className="lp-logo">
          <span className="lp-mark">LF</span>
          <strong>Labframe</strong>
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
          <Link href="#features" style={{ fontSize: "0.86rem", color: "rgba(240,237,232,0.55)" }}>How it works</Link>
          <Link href="#team" style={{ fontSize: "0.86rem", color: "rgba(240,237,232,0.55)" }}>Team</Link>
        </div>
      </nav>

      {/* Hero + inline auth */}
      <section className="lp-hero-auth">
        <div className="lp-hero-copy">
          <p className="lp-proof">UC Berkeley · Stanford</p>
          <h1 className="lp-h1">
            Turn experiments into structured, trackable research workspaces.
          </h1>
          <p className="lp-sub">
            AI help for planning, troubleshooting, and documentation —
            grounded in your experiment, not a blank chat.
          </p>
          <div className="lp-hero-bullets">
            <div className="lp-bullet">
              <span className="lp-bullet-dot" />
              Persistent workspace per experiment — sessions, logs, and context stay intact
            </div>
            <div className="lp-bullet">
              <span className="lp-bullet-dot" />
              AI that knows your protocol, controls, and prior runs before answering
            </div>
            <div className="lp-bullet">
              <span className="lp-bullet-dot" />
              Plan, troubleshoot, summarize, draft protocols, and prepare handoffs
            </div>
          </div>
        </div>

        <div className="lp-auth-card">
          <div className="lp-auth-card-header">
            <strong>Get started</strong>
            <span>Free — no credit card required</span>
          </div>

          <div className="lp-auth-section">
            <p className="lp-auth-label">Sign in with email</p>
            <EmailAuthForm />
          </div>

          <div className="lp-auth-or"><span>or</span></div>

          <div className="lp-auth-section">
            <p className="lp-auth-label">Create account or sign in with password</p>
            <PasswordAuthForm />
          </div>
        </div>
      </section>

      {/* Feature 1 */}
      <section className="lp-feature lp-feature-dark" id="features">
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
              {[
                { type: "setup", title: "Initial setup", summary: "Defined donors, controls, and expected readouts." },
                { type: "run-log", title: "Run 1 — noisy controls", summary: "Captured low signal in donor 2, proposed compensation checks." },
                { type: "analysis", title: "Compare Ct values week 2", summary: "Investigating primer mismatch vs reagent degradation." },
                { type: "handoff", title: "Prepare summary for PI", summary: "Need final donor comparison and next-step recommendation." },
              ].map((s) => (
                <div className="lp-session-item" key={s.title}>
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
      <section className="lp-feature lp-feature-mid">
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
              Edit any section. Delete what doesn't fit. Save as a reusable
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
      <section className="lp-team" id="team">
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

      {/* Footer */}
      <footer className="lp-footer">
        <span className="lp-logo">
          <span className="lp-mark" style={{ width: "28px", height: "28px", fontSize: "0.65rem" }}>LF</span>
          <strong style={{ fontSize: "0.88rem" }}>Labframe</strong>
        </span>
        <div style={{ display: "flex", gap: "20px", flexWrap: "wrap" }}>
          <a href={`mailto:${env.marketingContactEmail}`} style={{ fontSize: "0.82rem", color: "rgba(240,237,232,0.4)" }}>Contact</a>
          <Link href="/sign-in" style={{ fontSize: "0.82rem", color: "rgba(240,237,232,0.4)" }}>Sign in</Link>
        </div>
      </footer>

    </main>
  );
}
