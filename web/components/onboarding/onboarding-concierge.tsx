"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { OnboardingSessionRecord } from "@/lib/labframe/types";

type OnboardingConciergeProps = {
  workspaceId: string;
  session?: OnboardingSessionRecord;
};

const defaultAnswers = {
  researchArea: "",
  experimentTypes: "",
  teamRoles: "",
  institutionName: "",
  preferredOutputStyle: "",
  safetyNotes: "",
  instruments: ""
};

export function OnboardingConcierge({
  workspaceId,
  session
}: OnboardingConciergeProps) {
  const router = useRouter();
  const [answers, setAnswers] = useState({
    researchArea: session?.answers?.researchArea ?? "",
    experimentTypes: session?.answers?.experimentTypes?.join(", ") ?? "",
    teamRoles: session?.answers?.teamRoles?.join(", ") ?? "",
    institutionName: session?.answers?.institutionName ?? "",
    preferredOutputStyle: session?.answers?.preferredOutputStyle ?? "",
    safetyNotes: session?.answers?.safetyNotes ?? "",
    instruments: session?.answers?.instruments?.join(", ") ?? ""
  });
  const [summary, setSummary] = useState(session);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="journey-grid">
      <section className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Step 1</span>
          <h2>Orient the workspace</h2>
        </div>
        <p className="body-copy">
          Instead of dropping people into a blank chat, Labframe asks for the
          minimum context needed to generate useful project scaffolds and AI
          modes for the whole lab.
        </p>
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);

            const userSummary = [
              `Research area: ${answers.researchArea || "Not provided"}`,
              `Experiment types: ${answers.experimentTypes || "Not provided"}`,
              `Team roles: ${answers.teamRoles || "Not provided"}`,
              `Institution / lab: ${answers.institutionName || "Not provided"}`,
              `Preferred output style: ${answers.preferredOutputStyle || "Not provided"}`,
              `Safety or compliance notes: ${answers.safetyNotes || "Not provided"}`,
              `Instruments / platforms: ${answers.instruments || "Not provided"}`
            ].join("\n");

            const transcript = [
              {
                role: "assistant" as const,
                content:
                  "I’ll turn this setup into templates, AI modes, and workspace defaults."
              },
              {
                role: "user" as const,
                content: userSummary
              }
            ];

            startTransition(async () => {
              const response = await fetch("/api/onboarding/session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ workspaceId, transcript })
              });

              if (!response.ok) {
                setError("Unable to save onboarding right now.");
                return;
              }

              const payload = (await response.json()) as {
                assistantMessage: string;
                playbook: string[];
                suggestedTemplates: string[];
                suggestedConnectors: string[];
                answers?: OnboardingSessionRecord["answers"];
              };
              setSummary({
                ...(session ?? {
                  id: "local",
                  workspaceId,
                  status: "complete",
                  transcript,
                  playbook: [],
                  suggestedTemplates: [],
                  suggestedConnectors: [],
                  updatedAt: new Date().toISOString()
                }),
                transcript: [
                  ...transcript,
                  { role: "assistant", content: payload.assistantMessage ?? "" }
                ],
                answers: payload.answers ?? {
                  researchArea: answers.researchArea,
                  experimentTypes: answers.experimentTypes
                    .split(",")
                    .map((item) => item.trim())
                    .filter(Boolean),
                  teamRoles: answers.teamRoles
                    .split(",")
                    .map((item) => item.trim())
                    .filter(Boolean),
                  institutionName: answers.institutionName,
                  preferredOutputStyle: answers.preferredOutputStyle,
                  safetyNotes: answers.safetyNotes,
                  instruments: answers.instruments
                    .split(",")
                    .map((item) => item.trim())
                    .filter(Boolean)
                },
                playbook: payload.playbook ?? [],
                suggestedTemplates: payload.suggestedTemplates ?? [],
                suggestedConnectors: payload.suggestedConnectors ?? [],
                updatedAt: new Date().toISOString()
              });

              // Redirect new users to their workspace; existing users stay on the page.
              if (!session) {
                router.push("/app");
              }
            });
          }}
        >
          <div className="field">
            <label htmlFor="research-area">Research area</label>
            <input
              id="research-area"
              value={answers.researchArea}
              onChange={(event) =>
                setAnswers((current) => ({
                  ...current,
                  researchArea: event.target.value
                }))
              }
              placeholder="Immune cell activation, CRISPR screening, stem cell differentiation..."
            />
          </div>
          <div className="field">
            <label htmlFor="experiment-types">Typical experiment types</label>
            <input
              id="experiment-types"
              value={answers.experimentTypes}
              onChange={(event) =>
                setAnswers((current) => ({
                  ...current,
                  experimentTypes: event.target.value
                }))
              }
              placeholder="qPCR, flow cytometry, mammalian cell culture"
            />
          </div>
          <div className="field">
            <label htmlFor="team-roles">Team roles</label>
            <input
              id="team-roles"
              value={answers.teamRoles}
              onChange={(event) =>
                setAnswers((current) => ({
                  ...current,
                  teamRoles: event.target.value
                }))
              }
              placeholder="PI, postdoc, grad students, technician"
            />
          </div>
          <div className="field">
            <label htmlFor="institution-name">Institution / lab name</label>
            <input
              id="institution-name"
              value={answers.institutionName}
              onChange={(event) =>
                setAnswers((current) => ({
                  ...current,
                  institutionName: event.target.value
                }))
              }
              placeholder="Nguyen Lab"
            />
          </div>
          <div className="field">
            <label htmlFor="output-style">Preferred output style</label>
            <input
              id="output-style"
              value={answers.preferredOutputStyle}
              onChange={(event) =>
                setAnswers((current) => ({
                  ...current,
                  preferredOutputStyle: event.target.value
                }))
              }
              placeholder="Concise checklists plus experiment logs"
            />
          </div>
          <div className="field">
            <label htmlFor="safety-notes">Safety or compliance notes</label>
            <textarea
              id="safety-notes"
              value={answers.safetyNotes}
              onChange={(event) =>
                setAnswers((current) => ({
                  ...current,
                  safetyNotes: event.target.value
                }))
              }
              placeholder="BSL-2 handling, donor sample traceability, IRB constraints..."
            />
          </div>
          <div className="field">
            <label htmlFor="instruments">Common instruments / platforms</label>
            <input
              id="instruments"
              value={answers.instruments}
              onChange={(event) =>
                setAnswers((current) => ({
                  ...current,
                  instruments: event.target.value
                }))
              }
              placeholder="CytoFLEX, qPCR thermocycler, incubator"
            />
          </div>
          <button className="primary-button" type="submit" disabled={isPending}>
            {isPending ? "Generating workspace setup..." : "Generate workspace setup"}
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={() => setAnswers(defaultAnswers)}
          >
            Reset answers
          </button>
          {error ? <div className="notice notice-danger">{error}</div> : null}
        </form>
      </section>

      <section className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Step 2</span>
          <h2>What the system learns</h2>
        </div>
        <div className="stack">
          <div className="journey-card">
            <strong>Research area</strong>
            <span>{summary?.answers?.researchArea ?? "Waiting for onboarding"}</span>
          </div>
          <div className="journey-card">
            <strong>Experiment families</strong>
            <span>
              {summary?.answers?.experimentTypes?.join(", ") ??
                "No experiment families yet"}
            </span>
          </div>
          <div className="journey-card">
            <strong>Output defaults</strong>
            <span>
              {summary?.answers?.preferredOutputStyle ?? "No formatting preference yet"}
            </span>
          </div>
          <div className="journey-card">
            <strong>Lab context</strong>
            <span>
              {summary?.answers?.institutionName ??
                "No institution or lab name captured yet"}
            </span>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Step 3</span>
          <h2>Generated workspace playbook</h2>
        </div>
        <div className="stack">
          <div>
            <h3>First actions</h3>
            <ul className="compact-list">
              {(summary?.playbook ?? []).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Suggested templates</h3>
            <div className="chip-row">
              {(summary?.suggestedTemplates ?? []).map((item) => (
                <span className="chip" key={item}>
                  {item}
                </span>
              ))}
            </div>
          </div>
          <div>
            <h3>Suggested connectors</h3>
            <div className="chip-row">
              {(summary?.suggestedConnectors ?? []).map((item) => (
                <span className="chip" key={item}>
                  {item}
                </span>
              ))}
            </div>
          </div>
          {summary?.transcript?.at(-1)?.content ? (
            <div className="notice">
              <strong>AI summary</strong>
              <p>{summary.transcript.at(-1)?.content}</p>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
