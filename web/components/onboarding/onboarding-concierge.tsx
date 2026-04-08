"use client";

import { useState, useTransition } from "react";

import type { OnboardingSessionRecord } from "@/lib/labframe/types";

type OnboardingConciergeProps = {
  workspaceId: string;
  session?: OnboardingSessionRecord;
};

export function OnboardingConcierge({
  workspaceId,
  session
}: OnboardingConciergeProps) {
  const [messages, setMessages] = useState(
    session?.transcript ?? [
      {
        role: "assistant" as const,
        content:
          "Tell me about your lab domain, the tools you rely on, the experiments you repeat, the failure modes you worry about, and what a successful AI workflow should help your team do."
      }
    ]
  );
  const [draft, setDraft] = useState("");
  const [playbook, setPlaybook] = useState(session?.playbook ?? []);
  const [templates, setTemplates] = useState(session?.suggestedTemplates ?? []);
  const [connectors, setConnectors] = useState(
    session?.suggestedConnectors ?? []
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="analyze-grid">
      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Guided setup</span>
          <h2>AI onboarding concierge</h2>
        </div>
        <div className="chat-stack">
          {messages.map((message, index) => (
            <div
              key={`${message.role}-${index}`}
              className={`chat-bubble chat-bubble-${message.role}`}
            >
              <strong>{message.role === "assistant" ? "Labframe" : "You"}</strong>
              <div>{message.content}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Your reply</span>
          <h2>Describe your lab stack</h2>
        </div>
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft.trim()) {
              return;
            }

            setError(null);
            const nextMessages = [
              ...messages,
              { role: "user" as const, content: draft.trim() }
            ];
            setMessages(nextMessages);
            setDraft("");

            startTransition(async () => {
              const response = await fetch("/api/onboarding/session", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json"
                },
                body: JSON.stringify({
                  workspaceId,
                  transcript: nextMessages
                })
              });

              if (!response.ok) {
                setError("Unable to update onboarding right now.");
                return;
              }

              const payload = (await response.json()) as {
                assistantMessage: string;
                playbook: string[];
                suggestedTemplates: string[];
                suggestedConnectors: string[];
              };

              setMessages((current) => [
                ...current,
                {
                  role: "assistant",
                  content: payload.assistantMessage
                }
              ]);
              setPlaybook(payload.playbook);
              setTemplates(payload.suggestedTemplates);
              setConnectors(payload.suggestedConnectors);
            });
          }}
        >
          <div className="field">
            <label htmlFor="onboarding-message">Latest answer</label>
            <textarea
              id="onboarding-message"
              placeholder="We run electrochemistry experiments, use oscilloscopes and CSV exports, and want AI to spot drift before a run fails..."
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
          <button className="primary-button" type="submit" disabled={isPending}>
            {isPending ? "Updating workspace playbook..." : "Continue onboarding"}
          </button>
          {error ? <div className="notice notice-danger">{error}</div> : null}
        </form>
      </div>

      <div className="panel">
        <div className="panel-header">
          <span className="panel-eyebrow">Generated setup</span>
          <h2>Workspace playbook</h2>
        </div>
        <div className="stack">
          <div>
            <h3>First actions</h3>
            <ul className="compact-list">
              {playbook.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Suggested templates</h3>
            <div className="chip-row">
              {templates.map((item) => (
                <span className="chip" key={item}>
                  {item}
                </span>
              ))}
            </div>
          </div>
          <div>
            <h3>Suggested connectors</h3>
            <div className="chip-row">
              {connectors.map((item) => (
                <span className="chip" key={item}>
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
