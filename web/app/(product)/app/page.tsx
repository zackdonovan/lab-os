import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { ProjectGenerator } from "@/components/projects/project-generator";
import { Panel } from "@/components/ui/panel";
import { StatusPill } from "@/components/ui/status-pill";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function WorkspaceHomePage() {
  const snapshot = await getWorkspaceSnapshot();
  const activeProjects = snapshot.projects.filter((p) => !p.archived);
  const pinnedProjects = activeProjects.filter((p) => p.pinned);
  const archivedProjects = snapshot.projects.filter((p) => p.archived);
  const latestOnboarding = snapshot.onboardingSessions[0];

  return (
    <>
      <PageHeader
        eyebrow="Workspace Home"
        title="Research experiments"
        description="Each experiment is a persistent workspace with AI help for planning, troubleshooting, summarizing, and handoffs. Start a new one or resume where you left off."
        actions={
          <div className="hero-actions">
            <Link className="primary-button" href="#new-experiment">
              New experiment
            </Link>
            <Link className="secondary-button" href="/onboarding">
              Update orientation
            </Link>
          </div>
        }
      />

      <div className="dashboard-grid">
        <Panel eyebrow="Workspace at a glance" title="Active experiments">
          <div className="stats-grid">
            <div className="metric">
              <strong>{activeProjects.length}</strong>
              <span>active experiments</span>
            </div>
            <div className="metric">
              <strong>{pinnedProjects.length}</strong>
              <span>pinned</span>
            </div>
            <div className="metric">
              <strong>{snapshot.templates.length}</strong>
              <span>templates</span>
            </div>
          </div>
          <p className="body-copy" style={{ marginTop: "14px" }}>
            Each experiment is its own workspace. Troubleshooting history, sessions,
            and files stay separated so a new project never inherits noise from a prior one.
          </p>
        </Panel>

        <Panel eyebrow="Lab orientation" title="Current lab defaults">
          <div className="stack" style={{ flexDirection: "column" }}>
            <div className="journey-card">
              <strong>Research area</strong>
              <span>{latestOnboarding?.answers?.researchArea ?? "No orientation saved yet"}</span>
            </div>
            <div className="journey-card">
              <strong>Common experiment types</strong>
              <span>
                {latestOnboarding?.answers?.experimentTypes?.join(", ") ??
                  "No experiment types captured yet"}
              </span>
            </div>
            <div className="journey-card">
              <strong>Output preference</strong>
              <span>
                {latestOnboarding?.answers?.preferredOutputStyle ??
                  "No output preference captured yet"}
              </span>
            </div>
            <Link className="secondary-button" href="/onboarding" style={{ alignSelf: "flex-start" }}>
              Update orientation
            </Link>
          </div>
        </Panel>
      </div>

      <div className="dashboard-grid" id="projects">
        <Panel eyebrow="Pinned Experiments" title="Active workspaces">
          {pinnedProjects.length > 0 ? (
            <div className="run-list">
              {pinnedProjects.map((project) => (
                <div className="run-card" key={project.id}>
                  <div className="run-meta">
                    <span>{project.experimentType}</span>
                    <StatusPill tone={project.status === "active" ? "success" : "neutral"}>
                      {project.stage}
                    </StatusPill>
                  </div>
                  <h3>{project.name}</h3>
                  <p className="body-copy">{project.objective}</p>
                  <div className="chip-row">
                    {project.aiModes.slice(0, 3).map((mode) => (
                      <span className="chip" key={mode.id}>
                        {mode.label}
                      </span>
                    ))}
                  </div>
                  <div className="run-meta" style={{ marginTop: "10px" }}>
                    <span>{project.sessions.length} sessions</span>
                    <Link className="inline-button" href={`/experiments/${project.id}`}>
                      Open
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>No pinned experiments</strong>
              <p>Create an experiment and pin it to keep it front and center.</p>
            </div>
          )}
        </Panel>

        <Panel eyebrow="Recent Experiments" title="All active workspaces">
          <div className="run-list">
            {activeProjects.filter((p) => !p.pinned).slice(0, 5).map((project) => (
              <div className="run-card" key={project.id}>
                <div className="run-meta">
                  <span>{project.experimentType}</span>
                  <StatusPill tone="neutral">{project.stage}</StatusPill>
                </div>
                <h3>{project.name}</h3>
                <p className="body-copy">{project.objective}</p>
                <div className="run-meta" style={{ marginTop: "10px" }}>
                  <span>{project.sessions.length} sessions</span>
                  <Link className="inline-button" href={`/experiments/${project.id}`}>
                    Open
                  </Link>
                </div>
              </div>
            ))}
            {activeProjects.filter((p) => !p.pinned).length === 0 && (
              <div className="empty-state">
                <strong>No other active experiments</strong>
                <p>All active work is pinned above, or start something new below.</p>
              </div>
            )}
          </div>
        </Panel>
      </div>

      <div className="dashboard-grid" id="templates">
        <Panel eyebrow="Templates" title="Reusable lab scaffolds">
          {snapshot.templates.length > 0 ? (
            <div className="run-list">
              {snapshot.templates.map((template) => (
                <div className="run-card" key={template.id}>
                  <div className="run-meta">
                    <span>{template.experimentType}</span>
                    <StatusPill tone="neutral">{template.source}</StatusPill>
                  </div>
                  <h3>{template.name}</h3>
                  <p className="body-copy">{template.description}</p>
                  <div className="chip-row">
                    {template.recommendedSections.map((section) => (
                      <span className="chip" key={section}>
                        {section}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>No templates yet</strong>
              <p>
                Templates are created from onboarding or saved from a completed experiment.
                Complete orientation to generate your first set.
              </p>
            </div>
          )}
        </Panel>

        <Panel eyebrow="Archived" title="Completed experiments">
          {archivedProjects.length > 0 ? (
            <div className="stack" style={{ flexDirection: "column" }}>
              {archivedProjects.map((project) => (
                <div className="journey-card" key={project.id}>
                  <strong>{project.name}</strong>
                  <span>{project.objective}</span>
                  <Link className="inline-button" href={`/experiments/${project.id}`} style={{ alignSelf: "flex-start" }}>
                    View archive
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>No archived experiments</strong>
              <p>Completed experiments will appear here so they stay accessible without cluttering the active view.</p>
            </div>
          )}
        </Panel>
      </div>

      <div className="dashboard-grid" id="new-experiment">
        <Panel eyebrow="Start something new" title="New experiment">
          <p className="body-copy">
            Each new experiment becomes its own workspace. A Western blot troubleshooting
            effort and a plasmid transfection optimization always stay separate — different
            structure, history, and files.
          </p>
          <div className="stack" style={{ marginTop: "14px" }}>
            <Link className="primary-button" href="#new-experiment">
              Blank
            </Link>
            <Link className="secondary-button" href="/journey">
              Customize journey first
            </Link>
          </div>
        </Panel>

        <Panel eyebrow="Journey setup" title="What gets asked">
          <div className="stack" style={{ flexDirection: "column" }}>
            <div className="journey-card">
              <strong>What are you trying to do?</strong>
              <span>Goal description anchors the AI scaffold.</span>
            </div>
            <div className="journey-card">
              <strong>System or sample</strong>
              <span>Cell type, organism, assay system, instrument.</span>
            </div>
            <div className="journey-card">
              <strong>Stage and constraints</strong>
              <span>Setup, optimization, troubleshooting — plus time or material limits.</span>
            </div>
            <Link className="secondary-button" href="/journey" style={{ alignSelf: "flex-start" }}>
              Customize intake questions
            </Link>
          </div>
        </Panel>
      </div>

      <ProjectGenerator templates={snapshot.templates} projects={snapshot.projects} />
    </>
  );
}
