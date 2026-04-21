"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import Link from "next/link";

import { ThemeToggle } from "@/components/ui/theme-toggle";
import { SectionLibrary } from "@/components/projects/section-library";
import { ExperimentLogSection } from "@/components/projects/sections/experiment-log-section";
import { SummarySection } from "@/components/projects/sections/summary-section";
import { DataConnectorsSection } from "@/components/projects/sections/data-connectors-section";
import type { ProjectSectionRecord, DataEntry, SectionType } from "@/lib/labframe/types";

const INTAKE_QUESTIONS = [
  "What are you trying to do? Describe the goal of this project.",
  "What system or sample are you working with? (cell line, organism, dataset, robot, etc.)",
  "What stage are you at? (early planning, mid-experiment, troubleshooting, analysis)",
  "What constraints do you have? (time, equipment, data limits — or skip)",
  "What has already been tried? (previous approaches or runs — or skip)",
  "What does success look like? How will you know it worked?",
];
const INTAKE_KEYS = ["goal", "systemSample", "stage", "constraints", "priorAttempts", "success"];

type SessionStub = {
  id: string;
  title: string;
  session_type: string;
  summary: string;
  status: string;
  updated_at: string;
};

type ProjectWorkspaceProps = {
  projectId: string;
  workspaceId: string;
  name: string;
  experimentType: string;
  sections: ProjectSectionRecord[];
  sessions: SessionStub[];
  activityLabel?: string;
  intakeAnswers?: Record<string, string>;
  workspaceContext?: string;
};

type Message = { role: "assistant" | "user"; content: string };

const SECTION_TYPE_LABELS: Record<SectionType, string> = {
  objective: "Objective",
  "data-log": "Log",
  analysis: "Analysis",
  protocol: "Protocol",
  corpus: "Corpus",
  results: "Results",
  notes: "Notes",
  timeline: "Timeline",
  literature: "Literature",
};

const SECTION_TYPE_COLORS: Record<SectionType, string> = {
  objective: "#2bbfd4",
  "data-log": "#4a9970",
  analysis: "#9b6de8",
  protocol: "#d4921e",
  corpus: "#e86d6d",
  results: "#2bbfd4",
  notes: "#888",
  timeline: "#d4921e",
  literature: "#888",
};

