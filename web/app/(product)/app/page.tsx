import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { StatusPill } from "@/components/ui/status-pill";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function WorkspaceHomePage() {
  const snapshot = await getWorkspaceSnapshot();
  const recentRuns = snapshot.runs.slice(0, 5);
  const activeExperiments = snapshot.experiments.slice(0, 4);
  const latestOnboarding = snapshot.onboardingSessions[0];

  return (
    <>
      <PageHeader
        eyebrow="Workspace home"
        title="Labframe control room"
        description="The workspace home turns experiment operations into one readable operating layer: active experiments, recent run movement, connector health, and next onboarding tasks."
        actions={
          <div className="hero-actions">
            <Link className="primary-button" href="/analyze">
              Analyze new data
            </Link>
            <Link className="secondary-button" href="/history">
              Open Run Trail
            </Link>
          </div>
        }
      />

      <div className="dashboard-grid">
        <Panel eyebrow="What matters now" title="Active experiment tracks">
          <div className="run-list">
            {activeExperiments.map((experiment) => (
              <div className="run-card" key={experiment.id}>
                <div className="run-meta">
                  <span>{experiment.experimentType}</span>
                  <StatusPill tone="neutral">{experiment.status}</StatusPill>
                </div>
                <h3>{experiment.name}</h3>
                <p className="body-copy">{experiment.description}</p>
                <div className="run-meta">
                  <span>{experiment.runCount} runs</span>
                  {experiment.lastRunAt ? (
                    <span>last run {new Date(experiment.lastRunAt).toLocaleString()}</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel eyebrow="Workspace signal" title="Connector and onboarding status">
          <div className="form-stack">
            <div className="run-card">
              <h3>Connector health</h3>
              <div className="chip-row">
                {snapshot.connectors.map((connector) => (
                  <StatusPill
                    key={connector.id}
                    tone={
                      connector.status === "connected"
                        ? "success"
                        : connector.status === "attention"
                          ? "warning"
                          : "danger"
                    }
                  >
                    {connector.name}
                  </StatusPill>
                ))}
              </div>
            </div>
            <div className="run-card">
              <h3>Onboarding state</h3>
              <p className="body-copy">
                {latestOnboarding
                  ? "The onboarding concierge has already generated a workspace playbook."
                  : "No onboarding session exists yet. Start one to seed templates and connectors."}
              </p>
              <Link className="inline-button" href="/onboarding">
                Continue onboarding
              </Link>
            </div>
          </div>
        </Panel>
      </div>

      <div className="dashboard-grid">
        <Panel eyebrow="Recent movement" title="Latest runs">
          <div className="timeline-list">
            {recentRuns.map((run) => (
              <div className="timeline-card" key={run.id}>
                <div className="run-meta">
                  <span>{new Date(run.createdAt).toLocaleString()}</span>
                  <span>{run.source}</span>
                </div>
                <h3>{run.title}</h3>
                <p className="body-copy">{run.notes || "No notes captured."}</p>
                <div className="chip-row">
                  {run.tags.map((tag) => (
                    <span className="chip" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel eyebrow="Recommended next step" title="Happy path for a new user">
          <ol className="compact-list">
            <li>Use the onboarding concierge to capture tools, experiments, and desired outputs.</li>
            <li>Open Analyze and create one run from upload or live context.</li>
            <li>Save the AI summary, then replay it from Run Trail with a comparison run.</li>
          </ol>
        </Panel>
      </div>
    </>
  );
}
