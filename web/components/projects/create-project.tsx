"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";

import type { ProjectSectionRecord } from "@/lib/labframe/types";

type Mode = "choose" | "blank" | "ai" | "template" | "prior";
type AiStep = "intake" | "preview" | "saving";

type Message = { role: "assistant" | "user"; content: string };

const INTAKE_QUESTIONS = [
  "What are you trying to do? Describe the goal of this project.",
  "What system or sample are you working with? (cell line, organism, reagent, etc.)",
  "What stage are you in? (early planning, mid-experiment, troubleshooting, analysis)",
  "What constraints do you have? (time, equipment limits, sample availability, etc. — or skip)",
  "What has already been tried? (previous approaches, failed runs — or skip if new)",
  "What does success look like? How will you know the project worked?",
];

const INTAKE_KEYS = ["goal", "systemSample", "stage", "constraints", "priorAttempts", "success"];

type CreateProjectProps = {
  workspaceId: string;
  workspaceContext?: string;
  existingProjects?: Array<{ id: string; name: string; metadata?: unknown }>;
};

export function CreateProject({ workspaceId, workspaceContext = "", existingProjects = [] }: CreateProjectProps) {
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<Mode>("choose");
  const [aiStep, setAiStep] = useState<AiStep>("intake");

  // Blank mode
  const [blankName, setBlankName] = useState("");

  // AI mode
  const [messages, setMessages] = useState<Message[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [intakeAnswers, setIntakeAnswers] = useState<Record<string, string>>({});
  const [chatInput, setChatInput] = useState("");
  const [generatedSections, setGeneratedSections] = useState<ProjectSectionRecord[]>([]);
  const [generatedName, setGeneratedName] = useState("");
  const [generatedType, setGeneratedType] = useState("");
  const [generatedActivityLabel, setGeneratedActivityLabel] = useState("experiment");
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (mode === "ai" && messages.length === 0) {
      setMessages([{ role: "assistant", content: INTAKE_QUESTIONS[0] }]);
    }
  }, [mode, messages.length]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function handleIntakeSend() {
    const trimmed = chatInput.trim();
    if (!trimmed) return;

    const key = INTAKE_KEYS[questionIndex];
    const updated = { ...intakeAnswers, [key]: trimmed };
    setIntakeAnswers(updated);

    const userMsg: Message = { role: "user", content: trimmed };
    const nextIndex = questionIndex + 1;

    if (nextIndex < INTAKE_QUESTIONS.length) {
      setMessages((prev) => [...prev, userMsg, { role: "assistant", content: INTAKE_QUESTIONS[nextIndex] }]);
      setQuestionIndex(nextIndex);
      setChatInput("");
      return;
    }

    setMessages((prev) => [
      ...prev,
      userMsg,
      { role: "assistant", content: "Generating your project workspace…" },
    ]);
    setChatInput("");

    startTransition(async () => {
      const res = await fetch("/api/projects/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...updated, workspaceContext }),
      });

      if (!res.ok) {
        setError("Failed to generate project. Try again.");
        return;
      }

      const { project } = (await res.json()) as {
        project: {
          name: string;
          experimentType: string;
          activityLabel?: string;
          sections: ProjectSectionRecord[];
        };
      };

      setGeneratedName(project.name);
      setGeneratedType(project.experimentType);
      setGeneratedActivityLabel(project.activityLabel ?? "experiment");
      setGeneratedSections(project.sections);
      setAiStep("preview");
    });
  }

  function deleteSection(id: string) {
    setGeneratedSections((prev) => prev.filter((s) => s.id !== id));
  }

  function startEdit(section: ProjectSectionRecord) {
    setEditingSectionId(section.id);
    setEditContent([section.summary, ...(section.items ?? [])].filter(Boolean).join("\n"));
  }

  function saveEdit(id: string) {
    const lines = editContent.split("\n").map((l) => l.trim()).filter(Boolean);
    setGeneratedSections((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, summary: lines[0] ?? "", items: lines.slice(1) } : s
      )
    );
    setEditingSectionId(null);
  }

  function addSection() {
    const newId = Math.random().toString(36).slice(2);
    setGeneratedSections((prev) => [
      ...prev,
      { id: newId, title: "New section", summary: "", items: [] },
    ]);
    setEditingSectionId(newId);
    setEditContent("");
  }

  function confirmCreate() {
    startTransition(async () => {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          name: generatedName,
          source: "ai-generated",
          experimentType: generatedType,
          metadata: {
            source: "ai-generated",
            intake: intakeAnswers,
            activityLabel: generatedActivityLabel,
            sections: generatedSections,
          },
        }),
      });

      if (!res.ok) {
        setError("Failed to save project.");
        return;
      }

      const { projectId } = (await res.json()) as { projectId: string };
      router.push(`/app/projects/${projectId}` as Route);
    });
  }

  function createBlank() {
    if (!blankName.trim()) return;
    startTransition(async () => {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          name: blankName.trim(),
          source: "blank",
          metadata: { source: "blank", sections: [] },
        }),
      });

      if (!res.ok) {
        setError("Failed to create project.");
        return;
      }

      const { projectId } = (await res.json()) as { projectId: string };
      router.push(`/app/projects/${projectId}` as Route);
    });
  }

  // ── Choose mode ──────────────────────────────────────────────────────────────

  if (mode === "choose") {
    return (
      <div className="cp-shell">
        <div className="cp-header">
          <h1>New project</h1>
          <p>How do you want to start?</p>
        </div>
        <div className="cp-options">
          {[
            {
              id: "blank" as Mode,
              title: "Blank",
              desc: "Start with an empty workspace. Add sections as you go.",
            },
            {
              id: "ai" as Mode,
              title: "AI-generated",
              desc: "Answer 6 quick questions. The AI builds a structured workspace tailored to your experiment.",
            },
            {
              id: "prior" as Mode,
              title: "Use a prior project",
              desc: "Copy the structure from one of your existing projects.",
            },
            {
              id: "template" as Mode,
              title: "Use a lab template",
              desc: "Start from a saved template your workspace has built up.",
            },
          ].map((opt) => (
            <button
              key={opt.id}
              className="cp-option"
              onClick={() => setMode(opt.id)}
            >
              <strong>{opt.title}</strong>
              <span>{opt.desc}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── Blank mode ────────────────────────────────────────────────────────────────

  if (mode === "blank") {
    return (
      <div className="cp-shell">
        <button className="cp-back" onClick={() => setMode("choose")}>← Back</button>
        <div className="cp-header">
          <h1>New blank project</h1>
        </div>
        <form
          className="cp-form"
          onSubmit={(e) => { e.preventDefault(); createBlank(); }}
        >
          <div className="field">
            <label htmlFor="blank-name">Project name</label>
            <input
              id="blank-name"
              value={blankName}
              onChange={(e) => setBlankName(e.target.value)}
              placeholder="qPCR Primer Optimization"
              autoFocus
              required
            />
          </div>
          {error && <div className="notice notice-danger">{error}</div>}
          <button className="primary-button" type="submit" disabled={isPending || !blankName.trim()}>
            {isPending ? "Creating…" : "Create project"}
          </button>
        </form>
      </div>
    );
  }

  // ── Prior project ─────────────────────────────────────────────────────────────

  if (mode === "prior") {
    return (
      <div className="cp-shell">
        <button className="cp-back" onClick={() => setMode("choose")}>← Back</button>
        <div className="cp-header">
          <h1>Copy a prior project</h1>
          <p>Choose a project to copy its section structure.</p>
        </div>
        {existingProjects.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>No existing projects yet.</p>
        ) : (
          <div className="cp-options">
            {existingProjects.map((p) => (
              <button
                key={p.id}
                className="cp-option"
                onClick={() => {
                  const meta = p.metadata as { sections?: ProjectSectionRecord[] } | null;
                  setGeneratedSections(meta?.sections ?? []);
                  setGeneratedName(`Copy of ${p.name}`);
                  setGeneratedType("general");
                  setMode("ai");
                  setAiStep("preview");
                }}
              >
                <strong>{p.name}</strong>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── Template mode (placeholder) ──────────────────────────────────────────────

  if (mode === "template") {
    return (
      <div className="cp-shell">
        <button className="cp-back" onClick={() => setMode("choose")}>← Back</button>
        <div className="cp-header">
          <h1>Lab templates</h1>
          <p>No templates saved yet. Create a project and save it as a template.</p>
        </div>
        <button className="secondary-button" onClick={() => setMode("choose")}>Back to options</button>
      </div>
    );
  }

  // ── AI intake ─────────────────────────────────────────────────────────────────

  if (mode === "ai" && aiStep === "intake") {
    return (
      <div className="cp-shell">
        <button className="cp-back" onClick={() => setMode("choose")}>← Back</button>
        <div className="configure-shell" style={{ height: "calc(100vh - 160px)" }}>
          <div className="configure-messages">
            {messages.map((msg, i) => (
              <div key={i} className={`configure-bubble configure-bubble-${msg.role}`}>
                {msg.role === "assistant" && <span className="configure-sender">Labframe</span>}
                <p>{msg.content}</p>
              </div>
            ))}
            {isPending && (
              <div className="configure-bubble configure-bubble-assistant">
                <span className="configure-sender">Labframe</span>
                <p className="configure-typing">Generating workspace structure…</p>
              </div>
            )}
            {error && <div className="notice notice-danger">{error}</div>}
            <div ref={bottomRef} />
          </div>
          <form
            className="configure-input-row"
            onSubmit={(e) => { e.preventDefault(); handleIntakeSend(); }}
          >
            <input
              className="configure-input"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Your answer…"
              autoFocus
              disabled={isPending}
            />
            <button
              className="configure-send"
              type="submit"
              disabled={!chatInput.trim() || isPending}
            >
              Send
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── AI preview ────────────────────────────────────────────────────────────────

  if (mode === "ai" && aiStep === "preview") {
    return (
      <div className="cp-shell cp-preview-shell">
        <div className="cp-preview-header">
          <div>
            <h1>{generatedName}</h1>
            {generatedType && <span className="cp-type-badge">{generatedType}</span>}
          </div>
          <div style={{ display: "flex", gap: "10px" }}>
            <button className="secondary-button" onClick={addSection}>+ Add section</button>
            <button
              className="primary-button"
              onClick={confirmCreate}
              disabled={isPending}
            >
              {isPending ? "Saving…" : "Confirm and open →"}
            </button>
          </div>
        </div>

        <p style={{ color: "var(--muted)", fontSize: "0.88rem", marginBottom: "24px" }}>
          Review the generated structure. Edit, delete, or add sections before saving.
        </p>

        {error && <div className="notice notice-danger">{error}</div>}

        <div className="cp-sections">
          {generatedSections.map((section) => (
            <div key={section.id} className="cp-section-card">
              {editingSectionId === section.id ? (
                <div className="cp-section-edit">
                  <input
                    className="cp-section-title-input"
                    defaultValue={section.title}
                    onChange={(e) =>
                      setGeneratedSections((prev) =>
                        prev.map((s) => s.id === section.id ? { ...s, title: e.target.value } : s)
                      )
                    }
                  />
                  <textarea
                    className="cp-section-content-input"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    placeholder="Section summary on first line, then items one per line…"
                    rows={5}
                  />
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button className="primary-button" style={{ fontSize: "0.82rem", padding: "8px 14px" }} onClick={() => saveEdit(section.id)}>Save</button>
                    <button className="secondary-button" style={{ fontSize: "0.82rem", padding: "8px 14px" }} onClick={() => setEditingSectionId(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="cp-section-card-header">
                    <strong>{section.title}</strong>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button className="ghost-link" onClick={() => startEdit(section)}>Edit</button>
                      <button className="ghost-link" style={{ color: "rgba(200,60,60,0.7)" }} onClick={() => deleteSection(section.id)}>Delete</button>
                    </div>
                  </div>
                  {section.summary && <p className="cp-section-summary">{section.summary}</p>}
                  {section.items?.length > 0 && (
                    <ul className="cp-section-items">
                      {section.items.map((item, i) => <li key={i}>{item}</li>)}
                    </ul>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
}