export function ProjectWorkspace({
  projectId,
  workspaceId,
  name,
  experimentType,
  sections: initialSections,
  sessions: initialSessions,
  activityLabel = "experiment",
  intakeAnswers = {},
  workspaceContext = "",
}: ProjectWorkspaceProps) {
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const reconfBottomRef = useRef<HTMLDivElement>(null);

  // Section state
  const [sections, setSections] = useState(initialSections);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [addingEntryId, setAddingEntryId] = useState<string | null>(null);
  const [newEntryText, setNewEntryText] = useState("");
  const [savingSection, startSectionTransition] = useTransition();

  // Session/chat state
  const [sessions, setSessions] = useState(initialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<Message[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [newSessionTitle, setNewSessionTitle] = useState("");
  const [creatingSession, setCreatingSession] = useState(false);
  const [sendingMsg, startChatTransition] = useTransition();

  // Reconfigure state
  const [reconfigStep, setReconfigStep] = useState<"closed" | "intake" | "preview">("closed");
  const [reconfMessages, setReconfMessages] = useState<Message[]>([]);
  const [reconfQIndex, setReconfQIndex] = useState(0);
  const [reconfAnswers, setReconfAnswers] = useState<Record<string, string>>({});
  const [reconfInput, setReconfInput] = useState("");
  const [newSections, setNewSections] = useState<ProjectSectionRecord[]>([]);
  const [newActivityLabel, setNewActivityLabel] = useState(activityLabel);
  const [reconfPending, startReconfTransition] = useTransition();

  const [showLibrary, setShowLibrary] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  useEffect(() => {
    reconfBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [reconfMessages]);

  // Determine if data-heavy project → "Analyze data" vs "Ask AI"
  const hasDataSections = sections.some(s =>
    (["data-log", "corpus", "analysis"] as SectionType[]).includes(s.sectionType as SectionType)
  );
  const aiCtaLabel = hasDataSections ? `Analyze ${activityLabel}s` : "Ask AI";

  function buildProjectContext() {
    const sectionSummaries = sections
      .map((s) => {
        const entriesText = (s.entries ?? [])
          .map(e => `  [${e.ts}] ${e.text}`)
          .join("\n");
        return `## ${s.title} (${s.sectionType ?? "section"})\n${s.summary ?? ""}\n${(s.items ?? []).join("\n")}${entriesText ? "\nEntries:\n" + entriesText : ""}`;
      })
      .join("\n\n");
    return `Project: ${name}\nType: ${experimentType}\nActivity: ${activityLabel}\n\n${sectionSummaries}`;
  }

  // ── Section editing ──────────────────────────────────────────────────────────

  function startEditSection(s: ProjectSectionRecord) {
    setEditingId(s.id);
    setEditTitle(s.title);
    setEditContent([s.summary, ...(s.items ?? [])].filter(Boolean).join("\n"));
  }

  function saveSection(id: string) {
    const lines = editContent.split("\n").map((l) => l.trim()).filter(Boolean);
    const updated = sections.map((s) =>
      s.id === id
        ? { ...s, title: editTitle || s.title, summary: lines[0] ?? "", items: lines.slice(1) }
        : s
    );
    setSections(updated);
    setEditingId(null);
    persistSections(updated);
  }

  function deleteSection(id: string) {
    const updated = sections.filter((s) => s.id !== id);
    setSections(updated);
    persistSections(updated);
  }

  function addSection(section: ProjectSectionRecord) {
    const updated = [...sections, section];
    setSections(updated);
    persistSections(updated);
    // Auto-open edit for simple text sections
    if (!["data-log", "corpus", "analysis", "summary"].includes(section.sectionType ?? "")) {
      setEditingId(section.id);
      setEditTitle(section.title);
      setEditContent("");
    }
  }

  function addEntry(sectionId: string) {
    const trimmed = newEntryText.trim();
    if (!trimmed) return;
    const entry: DataEntry = { id: Math.random().toString(36).slice(2), ts: new Date().toLocaleString(), text: trimmed };
    const updated = sections.map(s =>
      s.id === sectionId ? { ...s, entries: [...(s.entries ?? []), entry] } : s
    );
    setSections(updated);
    setNewEntryText("");
    setAddingEntryId(null);
    persistSections(updated);
  }

  function persistSections(updated: ProjectSectionRecord[]) {
    startSectionTransition(async () => {
      await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sections: updated }),
      });
    });
  }

  // ── Session chat ─────────────────────────────────────────────────────────────

  function openNewSession() {
    setActiveSessionId(null);
    setChatMessages([{ role: "assistant", content: `I'm ready to help with **${name}**. What would you like to ${hasDataSections ? "analyze or work through" : "explore"}?` }]);
    setCreatingSession(true);
    setChatOpen(true);
  }

  async function openSession(session: SessionStub) {
    setActiveSessionId(session.id);
    setCreatingSession(false);
    const res = await fetch(`/api/projects/${projectId}/sessions`);
    const data = (await res.json()) as { sessions: Array<{ id: string; transcript: Message[] }> };
    const found = data.sessions.find((s) => s.id === session.id);
    setChatMessages(found?.transcript ?? [{ role: "assistant", content: "Session resumed. What would you like to continue?" }]);
    setChatOpen(true);
  }

  function sendMessage() {
    const trimmed = chatInput.trim();
    if (!trimmed) return;

    const newMessages: Message[] = [...chatMessages, { role: "user", content: trimmed }];
    setChatMessages(newMessages);
    setChatInput("");

    startChatTransition(async () => {
      const res = await fetch(`/api/projects/${projectId}/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          sessionId: activeSessionId,
          title: newSessionTitle || `${aiCtaLabel} — ${new Date().toLocaleDateString()}`,
          sessionType: hasDataSections ? "analysis" : "general",
          userMessage: trimmed,
          transcript: chatMessages,
          projectContext: buildProjectContext(),
        }),
      });

      if (!res.ok) { setError("Failed to send message."); return; }

      const { reply, sessionId } = (await res.json()) as { reply: string; sessionId: string };
      setChatMessages((prev) => [...prev, { role: "assistant", content: reply }]);

      if (!activeSessionId) {
        setActiveSessionId(sessionId);
        setCreatingSession(false);
        const listRes = await fetch(`/api/projects/${projectId}/sessions`);
        const listData = (await listRes.json()) as { sessions: SessionStub[] };
        setSessions(listData.sessions);
      }
    });
  }

  // ── Reconfigure ──────────────────────────────────────────────────────────────

  function startReconfigure() {
    const prefilled = { ...intakeAnswers };
    setReconfAnswers(prefilled);
    setReconfQIndex(0);
    setReconfMessages([{ role: "assistant", content: INTAKE_QUESTIONS[0] }]);
    setReconfInput(prefilled[INTAKE_KEYS[0]] ?? "");
    setReconfigStep("intake");
  }

  function sendReconfAnswer() {
    const trimmed = reconfInput.trim();
    if (!trimmed) return;
    const key = INTAKE_KEYS[reconfQIndex];
    const updated = { ...reconfAnswers, [key]: trimmed };
    setReconfAnswers(updated);
    const next = reconfQIndex + 1;
    if (next < INTAKE_QUESTIONS.length) {
      setReconfMessages(prev => [...prev, { role: "user", content: trimmed }, { role: "assistant", content: INTAKE_QUESTIONS[next] }]);
      setReconfQIndex(next);
      setReconfInput(updated[INTAKE_KEYS[next]] ?? "");
      return;
    }
    setReconfMessages(prev => [...prev, { role: "user", content: trimmed }, { role: "assistant", content: "Regenerating your project structure…" }]);
    setReconfInput("");
    startReconfTransition(async () => {
      const res = await fetch("/api/projects/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
      if (!res.ok) { setError("Regeneration failed."); return; }
      const { project } = (await res.json()) as { project: { sections: ProjectSectionRecord[]; activityLabel?: string } };
      setNewSections(project.sections);
      setNewActivityLabel(project.activityLabel ?? activityLabel);
      setReconfigStep("preview");
    });
  }

  async function acceptReconfigure() {
    const res = await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sections: newSections, activityLabel: newActivityLabel, intake: reconfAnswers }),
    });
    if (res.ok) {
      setSections(newSections);
      setReconfigStep("closed");
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  // Section type rendering
  // ────────────────────────────────────────────────────────────────────────────

  function renderSectionBody(section: ProjectSectionRecord) {
    const type = section.sectionType as SectionType | undefined;

    if (type === "data-log") {
      return (
        <ExperimentLogSection
          projectId={projectId}
          workspaceId={workspaceId}
          activityLabel={activityLabel}
          workspaceContext={workspaceContext}
        />
      );
    }

    if (type === "corpus") {
      return (
        <DataConnectorsSection
          projectId={projectId}
          workspaceId={workspaceId}
          sectionId={section.id}
        />
      );
    }

    if (type === "analysis") {
      return (
        <div className="pw-section-analysis">
          {section.summary && <p className="pw-section-summary">{section.summary}</p>}
          {section.items?.length > 0 && (
            <ul className="pw-section-items">{section.items.map((it, i) => <li key={i}>{it}</li>)}</ul>
          )}
          <button className="pw-analysis-cta" onClick={() => { setNewSessionTitle(`Analysis — ${new Date().toLocaleDateString()}`); openNewSession(); }}>
            Analyze with AI →
          </button>
        </div>
      );
    }

    // "summary" type — AI project summary
    if (type === ("summary" as SectionType)) {
      return (
        <SummarySection
          projectId={projectId}
          activityLabel={activityLabel}
          workspaceContext={workspaceContext}
          initialSummary={section.summary}
        />
      );
    }

    if (type === "protocol") {
      return (
        <div className="pw-section-protocol">
          {section.summary && <p className="pw-section-summary">{section.summary}</p>}
          {section.items?.length > 0 && (
            <ol className="pw-protocol-steps">
              {section.items.map((step, i) => <li key={i}>{step}</li>)}
            </ol>
          )}
          {!section.summary && !section.items?.length && (
            <p className="pw-section-empty" onClick={() => startEditSection(section)}>Click Edit to add protocol steps.</p>
          )}
        </div>
      );
    }

    if (type === "timeline") {
      return (
        <div className="pw-section-timeline">
          {section.summary && <p className="pw-section-summary">{section.summary}</p>}
          {section.items?.length > 0 && (
            <ul className="pw-timeline-list">
              {section.items.map((milestone, i) => <li key={i} className="pw-timeline-item">{milestone}</li>)}
            </ul>
          )}
          {!section.summary && !section.items?.length && (
            <p className="pw-section-empty" onClick={() => startEditSection(section)}>Add milestones and checkpoints.</p>
          )}
        </div>
      );
    }

    // Default (objective, results, notes, literature, or untyped)
    return (
      <>
        {section.summary && <p className="pw-section-summary">{section.summary}</p>}
        {section.items?.length > 0 && (
          <ul className="pw-section-items">
            {section.items.map((item, i) => <li key={i}>{item}</li>)}
          </ul>
        )}
        {!section.summary && !section.items?.length && (
          <p className="pw-section-empty" onClick={() => startEditSection(section)}>
            Empty — click Edit to add content
          </p>
        )}
      </>
    );
  }

  // ── Reconfigure overlay ──────────────────────────────────────────────────────

  if (reconfigStep !== "closed") {
    return (
      <div className="pw-reconfig-overlay">
        <div className="pw-reconfig-header">
          <strong>Reconfigure: {name}</strong>
          <button className="ghost-link" onClick={() => setReconfigStep("closed")}>✕ Cancel</button>
        </div>

        {reconfigStep === "intake" && (
          <>
            <div className="configure-messages" style={{ flex: 1 }}>
              {reconfMessages.map((msg, i) => (
                <div key={i} className={`configure-bubble configure-bubble-${msg.role}`}>
                  {msg.role === "assistant" && <span className="configure-sender">Labframe</span>}
                  <p>{msg.content}</p>
                </div>
              ))}
              {reconfPending && (
                <div className="configure-bubble configure-bubble-assistant">
                  <span className="configure-sender">Labframe</span>
                  <p className="configure-typing">Regenerating structure…</p>
                </div>
              )}
              <div ref={reconfBottomRef} />
            </div>
            <form className="configure-input-row" onSubmit={e => { e.preventDefault(); sendReconfAnswer(); }}>
              <input
                className="configure-input"
                value={reconfInput}
                onChange={e => setReconfInput(e.target.value)}
                placeholder="Your answer…"
                autoFocus
                disabled={reconfPending}
              />
              <button className="configure-send" type="submit" disabled={!reconfInput.trim() || reconfPending}>Send</button>
            </form>
          </>
        )}

        {reconfigStep === "preview" && (
          <div className="pw-reconfig-preview">
            <p className="pw-reconfig-hint">Review the regenerated structure. Accept to replace all sections.</p>
            <div className="cp-sections">
              {newSections.map(s => (
                <div key={s.id} className="cp-section-card">
                  <div className="cp-section-card-header">
                    <strong>{s.title}</strong>
                    {s.sectionType && <span className="pw-section-type-badge" style={{ color: SECTION_TYPE_COLORS[s.sectionType as SectionType] ?? "var(--muted)" }}>{SECTION_TYPE_LABELS[s.sectionType as SectionType] ?? s.sectionType}</span>}
                  </div>
                  {s.summary && <p className="cp-section-summary">{s.summary}</p>}
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: "10px", padding: "20px 0" }}>
              <button className="primary-button" onClick={acceptReconfigure}>Accept and replace sections</button>
              <button className="secondary-button" onClick={() => setReconfigStep("intake")}>← Back to questions</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Main project workspace ───────────────────────────────────────────────────

  const existingTypes = sections.map(s => s.sectionType).filter(Boolean) as SectionType[];

  return (
    <>
    {showLibrary && (
      <SectionLibrary
        onAdd={addSection}
        onClose={() => setShowLibrary(false)}
        existingTypes={existingTypes}
      />
    )}
    <div className="pw-shell">
      {/* Header */}
      <div className="pw-header">
        <div>
          <Link href="/app" className="pw-back">← Projects</Link>
          <h1 className="pw-title">{name}</h1>
          {experimentType && experimentType !== "general" && <span className="pw-type-badge">{experimentType}</span>}
        </div>
        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <ThemeToggle />
          <button className="ghost-link" style={{ fontSize: "0.82rem" }} onClick={startReconfigure}>Reconfigure</button>
          <button className="secondary-button pw-action" onClick={() => setShowLibrary(true)}>+ Section</button>
          <button className="primary-button pw-action" onClick={openNewSession}>{aiCtaLabel}</button>
        </div>
      </div>

      <div className="pw-body">
        {/* Sections */}
        <div className="pw-sections">
          {sections.length === 0 && (
            <div className="pw-empty">
              <p>No sections yet.</p>
              <button className="secondary-button" onClick={() => setShowLibrary(true)}>Add first section</button>
            </div>
          )}

          {sections.map((section) => {
            const sType = section.sectionType as SectionType | undefined;
            const typeColor = sType ? (SECTION_TYPE_COLORS[sType] ?? "var(--muted)") : "var(--muted)";
            const typeLabel = sType ? (SECTION_TYPE_LABELS[sType] ?? sType) : null;

            return (
              <div key={section.id} className={`pw-section-card pw-section-type-${sType ?? "default"}`}>
                {editingId === section.id ? (
                  <div className="pw-section-edit">
                    <input
                      className="pw-section-title-input"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Section title"
                    />
                    <textarea
                      className="pw-section-content-input"
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      placeholder="Summary on the first line. Add one item per line below."
                      rows={6}
                    />
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        className="primary-button"
                        style={{ fontSize: "0.82rem", padding: "8px 14px" }}
                        onClick={() => saveSection(section.id)}
                        disabled={savingSection}
                      >
                        {savingSection ? "Saving…" : "Save"}
                      </button>
                      <button
                        className="secondary-button"
                        style={{ fontSize: "0.82rem", padding: "8px 14px" }}
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="pw-section-card-header">
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <strong>{section.title}</strong>
                        {typeLabel && (
                          <span className="pw-section-type-badge" style={{ color: typeColor }}>{typeLabel}</span>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: "10px" }}>
                        <button className="ghost-link" onClick={() => startEditSection(section)}>Edit</button>
                        <button
                          className="ghost-link"
                          style={{ color: "rgba(200,60,60,0.6)" }}
                          onClick={() => deleteSection(section.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    {renderSectionBody(section)}
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Sessions sidebar */}
        <div className="pw-sessions-sidebar">
          <div className="pw-sidebar-header">
            <strong>History</strong>
            <button className="ghost-link" onClick={openNewSession}>+ New</button>
          </div>

          {sessions.length === 0 && (
            <p className="pw-sidebar-empty">
              No {activityLabel} history yet. Use "{aiCtaLabel}" to start.
            </p>
          )}

          {sessions.map((session) => (
            <button
              key={session.id}
              className={`pw-session-item ${activeSessionId === session.id ? "pw-session-item-active" : ""}`}
              onClick={() => openSession(session)}
            >
              <span className="pw-session-type">{session.session_type}</span>
              <span className="pw-session-title">{session.title}</span>
              {session.summary && <span className="pw-session-summary">{session.summary.slice(0, 80)}…</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Chat drawer */}
      {chatOpen && (
        <div className="pw-chat-drawer">
          <div className="pw-chat-header">
            <div>
              <strong>{activeSessionId ? (sessions.find(s => s.id === activeSessionId)?.title ?? "Session") : aiCtaLabel}</strong>
              {creatingSession && (
                <div style={{ marginTop: "6px" }}>
                  <input
                    className="pw-session-name-input"
                    placeholder={`${aiCtaLabel} title…`}
                    value={newSessionTitle}
                    onChange={(e) => setNewSessionTitle(e.target.value)}
                    style={{ width: "100%" }}
                  />
                </div>
              )}
            </div>
            <button className="ghost-link" onClick={() => setChatOpen(false)}>✕</button>
          </div>

          <div className="pw-chat-messages">
            {chatMessages.map((msg, i) => (
              <div key={i} className={`pw-chat-bubble pw-chat-bubble-${msg.role}`}>
                {msg.role === "assistant" && <span className="configure-sender">Labframe</span>}
                <p style={{ whiteSpace: "pre-wrap" }}>{msg.content}</p>
              </div>
            ))}
            {sendingMsg && (
              <div className="pw-chat-bubble pw-chat-bubble-assistant">
                <span className="configure-sender">Labframe</span>
                <p className="configure-typing">Thinking…</p>
              </div>
            )}
            {error && <div className="notice notice-danger">{error}</div>}
            <div ref={chatBottomRef} />
          </div>

          <form
            className="configure-input-row"
            onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
          >
            <input
              className="configure-input"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={hasDataSections ? `Describe your ${activityLabel} or paste data…` : "Ask a question…"}
              disabled={sendingMsg}
            />
            <button
              className="configure-send"
              type="submit"
              disabled={!chatInput.trim() || sendingMsg}
            >
              Send
            </button>
          </form>
        </div>
      )}
    </div>
    </>
  );
}
