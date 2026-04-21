"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

type OnboardingConciergeProps = {
  workspaceId: string;
};

type Message = { role: "assistant" | "user"; content: string };

const QUESTIONS = [
  "What's your main research area? (e.g. immune cell activation, CRISPR screening, stem cell differentiation)",
  "What types of experiments does your team run most often? (e.g. qPCR, flow cytometry, cell culture)",
  "Who's on the team? (e.g. PI, postdoc, grad students, technician)",
  "What institution or lab are you at?",
  "How do you prefer AI to format its outputs? (e.g. concise checklists, detailed summaries, bullet points)",
  "Any safety or compliance requirements to keep in mind? (e.g. BSL-2, IRB constraints, donor traceability — or skip)",
  "What instruments or platforms do you commonly use? (e.g. CytoFLEX, qPCR thermocycler, confocal)",
];

const ANSWER_KEYS = [
  "researchArea",
  "experimentTypes",
  "teamRoles",
  "institutionName",
  "preferredOutputStyle",
  "safetyNotes",
  "instruments",
];

export function OnboardingConcierge({ workspaceId }: OnboardingConciergeProps) {
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement>(null);

  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "Let's orient your workspace. I'll ask a few quick questions so the AI knows your research context before you start.\n\n" + QUESTIONS[0] },
  ]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [input, setInput] = useState("");
  const [stage, setStage] = useState<"asking" | "generating" | "done">("asking");
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function handleSend() {
    const trimmed = input.trim();
    if (!trimmed || stage !== "asking") return;

    const key = ANSWER_KEYS[questionIndex];
    const updatedAnswers = { ...answers, [key]: trimmed };
    setAnswers(updatedAnswers);

    const userMsg: Message = { role: "user", content: trimmed };
    const nextIndex = questionIndex + 1;

    if (nextIndex < QUESTIONS.length) {
      setMessages((prev) => [
        ...prev,
        userMsg,
        { role: "assistant", content: QUESTIONS[nextIndex] },
      ]);
      setQuestionIndex(nextIndex);
      setInput("");
      return;
    }

    // All questions answered — generate
    const finalMessages: Message[] = [...messages, userMsg];
    setMessages(finalMessages);
    setInput("");
    setStage("generating");

    const transcript: Message[] = [
      {
        role: "assistant",
        content: "I'll set up your workspace based on these answers.",
      },
      {
        role: "user",
        content: Object.entries(updatedAnswers)
          .map(([k, v]) => `${k}: ${v}`)
          .join("\n"),
      },
    ];

    startTransition(async () => {
      const res = await fetch("/api/onboarding/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, transcript }),
      });

      if (!res.ok) {
        setError("Something went wrong. Your answers are saved — try refreshing.");
        setStage("asking");
        return;
      }

      const payload = (await res.json()) as { assistantMessage: string };
      setSummary(payload.assistantMessage);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: payload.assistantMessage },
      ]);
      setStage("done");
    });
  }

  return (
    <div className="configure-shell">
      <div className="configure-messages">
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`configure-bubble configure-bubble-${msg.role}`}
          >
            {msg.role === "assistant" && (
              <span className="configure-sender">Labframe</span>
            )}
            <p>{msg.content}</p>
          </div>
        ))}

        {stage === "generating" && (
          <div className="configure-bubble configure-bubble-assistant">
            <span className="configure-sender">Labframe</span>
            <p className="configure-typing">Setting up your workspace…</p>
          </div>
        )}

        {stage === "done" && (
          <div className="configure-done">
            <button
              className="primary-button"
              onClick={() => router.push("/app")}
            >
              Enter workspace →
            </button>
          </div>
        )}

        {error && <div className="notice notice-danger">{error}</div>}
        <div ref={bottomRef} />
      </div>

      {stage === "asking" && (
        <form
          className="configure-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          <input
            className="configure-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Your answer…"
            autoFocus
            disabled={isPending}
          />
          <button
            className="configure-send"
            type="submit"
            disabled={!input.trim() || isPending}
          >
            Send
          </button>
        </form>
      )}
    </div>
  );
}
