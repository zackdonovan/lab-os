import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { StatusPill } from "@/components/ui/status-pill";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

const MODE_INTAKE: Record<string, { question: string; followUps: string[] }> = {
  plan: {
    question: "What are you trying to do in this session?",
    followUps: ["What system or sample?", "What stage are you in?", "Any constraints?"]
  },
  troubleshoot: {
    question: "What failed or looked wrong?",
    followUps: [
      "What did you observe?",
      "What controls were included?",
      "What changed from the last successful run?"
    ]
  },
  summarize: {
    question: "What period or sessions should be summarized?",
    followUps: [
      "Any specific readouts to highlight?",
      "Who is this summary for — PI, teammate, or personal record?"
    ]
  },
  protocol: {
    question: "What protocol needs drafting?",
    followUps: [
      "Should it follow an existing session or start fresh?",
      "Checklist format or step-by-step?"
    ]
  },
  handoff: {
    question: "Who is this handoff for?",
    followUps: [
      "What is the deadline or meeting date?",
      "Should next steps be included?"
    ]
  }
};

export default async function ExperimentDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const snapshot = await getWorkspaceSnapshot();
  const project = snapshot.projects.find((item) => item.id === id);

  if (!project) {
    return (
      <div className="empty-state">
        <strong>Experiment not found</strong>
        <p>The selected experiment is not available in the current workspace snapshot.</p>
        <Link className="secondary-button" href="/app">
          Back to experiments
        </Link>
      </div>
    );
  }

  const activeSessions = project.sessions.filter((s) => s.status === "active");
  const completedSessions = project.sessions.filter((s) => s.status === "complete");

  return (
    <>
      <PageHeader
        eyebrow="Experiment Workspace"
        title={project.name}
        description={project.objective}
        actions={
          <div className="hero-actions">
            <Link className="primary-button" href={`/experiments/${project.id}#new-session`}>
              New session
            </Link>
            <Link className="secondary-button" href="/app">
              All experiments
            </Link>
          </div>
        }
      />

      <div className="detail-grid">
        <Panel eyebrow="Experiment structure" title="Generated sections">
          <div className="chip-row" style={{ marginBottom: "16px" }}>
            <span className="chip">{project.experimentType}</span>
            <span className="chip">{project.stage}</span>
            <StatusPill tone={project.status === "active" ? "success" : "neutral"}>
              {project.status}
            </StatusPill>
            {project.source === "ai-generated" && (
              <StatusPill tone="warning">AI-generated</StatusPill>
            )}
          </div>
          <div className="stack" style={{ flexDirection: "column" }}>
            {project.sections.map((section) => (
              <div className="section-card" key={section.id}>
                <div className="section-header">
                  <strong>{section.title}</strong>
                  <div className="section-actions">
                    <button className="ghost-button section-action-btn" type="button">Edit</button>
                    <button className="ghost-button section-action-btn" type="button">Delete</button>
                  </div>
                </div>
                <p className="body-copy">{section.summary}</p>
                {section.items.length > 0 && (
                  <ul className="compact-list">
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            <div className="stack">
              <button className="secondary-button" type="button">
                + Add section
              </button>
              <button className="ghost-button" type="button">
                Save as template
              </button>
              <button className="ghost-button" type="button">
                Regenerate
              </button>
            </div>
          </div>
        </Panel>

        <Panel eyebrow="AI copilot" title="Choose a mode">
          <p className="body-copy">
            Select a mode before starting a session. Each mode asks a different set of
            questions and produces a different output.
          </p>
          <div className="mode-list">
            {project.aiModes.map((mode) => {
              const intake = MODE_INTAKE[mode.id];
              return (
                <div className="mode-card" key={mode.id}>
                  <div className="mode-card-header">
                    <strong>{mode.label}</strong>
                    <button className="primary-button mode-start-btn" type="button">
                      Start
                    </button>
                  </div>
                  <p className="body-copy">{mode.prompt}</p>
                  {intake && (
                    <div className="mode-intake">
                      <span className="mode-intake-lead">{intake.question}</span>
                      <ul className="compact-list">
                        {intake.followUps.map((q) => (
                          <li key={q}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="chip-row">
                    {mode.outputs.map((output) => (
                      <span className="chip" key={output}>
                        {output}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      <div className="detail-grid" id="new-session">
        <Panel eyebrow="Active sessions" title="Work in progress">
          {activeSessions.length > 0 ? (
            <div className="run-list">
              {activeSessions.map((session) => (
                <div className="run-card" key={session.id}>
                  <div className="run-meta">
                    <span>{new Date(session.updatedAt).toLocaleString()}</span>
                    <StatusPill tone="warning">{session.type}</StatusPill>
                  </div>
                  <h3>{session.title}</h3>
                  <p className="body-copy">{session.summary}</p>
                  <div className="run-meta" style={{ marginTop: "8px" }}>
                    <button className="inline-button" type="button">Resume</button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>No active sessions</strong>
              <p>Pick a mode above to start a new focused session in this experiment.</p>
            </div>
          )}
        </Panel>

        <Panel eyebrow="Completed sessions" title="Session history">
          {completedSessions.length > 0 ? (
            <div className="run-list">
              {completedSessions.map((session) => (
                <div className="run-card" key={session.id}>
                  <div className="run-meta">
                    <span>{new Date(session.updatedAt).toLocaleString()}</span>
                    <StatusPill tone="neutral">{session.type}</StatusPill>
                  </div>
                  <h3>{session.title}</h3>
                  <p className="body-copy">{session.summary}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <strong>No completed sessions yet</strong>
              <p>Sessions appear here once marked complete.</p>
            </div>
          )}
        </Panel>
      </div>

      <div className="detail-grid">
        <Panel eyebrow="Constraints & context" title="What the AI knows">
          <div className="stack" style={{ flexDirection: "column" }}>
            {project.constraints.length > 0 && (
              <div className="journey-card">
                <strong>Constraints</strong>
                <ul className="compact-list">
                  {project.constraints.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
            {project.priorAttempts.length > 0 && (
              <div className="journey-card">
                <strong>Prior attempts</strong>
                <ul className="compact-list">
                  {project.priorAttempts.map((attempt) => (
                    <li key={attempt}>{attempt}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="journey-card">
              <strong>Success definition</strong>
              <span>{project.successDefinition}</span>
            </div>
          </div>
        </Panel>

        <Panel eyebrow="Next steps" title="What to do after today">
          <ul className="compact-list" style={{ marginBottom: "16px" }}>
            {project.nextSteps.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className="notice">
            <strong>You stay in control</strong>
            <p>
              Accept the AI structure, edit or delete sections, add custom fields,
              regenerate with updated context, or save the whole thing as a reusable template.
            </p>
          </div>
          {project.templateName && (
            <div className="notice" style={{ marginTop: "12px" }}>
              <strong>Based on template</strong>
              <p>{project.templateName}</p>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
