"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";

import type { ProjectAutonomy } from "@/lib/labframe/types";

type Message = { role: "assistant" | "user"; content: string };

type Shape = {
  name: string;
  description: string;
  labTag: string | null;
  experimentType:
    | "general"
    | "wet-lab"
    | "ml-research"
    | "robotics"
    | "analytical-chem"
    | "microscopy";
  autonomy: ProjectAutonomy;
  sections: Array<{
    title: string;
    summary: string;
    sectionType: string;
    items: string[];
  }>;
  suggestedIntegrations: string[];
  nextQuestion: string | null;
  confidence: "low" | "medium" | "high";
};

type CreateProjectProps = {
  existingProjects?: Array<{ id: string; name: string; metadata?: unknown }>;
};

const OPENING_QUESTION =
  "What are you working on? Tell me about the project — what you're studying, what lab or group you're in, what equipment or tools you use, and how autonomous you want the AI to be.";

export function CreateProject({ existingProjects = [] }: CreateProjectProps) {
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);

  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: OPENING_QUESTION },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [shape, setShape] = useState<Shape | null>(null);
  const [isPending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, shape]);

  // Auto-grow the chat textarea as the user types.
  useEffect(() => {
    const el = chatInputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 260)}px`;
  }, [chatInput]);

  function sendTurn() {
    const trimmed = chatInput.trim();
    if (!trimmed) return;

    const nextMessages: Message[] = [...messages, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setChatInput("");
    setError(null);

    startTransition(async () => {
      const res = await fetch("/api/projects/shape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: nextMessages }),
      });

      if (!res.ok) {
        const { error: msg } = await res.json().catch(() => ({ error: "Shape request failed." }));
        setError(msg);
        return;
      }

      const { shape: newShape } = (await res.json()) as { shape: Shape };
      setShape(newShape);

      if (newShape.nextQuestion) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: newShape.nextQuestion as string },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              "Here's what I've shaped. Edit anything on the right, then confirm to open your project.",
          },
        ]);
      }
    });
  }

  function updateShape(patch: Partial<Shape>) {
    if (!shape) return;
    setShape({ ...shape, ...patch });
  }

  function updateSection(index: number, patch: Partial<Shape["sections"][number]>) {
    if (!shape) return;
    setShape({
      ...shape,
      sections: shape.sections.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    });
  }

  function deleteSection(index: number) {
    if (!shape) return;
    setShape({ ...shape, sections: shape.sections.filter((_, i) => i !== index) });
  }

  function addSection() {
    if (!shape) return;
    setShape({
      ...shape,
      sections: [
        ...shape.sections,
        { title: "New section", summary: "", sectionType: "notes", items: [] },
      ],
    });
  }

  function toggleIntegration(slug: string) {
    if (!shape) return;
    const has = shape.suggestedIntegrations.includes(slug);
    setShape({
      ...shape,
      suggestedIntegrations: has
        ? shape.suggestedIntegrations.filter((s) => s !== slug)
        : [...shape.suggestedIntegrations, slug],
    });
  }

  function confirmCreate() {
    if (!shape) return;
    setCreating(true);
    setError(null);
    (async () => {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: shape.name,
          description: shape.description,
          labTag: shape.labTag ?? undefined,
          experimentType: shape.experimentType,
          autonomy: shape.autonomy,
          sections: shape.sections,
          integrations: shape.suggestedIntegrations,
          source: "ai-generated",
        }),
      });

      if (!res.ok) {
        const { error: msg } = await res.json().catch(() => ({ error: "Creation failed." }));
        setError(msg);
        setCreating(false);
        return;
      }

      const { projectId } = (await res.json()) as { projectId: string };
      router.push(`/app/projects/${projectId}` as Route);
    })();
  }

  const readyToCreate =
    shape !== null && (shape.nextQuestion === null || shape.confidence !== "low");

  return (
    <div className="cp-shell cp-shell-split">
      <div className="cp-split-chat">
        <div className="cp-header">
          <h1>New project</h1>
          <p>Describe what you&rsquo;re working on. I&rsquo;ll shape the project for you.</p>
        </div>

        <div className="configure-messages" style={{ flex: 1, overflowY: "auto" }}>
          {messages.map((msg, i) => (
            <div key={i} className={`configure-bubble configure-bubble-${msg.role}`}>
              {msg.role === "assistant" && <span className="configure-sender">Labframe</span>}
              <p>{msg.content}</p>
            </div>
          ))}
          {isPending && (
            <div className="configure-bubble configure-bubble-assistant">
              <span className="configure-sender">Labframe</span>
              <p className="configure-typing">Shaping…</p>
            </div>
          )}
          {error && <div className="notice notice-danger">{error}</div>}
          <div ref={bottomRef} />
        </div>

        <form
          className="configure-input-row cp-chat-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            sendTurn();
          }}
        >
          <textarea
            ref={chatInputRef}
            className="configure-input cp-chat-input"
            rows={2}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendTurn();
              }
            }}
            placeholder={shape && !shape.nextQuestion ? "Add more context…" : "Your answer… (Enter to send, Shift+Enter for new line)"}
            autoFocus
            disabled={isPending || creating}
          />
          <button
            className="configure-send"
            type="submit"
            disabled={!chatInput.trim() || isPending || creating}
          >
            Send
          </button>
        </form>

        {existingProjects.length > 0 && (
          <div className="cp-existing">
            <span className="sidebar-label">Your other projects</span>
            <ul>
              {existingProjects.slice(0, 4).map((p) => (
                <li key={p.id}>{p.name}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="cp-split-preview">
        {!shape ? (
          <div className="cp-preview-empty">
            <p>A preview will appear here once you describe your project.</p>
          </div>
        ) : (
          <div className="cp-preview-inner">
            <div className="cp-preview-header">
              <div className="field">
                <label>Project name</label>
                <input
                  className="pw-section-title-input"
                  value={shape.name}
                  onChange={(e) => updateShape({ name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Description</label>
                <textarea
                  className="pw-section-content-input cp-description-input"
                  value={shape.description}
                  onChange={(e) => updateShape({ description: e.target.value })}
                  rows={6}
                  placeholder="One-paragraph summary of the project."
                />
              </div>
              <div className="cp-preview-row">
                <div className="field" style={{ flex: 1 }}>
                  <label>Lab / group</label>
                  <input
                    className="pw-section-title-input"
                    value={shape.labTag ?? ""}
                    onChange={(e) =>
                      updateShape({ labTag: e.target.value.trim() ? e.target.value : null })
                    }
                    placeholder="Chen Lab · MIT"
                  />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label>Domain</label>
                  <select
                    className="pw-section-title-input"
                    value={shape.experimentType}
                    onChange={(e) =>
                      updateShape({
                        experimentType: e.target.value as Shape["experimentType"],
                      })
                    }
                  >
                    <option value="general">General</option>
                    <option value="wet-lab">Wet lab</option>
                    <option value="ml-research">ML research</option>
                    <option value="robotics">Robotics</option>
                    <option value="analytical-chem">Analytical chemistry</option>
                    <option value="microscopy">Microscopy / imaging</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label>Autonomy default</label>
                <AutonomyDial
                  value={shape.autonomy}
                  onChange={(v) => updateShape({ autonomy: v })}
                />
              </div>
            </div>

            <div className="cp-preview-section-list">
              <div className="cp-preview-section-header">
                <span className="sidebar-label">Sections</span>
                <button className="secondary-button" onClick={addSection}>
                  + Add
                </button>
              </div>
              {shape.sections.map((section, i) => (
                <div key={i} className="cp-section-card">
                  <input
                    className="cp-section-title-input"
                    value={section.title}
                    onChange={(e) => updateSection(i, { title: e.target.value })}
                  />
                  <textarea
                    className="cp-section-content-input"
                    value={section.summary}
                    onChange={(e) => updateSection(i, { summary: e.target.value })}
                    rows={2}
                  />
                  {section.items.length > 0 && (
                    <ul className="cp-section-items">
                      {section.items.map((item, j) => (
                        <li key={j}>{item}</li>
                      ))}
                    </ul>
                  )}
                  <button
                    className="ghost-link"
                    style={{ color: "rgba(200,60,60,0.7)", alignSelf: "flex-start" }}
                    onClick={() => deleteSection(i)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            {shape.suggestedIntegrations.length > 0 && (
              <div className="cp-preview-section-list">
                <span className="sidebar-label">Integrations to connect</span>
                <div className="cp-integration-chips">
                  {shape.suggestedIntegrations.map((slug) => (
                    <span key={slug} className="cp-integration-chip">
                      {slug}
                      <button className="ghost-link" onClick={() => toggleIntegration(slug)}>
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
                <span className="field-help">
                  Flagged for setup after the project is created — you&rsquo;ll be prompted from the project
                  page.
                </span>
              </div>
            )}

            <div className="cp-preview-footer">
              <button
                className="primary-button"
                onClick={confirmCreate}
                disabled={!readyToCreate || creating}
              >
                {creating ? "Creating…" : "Create project →"}
              </button>
              {!readyToCreate && (
                <span className="field-help">Answer one more question to finish the shape.</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function AutonomyDial({
  value,
  onChange,
  size = "md",
}: {
  value: ProjectAutonomy;
  onChange: (v: ProjectAutonomy) => void;
  size?: "sm" | "md";
}) {
  const options: Array<{ id: ProjectAutonomy; label: string; hint: string }> = [
    { id: "advise", label: "Advise", hint: "Plans & reports only. No code execution." },
    { id: "suggest", label: "Suggest", hint: "Proposes code; you approve every run." },
    { id: "do", label: "Do", hint: "Runs code automatically. Approval only for major design decisions." },
  ];
  return (
    <div className={`autonomy-dial autonomy-dial-${size}`}>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          className={`autonomy-opt${value === opt.id ? " autonomy-opt-active" : ""}`}
          onClick={() => onChange(opt.id)}
          title={opt.hint}
        >
          <strong>{opt.label}</strong>
          {size === "md" && <span>{opt.hint}</span>}
        </button>
      ))}
    </div>
  );
}
