import Link from "next/link";

import { env } from "@/lib/env";
import { loadLegacyWorkspaceSnapshot } from "@/lib/labframe/legacy-data";

export default async function MarketingPage() {
  const legacy = await loadLegacyWorkspaceSnapshot();

  return (
    <main className="marketing-shell">
      <nav className="marketing-nav">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark">LF</span>
          <div>
            <strong>Labframe</strong>
            <span>Context-preserving AI for experiment operations</span>
          </div>
        </Link>
        <div className="marketing-links">
          <Link href="#how-it-works">How it works</Link>
          <Link href="#product">Product</Link>
          <Link href="/sign-in" className="primary-button">
            Sign in with invite
          </Link>
        </div>
      </nav>

      <section className="hero-grid">
        <div className="hero-copy">
          <span className="eyebrow">AI-native operating layer for modern labs</span>
          <h1>Stop stripping away experiment context before AI ever sees it.</h1>
          <p>
            Labframe connects instruments, artifacts, notes, parameters, and run
            lineage into one operating surface. Researchers can upload data or
            attach a live run, keep the full setup intact, and get analysis or
            troubleshooting without re-explaining the experiment every time.
          </p>
          <div className="hero-actions">
            <Link className="primary-button" href="/accept-invite">
              Accept lab invite
            </Link>
            <Link className="secondary-button" href="/app">
              Explore product scaffold
            </Link>
          </div>
        </div>

        <div className="hero-card" id="product">
          <div className="metric-grid">
            <div className="metric">
              <strong>{legacy.workspace.activeExperiments}</strong>
              <span>seeded experiment tracks</span>
            </div>
            <div className="metric">
              <strong>{legacy.workspace.activeRuns}</strong>
              <span>legacy runs imported</span>
            </div>
            <div className="metric">
              <strong>{legacy.connectors.length}</strong>
              <span>connector surfaces</span>
            </div>
          </div>
          <div className="spotlight-card">
            <span className="eyebrow">What researchers see</span>
            <h3>One product, three operational loops</h3>
            <ul>
              <li>Analyze new uploads and live runs with the full context ledger visible.</li>
              <li>Replay every trial in the Run Trail with lineage, notes, and prior analysis intact.</li>
              <li>Guide each workspace through AI onboarding so the system knows the lab’s tools and goals.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="story-section" id="how-it-works">
        <div className="story-grid">
          <article className="story-card">
            <span className="eyebrow">1. Invite-only access</span>
            <h3>Labs enter through a controlled workspace</h3>
            <p>
              Team members accept invites, authenticate with Supabase-backed email
              auth, and land in a workspace built for their lab instead of a generic dashboard.
            </p>
          </article>
          <article className="story-card">
            <span className="eyebrow">2. AI onboarding</span>
            <h3>Concierge setup turns lab context into product structure</h3>
            <p>
              The onboarding agent captures instruments, experiment families,
              failure modes, desired outputs, and collaboration needs, then turns
              them into templates, connectors, and next actions.
            </p>
          </article>
          <article className="story-card">
            <span className="eyebrow">3. Continuous experiment memory</span>
            <h3>Every run becomes a reusable context package</h3>
            <p>
              Data artifacts, notes, parameters, results, and analysis summaries
              persist into a shared timeline so later runs have continuity instead of amnesia.
            </p>
          </article>
        </div>
      </section>

      <section className="story-section">
        <div className="panel-grid">
          <article className="stats-card">
            <span className="eyebrow">Analyze page</span>
            <h3>Where data becomes an AI-native workspace</h3>
            <p>
              Left rail for intake, center canvas for analysis, right rail for “context in scope” so users can see what the AI is using.
            </p>
          </article>
          <article className="stats-card">
            <span className="eyebrow">Run Trail</span>
            <h3>Where labs replay every decision</h3>
            <p>
              Timeline plus table filters for experiment, status, owner, tags, instrument, and date, with direct links into run detail and comparisons.
            </p>
          </article>
          <article className="stats-card">
            <span className="eyebrow">Connectors</span>
            <h3>Where ingestion becomes operational</h3>
            <p>
              Live telemetry and upload-based flows coexist so labs can start with files and graduate to connected instruments without replatforming.
            </p>
          </article>
        </div>
      </section>

      <section className="story-section">
        <div className="triple-grid">
          <article className="story-card">
            <span className="eyebrow">Backed by Supabase</span>
            <h3>Auth, Postgres, Storage, Realtime</h3>
            <p>
              Invite-only access, structured experiment records, private artifact
              buckets, and workspace-scoped row-level security are built into the implementation.
            </p>
          </article>
          <article className="story-card">
            <span className="eyebrow">Hybrid architecture</span>
            <h3>Web app on Vercel, Python for instrument work</h3>
            <p>
              The new Next.js product layer handles auth, UX, and product APIs while the
              existing Python stack keeps device communication and ingestion responsibilities.
            </p>
          </article>
          <article className="story-card">
            <span className="eyebrow">Deployment-ready repo</span>
            <h3>Scaffolded for Vercel + Railway/Render</h3>
            <p>
              This repo now includes a deployable `web/` app, Supabase SQL migrations,
              and import / internal ingest paths for the legacy workbench data.
            </p>
          </article>
        </div>
      </section>

      <section className="story-section">
        <div className="spotlight-card">
          <span className="eyebrow">Request access</span>
          <h3>Need an invite for your lab?</h3>
          <p>
            Use the invite flow if your workspace already exists, or contact{" "}
            <a href={`mailto:${env.marketingContactEmail}`}>{env.marketingContactEmail}</a>{" "}
            to seed a pilot workspace and migrate your first experiment history.
          </p>
        </div>
      </section>
    </main>
  );
}
