import Link from "next/link";

import { env } from "@/lib/env";
import { loadLegacyWorkspaceSnapshot } from "@/lib/labframe/legacy-data";

export default async function MarketingPage() {
  const snapshot = await loadLegacyWorkspaceSnapshot();
  const featuredProject = snapshot.projects[0];

  return (
    <main className="marketing-shell">
      <nav className="marketing-nav">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark">LF</span>
          <div>
            <strong>Labframe</strong>
            <span>AI-native research workspaces</span>
          </div>
        </Link>
        <div className="marketing-links">
          <Link href="#how-it-works">How it works</Link>
          <Link href="#ai-modes">AI modes</Link>
          <Link href="#team">Team</Link>
          <Link href="/sign-in" className="primary-button">
            Get started
          </Link>
        </div>
      </nav>

      {/* ── Hero ─────────────────────────────────────────────────────────────── */}
      <section className="hero-grid">
        <div className="hero-copy">
          <div className="hero-badge-row">
            <span className="social-badge">
              <span className="social-dot" />
              Used in UC Berkeley and Stanford labs
            </span>
          </div>
          <h1>Where experiments become structured research.</h1>
          <p>
            Labframe gives labs a persistent workspace for every experiment — with AI that
            knows your research area, helps you plan, troubleshoots failures, and drafts
            handoffs. No prompt engineering. No blank chat. Just better science.
          </p>
          <div className="hero-actions">
            <Link className="primary-button" href="/sign-in">
              Start your workspace
            </Link>
            <Link className="secondary-button" href="#how-it-works">
              See how it works
            </Link>
          </div>
        </div>

        <div className="hero-card">
          <div className="metric-grid">
            <div className="metric">
              <strong>5</strong>
              <span>intentional AI modes</span>
            </div>
            <div className="metric">
              <strong>∞</strong>
              <span>experiments per workspace</span>
            </div>
            <div className="metric">
              <strong>0</strong>
              <span>API keys needed</span>
            </div>
          </div>
          <div className="spotlight-card">
            <span className="eyebrow">Example experiment workspace</span>
            <h3>{featuredProject.name}</h3>
            <p>{featuredProject.objective}</p>
            <div className="chip-row">
              {featuredProject.sections.slice(0, 4).map((s) => (
                <span className="chip" key={s.id}>{s.title}</span>
              ))}
            </div>
            <div className="chip-row">
              {featuredProject.aiModes.slice(0, 3).map((mode) => (
                <span className="chip" key={mode.id} style={{ background: "rgba(11,124,141,0.12)", color: "var(--accent)" }}>
                  {mode.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Social proof ─────────────────────────────────────────────────────── */}
      <section className="proof-bar">
        <span className="proof-label">Trusted by researchers at</span>
        <div className="proof-logos">
          <span className="proof-inst">UC Berkeley</span>
          <span className="proof-divider">·</span>
          <span className="proof-inst">Stanford University</span>
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────────────────────── */}
      <section className="story-section" id="how-it-works">
        <div className="section-title-row">
          <span className="eyebrow">How it works</span>
          <h2>From sign-up to structured research in minutes.</h2>
        </div>
        <div className="how-grid">
          <article className="how-card">
            <span className="how-step">01</span>
            <h3>Create or join a lab workspace</h3>
            <p>
              A PI creates a lab workspace and invites postdocs, students, and technicians.
              Or start solo with a personal workspace and scale up later. Everyone lands in
              shared context instead of starting from scratch.
            </p>
          </article>
          <article className="how-card">
            <span className="how-step">02</span>
            <h3>Orient the workspace once</h3>
            <p>
              Answer a few setup questions — research area, experiment types, team roles,
              instruments, output preferences, safety notes. The AI uses this to generate
              relevant project scaffolds and skip generic outputs forever.
            </p>
          </article>
          <article className="how-card">
            <span className="how-step">03</span>
            <h3>Start your first experiment</h3>
            <p>
              Describe what you're trying to do. The AI turns your intent into a structured
              workspace with sections tailored to your experiment type — then you edit,
              regenerate, or save it as a reusable template.
            </p>
          </article>
          <article className="how-card">
            <span className="how-step">04</span>
            <h3>Work inside persistent projects</h3>
            <p>
              Each experiment is a long-lived workspace, not a one-off chat. Sessions stay
              separated — initial setup, run logs, analysis, and PI prep each get their own
              focused thread. Nothing gets lost between sessions.
            </p>
          </article>
          <article className="how-card">
            <span className="how-step">05</span>
            <h3>Let the AI act as your copilot</h3>
            <p>
              Ask questions, log what happened, troubleshoot failures, summarize results,
              draft protocols, or prepare a PI handoff — all grounded in the project's
              specific context, not a generic model.
            </p>
          </article>
          <article className="how-card">
            <span className="how-step">06</span>
            <h3>Keep experiments separate</h3>
            <p>
              When you start a new experiment, it gets its own workspace. A Western blot
              troubleshooting project never pollutes a CRISPR optimization workflow. Clean
              history, clean context, every time.
            </p>
          </article>
        </div>
      </section>

      {/* ── AI modes ─────────────────────────────────────────────────────────── */}
      <section className="story-section" id="ai-modes">
        <div className="section-title-row">
          <span className="eyebrow">AI modes</span>
          <h2>Intentional modes instead of a blank chat.</h2>
          <p className="section-subtitle">
            Each mode asks the right questions first, then produces a specific output.
            Researchers pick a mode before starting a session — the AI does the rest.
          </p>
        </div>
        <div className="modes-grid">
          <div className="mode-showcase-card">
            <div className="mode-icon mode-icon-plan">Plan</div>
            <div>
              <h3>Plan Experiment</h3>
              <p>Clarifies goal, system, stage, and constraints before proposing the experiment path. Outputs a plan outline, checklist, and risk notes.</p>
            </div>
          </div>
          <div className="mode-showcase-card">
            <div className="mode-icon mode-icon-troubleshoot">Troubleshoot</div>
            <div>
              <h3>Troubleshoot</h3>
              <p>Asks what failed, what changed, and what controls ran. Produces ranked hypotheses, recommended checks, and suggested next-run changes.</p>
            </div>
          </div>
          <div className="mode-showcase-card">
            <div className="mode-icon mode-icon-summarize">Summarize</div>
            <div>
              <h3>Summarize Results</h3>
              <p>Condenses sessions into findings, interpretation, and open questions. Pulls from all prior context so nothing important gets omitted.</p>
            </div>
          </div>
          <div className="mode-showcase-card">
            <div className="mode-icon mode-icon-protocol">Protocol</div>
            <div>
              <h3>Draft Protocol</h3>
              <p>Turns the project context into a concise, editable protocol with steps, materials list, and control checklist already populated.</p>
            </div>
          </div>
          <div className="mode-showcase-card">
            <div className="mode-icon mode-icon-handoff">Handoff</div>
            <div>
              <h3>Prepare Report / Handoff</h3>
              <p>Packages the latest state for a PI meeting or teammate transition. Includes status, open questions, and recommended next actions.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Example end-to-end ───────────────────────────────────────────────── */}
      <section className="story-section">
        <div className="spotlight-card example-card">
          <span className="eyebrow">End-to-end example</span>
          <h2>From sign-up to troubleshooting — in one workspace.</h2>
          <div className="example-flow">
            <div className="example-step">
              <span className="example-bullet">→</span>
              <div>
                <strong>A grad student signs up and creates Lopez Lab.</strong>
                <span> During orientation: "We study immune cell activation and mostly do flow cytometry and cytokine assays."</span>
              </div>
            </div>
            <div className="example-step">
              <span className="example-bullet">→</span>
              <div>
                <strong>They start a new experiment.</strong>
                <span> "Testing whether stimulation condition B improves T-cell activation vs condition A across three donors."</span>
              </div>
            </div>
            <div className="example-step">
              <span className="example-bullet">→</span>
              <div>
                <strong>Labframe generates a structured workspace:</strong>
                <span> objective, treatment conditions, controls, assay schedule, run log, results section, next-experiment suggestions.</span>
              </div>
            </div>
            <div className="example-step">
              <span className="example-bullet">→</span>
              <div>
                <strong>After a failed run:</strong>
                <span> "Signal was much lower than expected in donor 2 and controls looked noisy." The AI troubleshoots based on known conditions — not a blank slate.</span>
              </div>
            </div>
            <div className="example-step">
              <span className="example-bullet">→</span>
              <div>
                <strong>Next month, new project.</strong>
                <span> ELISA optimization gets its own workspace with its own scaffold. Zero contamination from the T-cell work.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Team ─────────────────────────────────────────────────────────────── */}
      <section className="story-section" id="team">
        <div className="section-title-row">
          <span className="eyebrow">Team</span>
          <h2>Built by researchers who ran out of patience with spreadsheets.</h2>
        </div>
        <div className="team-grid">
          <div className="team-card">
            <div className="team-avatar">BF</div>
            <div className="team-info">
              <strong>Benjamin Franc</strong>
              <span className="team-role">Co-founder</span>
              <p>
                UC Berkeley EECS valedictorian. Researched computational microscopy and
                built continuously-learning AI systems using RLHF at Berkeley. Previously
                ASUC Senator. Building the AI infrastructure that powers Labframe's
                experiment copilot.
              </p>
              <div className="chip-row">
                <span className="chip">UC Berkeley EECS</span>
                <span className="chip">RLHF &amp; agents</span>
                <span className="chip">Valedictorian</span>
              </div>
            </div>
          </div>
          <div className="team-card">
            <div className="team-avatar">ZD</div>
            <div className="team-info">
              <strong>Zack Donovan</strong>
              <span className="team-role">Co-founder</span>
              <p>
                Physics &amp; CS at Stanford. Conducted research in Prof. Leo Hollberg's
                atomic physics lab on optical frequency standards and laser-cooled atoms.
                Built the original lab-os data infrastructure — the backbone of Labframe's
                experiment tracking and live instrument integration.
              </p>
              <div className="chip-row">
                <span className="chip">Stanford Physics &amp; CS</span>
                <span className="chip">Atomic physics research</span>
                <span className="chip">Lab infrastructure</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Final CTA ────────────────────────────────────────────────────────── */}
      <section className="story-section">
        <div className="cta-card">
          <span className="eyebrow">Ready to start?</span>
          <h2>Your first experiment workspace is free.</h2>
          <p>
            No API keys. No prompt engineering. Just describe what you're working on
            and Labframe handles the rest.
          </p>
          <div className="hero-actions" style={{ justifyContent: "center" }}>
            <Link className="primary-button" href="/sign-in">
              Create your workspace
            </Link>
            <a className="secondary-button" href={`mailto:${env.marketingContactEmail}`}>
              Talk to the team
            </a>
          </div>
          <p className="cta-note">
            Running a lab at Berkeley or Stanford? Reach out for early access.
          </p>
        </div>
      </section>

      <footer className="marketing-footer">
        <div className="brand-lockup">
          <span className="brand-mark" style={{ width: "32px", height: "32px", fontSize: "0.7rem" }}>LF</span>
          <div>
            <strong>Labframe</strong>
            <span>AI-native research workspaces</span>
          </div>
        </div>
        <div className="footer-links">
          <Link href="#how-it-works">How it works</Link>
          <Link href="#ai-modes">AI modes</Link>
          <Link href="#team">Team</Link>
          <Link href="/sign-in">Sign in</Link>
          <a href={`mailto:${env.marketingContactEmail}`}>Contact</a>
        </div>
      </footer>
    </main>
  );
}
