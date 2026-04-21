"use client";

import { useState, useTransition } from "react";

import type { JourneyConfig, JourneyStage, JourneyStep } from "@/lib/labframe/types";

type JourneyConfiguratorProps = {
  journeyConfig: JourneyConfig;
  workspaceId: string;
};

type EditableStep = JourneyStep & { editing: boolean };
type EditableStage = Omit<JourneyStage, "steps"> & { steps: EditableStep[] };

function toEditable(config: JourneyConfig): EditableStage[] {
  return config.stages.map((stage) => ({
    ...stage,
    steps: stage.steps.map((step) => ({ ...step, editing: false }))
  }));
}

export function JourneyConfigurator({ journeyConfig, workspaceId }: JourneyConfiguratorProps) {
  const [stages, setStages] = useState<EditableStage[]>(() => toEditable(journeyConfig));
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  function toggleStep(stageId: string, stepId: string) {
    setStages((prev) =>
      prev.map((stage) =>
        stage.id !== stageId
          ? stage
          : {
              ...stage,
              steps: stage.steps.map((step) =>
                step.id !== stepId || step.required
                  ? step
                  : { ...step, enabled: !step.enabled }
              )
            }
      )
    );
    setSaved(false);
  }

  function setStepLabel(stageId: string, stepId: string, value: string) {
    setStages((prev) =>
      prev.map((stage) =>
        stage.id !== stageId
          ? stage
          : {
              ...stage,
              steps: stage.steps.map((step) =>
                step.id !== stepId ? step : { ...step, customLabel: value }
              )
            }
      )
    );
    setSaved(false);
  }

  function toggleEditingStep(stageId: string, stepId: string) {
    setStages((prev) =>
      prev.map((stage) =>
        stage.id !== stageId
          ? stage
          : {
              ...stage,
              steps: stage.steps.map((step) =>
                step.id !== stepId ? step : { ...step, editing: !step.editing }
              )
            }
      )
    );
  }

  function enabledCount(stage: EditableStage) {
    return stage.steps.filter((s) => s.enabled).length;
  }

  function handleSave() {
    startTransition(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      setSaved(true);
    });
  }

  function handleReset() {
    setStages(toEditable(journeyConfig));
    setSaved(false);
  }

  return (
    <div className="journey-config-shell">
      <div className="journey-config-actions">
        <p className="body-copy">
          {stages.reduce((acc, s) => acc + enabledCount(s), 0)} steps enabled across{" "}
          {stages.length} stages.
        </p>
        <div className="hero-actions">
          <button
            className="primary-button"
            type="button"
            onClick={handleSave}
            disabled={isPending}
          >
            {isPending ? "Saving..." : saved ? "Saved" : "Save changes"}
          </button>
          <button className="secondary-button" type="button" onClick={handleReset}>
            Reset to defaults
          </button>
        </div>
      </div>

      {saved && (
        <div className="notice notice-success" style={{ marginBottom: "18px" }}>
          <strong>Journey configuration saved.</strong>
          <p>New members and experiments will use these settings going forward.</p>
        </div>
      )}

      <div className="journey-stages-grid">
        {stages.map((stage) => (
          <div className="journey-stage-panel" key={stage.id}>
            <div className="journey-stage-header">
              <div>
                <span className="panel-eyebrow">{stage.key}</span>
                <h3>{stage.label}</h3>
                <p className="body-copy">{stage.description}</p>
              </div>
              <span className="stage-count">
                {enabledCount(stage)}/{stage.steps.length}
              </span>
            </div>

            <div className="journey-step-list">
              {stage.steps.map((step) => (
                <div
                  key={step.id}
                  className={`journey-step-row ${step.enabled ? "journey-step-enabled" : "journey-step-disabled"}`}
                >
                  <div className="journey-step-toggle-col">
                    <button
                      type="button"
                      className={`toggle-btn ${step.enabled ? "toggle-on" : "toggle-off"}`}
                      onClick={() => toggleStep(stage.id, step.id)}
                      disabled={step.required}
                      aria-label={step.enabled ? "Disable step" : "Enable step"}
                      title={step.required ? "Required — cannot be disabled" : undefined}
                    >
                      <span className="toggle-knob" />
                    </button>
                  </div>

                  <div className="journey-step-body">
                    <div className="journey-step-title-row">
                      {step.editing ? (
                        <input
                          className="step-label-input"
                          value={step.customLabel ?? step.label}
                          onChange={(e) => setStepLabel(stage.id, step.id, e.target.value)}
                          onBlur={() => toggleEditingStep(stage.id, step.id)}
                          autoFocus
                        />
                      ) : (
                        <span className="journey-step-label">
                          {step.customLabel ?? step.label}
                        </span>
                      )}
                      <div className="journey-step-meta">
                        {step.required && (
                          <span className="required-badge">Required</span>
                        )}
                        <button
                          type="button"
                          className="ghost-button step-edit-btn"
                          onClick={() => toggleEditingStep(stage.id, step.id)}
                          title="Rename step"
                        >
                          {step.editing ? "Done" : "Rename"}
                        </button>
                      </div>
                    </div>
                    <span className="journey-step-description">{step.description}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="journey-config-actions" style={{ marginTop: "24px" }}>
        <div className="hero-actions">
          <button
            className="primary-button"
            type="button"
            onClick={handleSave}
            disabled={isPending}
          >
            {isPending ? "Saving..." : saved ? "Saved" : "Save changes"}
          </button>
          <button className="secondary-button" type="button" onClick={handleReset}>
            Reset to defaults
          </button>
        </div>
      </div>
    </div>
  );
}
