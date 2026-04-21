"use client";

import { useState, useTransition } from "react";

import type { ProjectRecord, TemplateRecord } from "@/lib/labframe/types";

type ProjectGeneratorProps = {
  templates: TemplateRecord[];
  projects: ProjectRecord[];
};

type GeneratedProject = {
  name: string;
  objective: string;
  experimentType: string;
  stage: string;
  successDefinition: string;
  constraints: string[];
  priorAttempts: string[];
  sections: Array<{
    id: string;
    title: string;
    summary: string;
    items: string[];
  }>;
  nextSteps: string[];
};

const creationOptions = [
  {
    id: "blank",
    title: "Blank",
    description: "Start from scratch with an empty project shell."
  },
  {
    id: "ai-generated",
    title: "AI-generated",
    description: "Use a guided intake and let AI draft the project structure."
  },
  {
    id: "prior-project",
    title: "Use prior project",
    description: "Duplicate a known workflow and adapt it to the new experiment."
  },
  {
    id: "lab-template",
    title: "Use lab template",
    description: "Start from a reusable lab scaffold created during onboarding."
  }
] as const;

export function ProjectGenerator({
  templates,
  projects
}: ProjectGeneratorProps) {
  const [mode, setMode] =
    useState<(typeof creationOptions)[number]["id"]>("ai-generated");
  const [form, setForm] = useState({
    goal: "",
    systemSample: "",
    stage: "",
    constraints: "",
    priorAttempts: "",
    success: ""
  });
  const [generated, setGenerated] = useState<GeneratedProject | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="journey-grid">
      <section className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">New Project</span>
          <h2>Choose how to start</h2>
        </div>
        <div className="option-grid">
          {creationOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`option-card ${mode === option.id ? "option-card-active" : ""}`}
              onClick={() => setMode(option.id)}
            >
              <strong>{option.title}</strong>
              <span>{option.description}</span>
            </button>
          ))}
        </div>
        {mode === "lab-template" ? (
          <div className="stack">
            {templates.map((template) => (
              <div className="journey-card" key={template.id}>
                <strong>{template.name}</strong>
                <span>{template.description}</span>
              </div>
            ))}
          </div>
        ) : null}
        {mode === "prior-project" ? (
          <div className="stack">
            {projects
              .filter((project) => !project.archived)
              .map((project) => (
                <div className="journey-card" key={project.id}>
                  <strong>{project.name}</strong>
                  <span>{project.objective}</span>
                </div>
              ))}
          </div>
        ) : null}
        {mode === "blank" ? (
          <div className="notice">
            <strong>Blank project behavior</strong>
            <p>
              The workspace starts with objective, runs, files, summaries, and
              handoff sections, then the researcher can add custom fields from there.
            </p>
          </div>
        ) : null}
      </section>

      <section className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Guided Intake</span>
          <h2>AI-generated project setup</h2>
        </div>
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);

            startTransition(async () => {
              const response = await fetch("/api/projects/generate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(form)
              });

              if (!response.ok) {
                setError("Unable to generate the project right now.");
                return;
              }

              const payload = (await response.json()) as { project: GeneratedProject };
              setGenerated(payload.project);
            });
          }}
        >
          <div className="field">
            <label htmlFor="goal">What are you trying to do?</label>
            <textarea
              id="goal"
              value={form.goal}
              onChange={(event) =>
                setForm((current) => ({ ...current, goal: event.target.value }))
              }
              placeholder="I’m testing whether stimulation condition B improves T-cell activation compared with condition A across three donors."
            />
          </div>
          <div className="field">
            <label htmlFor="system-sample">What system or sample are you working with?</label>
            <input
              id="system-sample"
              value={form.systemSample}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  systemSample: event.target.value
                }))
              }
              placeholder="Primary human T cells across three donors"
            />
          </div>
          <div className="field">
            <label htmlFor="stage">What stage are you in?</label>
            <input
              id="stage"
              value={form.stage}
              onChange={(event) =>
                setForm((current) => ({ ...current, stage: event.target.value }))
              }
              placeholder="Initial setup, week 2 comparison, troubleshooting..."
            />
          </div>
          <div className="field">
            <label htmlFor="constraints">What constraints do you have?</label>
            <textarea
              id="constraints"
              value={form.constraints}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  constraints: event.target.value
                }))
              }
              placeholder="Limited donor material, 48-hour turnaround, one instrument slot"
            />
          </div>
          <div className="field">
            <label htmlFor="prior-attempts">What has already been tried?</label>
            <textarea
              id="prior-attempts"
              value={form.priorAttempts}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  priorAttempts: event.target.value
                }))
              }
              placeholder="Condition A baseline worked; donor 2 showed lower than expected signal"
            />
          </div>
          <div className="field">
            <label htmlFor="success">What does success look like?</label>
            <textarea
              id="success"
              value={form.success}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  success: event.target.value
                }))
              }
              placeholder="A clear donor-level comparison plus next-step recommendation for the PI"
            />
          </div>
          <button className="primary-button" type="submit" disabled={isPending}>
            {isPending ? "Generating project workspace..." : "Generate project workspace"}
          </button>
          {error ? <div className="notice notice-danger">{error}</div> : null}
        </form>
      </section>

      <section className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">AI Output</span>
          <h2>Generated project structure</h2>
        </div>
        {generated ? (
          <div className="stack">
            <div className="journey-card">
              <strong>{generated.name}</strong>
              <span>{generated.objective}</span>
            </div>
            <div className="chip-row">
              <span className="chip">{generated.experimentType}</span>
              <span className="chip">{generated.stage}</span>
              <span className="chip">AI-generated</span>
            </div>
            {generated.sections.map((section) => (
              <div className="journey-card" key={section.id}>
                <strong>{section.title}</strong>
                <span>{section.summary}</span>
                <ul className="compact-list">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
            <div className="notice">
              <strong>User control stays intact</strong>
              <p>
                The researcher can accept the structure, edit sections, delete them,
                add custom fields, regenerate, or save the result as a reusable template.
              </p>
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <strong>No generated project yet</strong>
            <p>
              Fill in the guided intake to see how Labframe turns freeform intent
              into a project workspace with sections tailored to the experiment type.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
