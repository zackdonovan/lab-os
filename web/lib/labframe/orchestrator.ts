import OpenAI from "openai";
import { after } from "next/server";

import { env, hasOpenAiConfig } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getMemoryContext } from "@/lib/labframe/memory";
import { runAgentTick } from "@/lib/labframe/agent";
import type { ResearchQuestion } from "@/lib/labframe/types";

function createOpenAIClient() {
  if (!hasOpenAiConfig()) return null;
  return new OpenAI({ apiKey: env.openAiKey });
}

// ── Orchestrator tools ────────────────────────────────────────────────────────

const ORCHESTRATOR_TOOLS: OpenAI.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "plan_research",
      description:
        "Create a parallel execution plan: a set of research questions with dependencies. Independent questions will run concurrently as sub-agents, dependent questions run after their prerequisites complete. Each question becomes a sub-agent session with a narrow goal.",
      parameters: {
        type: "object",
        properties: {
          rationale: {
            type: "string",
            description: "Brief reasoning for this decomposition strategy.",
          },
          tasks: {
            type: "array",
            description:
              "Research tasks. Mark depends_on=[] for parallel tasks that can start immediately. Tasks with the same depends_on set will run in parallel.",
            items: {
              type: "object",
              properties: {
                id: {
                  type: "string",
                  description: "Short ID like 'q1', 'q2' that depends_on lists reference.",
                },
                question: {
                  type: "string",
                  description: "Specific research question / task. Concrete enough that a sub-agent can answer it in one session.",
                },
                role: {
                  type: "string",
                  enum: ["data_prep", "training", "eval", "analysis"],
                  description: "Sub-agent specialization.",
                },
                integration: {
                  type: "string",
                  enum: ["vercel-sandbox", "modal"],
                  description: "'modal' for GPU training, 'vercel-sandbox' for CPU tasks like data prep and analysis.",
                },
                depends_on: {
                  type: "array",
                  items: { type: "string" },
                  description: "IDs of tasks whose outputs this one needs. Empty array = independent (runs in wave 1).",
                },
                expected_outputs: {
                  type: "string",
                  description: "What this task produces for downstream tasks (e.g. 'dataset name + split statistics', 'checkpoint path').",
                },
              },
              required: ["id", "question", "role", "integration", "depends_on"],
            },
          },
        },
        required: ["rationale", "tasks"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_next_wave",
      description:
        "Propose detailed sub-agent specs for all tasks whose dependencies are now satisfied. These will be spawned in parallel on user approval.",
      parameters: {
        type: "object",
        properties: {
          proposals: {
            type: "array",
            items: {
              type: "object",
              properties: {
                question_id: { type: "string" },
                goal: {
                  type: "string",
                  description: "Detailed, concrete goal for this sub-agent — what to investigate and what to output.",
                },
                inputs: {
                  type: "object",
                  description: "Concrete inputs from completed upstream tasks (dataset names, checkpoint paths, metrics, etc.). Pass actual values, not placeholders.",
                  additionalProperties: true,
                },
                max_iterations: {
                  type: "number",
                  description: "1-10. Most sub-agents need 3-5.",
                },
              },
              required: ["question_id", "goal", "max_iterations"],
            },
          },
        },
        required: ["proposals"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "synthesize_findings",
      description:
        "Update the running synthesis and plan markdown after sub-agents have completed.",
      parameters: {
        type: "object",
        properties: {
          synthesis: {
            type: "string",
            description: "Updated running synthesis across all completed tasks.",
          },
          outputs_by_question: {
            type: "object",
            description: "For each just-completed question_id, the concrete outputs (e.g. {q1: {dataset: 'PubMedQA', size: 212000}}). Downstream tasks will use these.",
            additionalProperties: true,
          },
          plan_update: {
            type: "string",
            description: "Optional updated markdown plan. Preserve sections; update Key Findings, Current Focus, Things to Try.",
          },
        },
        required: ["synthesis"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "conclude_agenda",
      description: "Conclude the research agenda with a final report.",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string" },
          key_findings: { type: "array", items: { type: "string" } },
          next_steps: { type: "array", items: { type: "string" } },
          open_questions: { type: "array", items: { type: "string" } },
        },
        required: ["summary", "key_findings", "next_steps"],
      },
    },
  },
];

type DbOrch = {
  id: string;
  project_id: string;
  research_agenda: string;
  status: string;
  research_questions: ResearchQuestion[];
  synthesis: string;
  plan_md: string | null;
  config: Record<string, unknown>;
};

type PendingProposal = {
  question_id: string;
  goal: string;
  inputs?: Record<string, unknown>;
  max_iterations: number;
};

// ── Context builder ──────────────────────────────────────────────────────────

function buildOrchestratorMessages(
  orch: DbOrch,
  memoryContext: string
): OpenAI.ChatCompletionMessageParam[] {
  const qs = orch.research_questions ?? [];
  const completed = qs.filter(q => q.status === "complete");
  const running = qs.filter(q => q.status === "running");
  const pending = qs.filter(q => q.status === "pending");

  const taskLines = (q: ResearchQuestion) => {
    const deps = q.dependsOn && q.dependsOn.length > 0 ? ` [depends on: ${q.dependsOn.join(", ")}]` : "";
    const outs = q.outputs ? `\n    outputs: ${JSON.stringify(q.outputs)}` : "";
    const summ = q.summary ? `\n    summary: ${q.summary}` : "";
    return `  [${q.id}] ${q.role ? `(${q.role}) ` : ""}${q.question}${deps}${summ}${outs}`;
  };

  return [
    {
      role: "system",
      content: `You are a long-horizon ML research orchestrator. You do NOT execute tasks yourself — you PLAN and DELEGATE. Your job is to:
1. Decompose the research agenda into a DAG of small, concrete research questions.
2. Maximize parallelism: tasks with no shared dependencies should run in parallel.
3. Thread outputs from completed tasks into the inputs of dependent tasks.
4. Track only high-level inputs/outputs — sub-agents handle execution.

Research Agenda: ${orch.research_agenda}

Plan state:
- completed: ${completed.length}
- running:   ${running.length}
- pending:   ${pending.length}
${completed.map(taskLines).join("\n")}
${running.map(taskLines).join("\n")}
${pending.map(taskLines).join("\n")}

Running synthesis:
${orch.synthesis || "(none yet)"}

Experiment Plan:
${orch.plan_md || "(no plan document yet)"}
${memoryContext ? `\n${memoryContext}` : ""}`,
    },
    {
      role: "user",
      content: "Plan or advance the research agenda.",
    },
  ];
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function readyTasks(questions: ResearchQuestion[]): ResearchQuestion[] {
  const completedIds = new Set(questions.filter(q => q.status === "complete" || q.status === "skipped").map(q => q.id));
  return questions.filter(q =>
    q.status === "pending" &&
    (q.dependsOn ?? []).every(dep => completedIds.has(dep))
  );
}

async function callTool(
  openai: OpenAI,
  messages: OpenAI.ChatCompletionMessageParam[],
  tool: OpenAI.ChatCompletionTool
): Promise<Record<string, unknown> | null> {
  const response = await openai.chat.completions.create({
    model: env.openAiModel,
    messages,
    tools: [tool],
    tool_choice: "required",
  });
  const toolCall = response.choices[0]?.message?.tool_calls?.[0];
  if (!toolCall || toolCall.type !== "function") return null;
  try { return JSON.parse(toolCall.function.arguments) as Record<string, unknown>; }
  catch { return null; }
}

// ── Main tick ────────────────────────────────────────────────────────────────

export async function runOrchestratorTick(orchId: string): Promise<void> {
  const db = createSupabaseAdminClient();
  if (!db) throw new Error("No Supabase admin config");

  const openai = createOpenAIClient();
  if (!openai) throw new Error("No OpenAI config");

  const { data: orch, error } = await db
    .from("orchestrator_sessions")
    .select("*")
    .eq("id", orchId)
    .single<DbOrch>();

  if (error || !orch) throw new Error(`Orchestrator session not found: ${orchId}`);
  if (["complete", "error"].includes(orch.status)) return;

  const memoryContext = await getMemoryContext(orch.project_id);

  // ── State: planning → generate task DAG ──────────────────────────────────
  if (orch.status === "planning") {
    const args = await callTool(
      openai,
      buildOrchestratorMessages(orch, memoryContext),
      ORCHESTRATOR_TOOLS[0] // plan_research
    );
    if (!args) return;

    const tasks = (args.tasks as Array<{
      id: string; question: string; role?: ResearchQuestion["role"];
      integration?: ResearchQuestion["integration"]; depends_on?: string[];
      expected_outputs?: string;
    }>) ?? [];

    const questions: ResearchQuestion[] = tasks.map(t => ({
      id: t.id,
      question: t.question,
      status: "pending",
      dependsOn: t.depends_on ?? [],
      role: t.role,
      integration: t.integration ?? "vercel-sandbox",
    }));

    await db.from("orchestrator_sessions").update({
      research_questions: questions,
      status: "awaiting_decomposition_approval",
      config: { ...orch.config, plan_rationale: args.rationale ?? null },
      updated_at: new Date().toISOString(),
    }).eq("id", orchId);
    return;
  }

  // ── State: running / awaiting_spawn_approval ─────────────────────────────
  if (orch.status === "running" || orch.status === "awaiting_spawn_approval") {
    // If there are running sub-agents, we wait (cron/hook will wake us on completion)
    const stillRunning = orch.research_questions.filter(q => q.status === "running");
    const ready = readyTasks(orch.research_questions);

    // All done — conclude
    if (ready.length === 0 && stillRunning.length === 0) {
      const args = await callTool(
        openai,
        buildOrchestratorMessages(orch, memoryContext),
        ORCHESTRATOR_TOOLS[3] // conclude_agenda
      );
      await db.from("orchestrator_sessions").update({
        status: "complete",
        config: { ...orch.config, final_report: args },
        updated_at: new Date().toISOString(),
      }).eq("id", orchId);
      return;
    }

    // Wait for running tasks; don't propose new ones on top
    if (stillRunning.length > 0 && ready.length === 0) return;

    // Propose a wave of parallel sub-agents for ALL ready tasks
    const args = await callTool(
      openai,
      buildOrchestratorMessages(orch, memoryContext),
      ORCHESTRATOR_TOOLS[1] // propose_next_wave
    );
    if (!args) return;

    const proposals = ((args.proposals as PendingProposal[]) ?? [])
      .filter(p => ready.some(r => r.id === p.question_id));

    if (proposals.length === 0) return;

    await db.from("orchestrator_sessions").update({
      status: "awaiting_spawn_approval",
      config: { ...orch.config, pending_wave: proposals },
      updated_at: new Date().toISOString(),
    }).eq("id", orchId);
  }
}

// ── Approve plan (decomposition) ─────────────────────────────────────────────

export async function approveDecomposition(orchId: string): Promise<void> {
  const db = createSupabaseAdminClient();
  if (!db) return;
  await db.from("orchestrator_sessions").update({
    status: "running",
    updated_at: new Date().toISOString(),
  }).eq("id", orchId);
  // Immediately propose the first wave
  await runOrchestratorTick(orchId);
}

// ── Approve wave (spawn all ready sub-agents in parallel) ────────────────────

export async function approveWaveSpawn(
  orchId: string,
  selectedQuestionIds?: string[]
): Promise<{ spawned: string[] }> {
  const db = createSupabaseAdminClient();
  if (!db) return { spawned: [] };

  const { data: orch } = await db
    .from("orchestrator_sessions")
    .select("*")
    .eq("id", orchId)
    .single<DbOrch>();
  if (!orch) return { spawned: [] };

  const wave = ((orch.config.pending_wave as PendingProposal[] | undefined) ?? []).filter(p =>
    !selectedQuestionIds || selectedQuestionIds.includes(p.question_id)
  );
  if (wave.length === 0) return { spawned: [] };

  const spawned: string[] = [];
  const updatedQuestions = [...orch.research_questions];

  // Create all sub-agent sessions in a single batch
  for (const proposal of wave) {
    const question = updatedQuestions.find(q => q.id === proposal.question_id);
    if (!question) continue;

    const { data: session } = await db
      .from("agent_sessions")
      .insert({
        project_id: orch.project_id,
        title: proposal.goal.slice(0, 80),
        goal: proposal.goal,
        integration: question.integration ?? "vercel-sandbox",
        context_run_ids: [],
        max_iterations: Number(proposal.max_iterations ?? 5),
        status: "idle",
        config: {
          role: question.role,
          orchestrator_id: orchId,
          question_id: proposal.question_id,
          inputs: proposal.inputs ?? {},
        },
      })
      .select("id")
      .single<{ id: string }>();

    if (!session) continue;

    const idx = updatedQuestions.findIndex(q => q.id === proposal.question_id);
    if (idx >= 0) {
      updatedQuestions[idx] = {
        ...updatedQuestions[idx],
        status: "running",
        sessionId: session.id,
        inputs: proposal.inputs ?? updatedQuestions[idx].inputs,
      };
    }
    spawned.push(session.id);
  }

  // Update orchestrator state
  await db.from("orchestrator_sessions").update({
    research_questions: updatedQuestions,
    status: "running",
    config: { ...orch.config, pending_wave: null },
    updated_at: new Date().toISOString(),
  }).eq("id", orchId);

  // Kick off all sub-agent sessions in parallel (fire-and-forget via after)
  for (const sessionId of spawned) {
    await db.from("agent_sessions").update({ status: "running" }).eq("id", sessionId);
    after(async () => {
      try {
        await runAgentTick(sessionId);
      } catch (err) {
        const adminBg = createSupabaseAdminClient();
        if (adminBg) {
          await adminBg.from("agent_sessions").update({ status: "error" }).eq("id", sessionId);
        }
        console.error("[orchestrator] sub-agent tick failed:", err);
      }
    });
  }

  return { spawned };
}

// ── On sub-agent complete: synthesize, then try to spawn next wave ───────────

export async function onSubAgentComplete(orchId: string, completedSessionId: string): Promise<void> {
  const db = createSupabaseAdminClient();
  if (!db) return;
  const openai = createOpenAIClient();
  if (!openai) return;

  const { data: orch } = await db
    .from("orchestrator_sessions")
    .select("*")
    .eq("id", orchId)
    .single<DbOrch>();
  if (!orch) return;

  const completedQ = orch.research_questions.find(q => q.sessionId === completedSessionId);
  if (!completedQ) return;

  // If there are other still-running questions, we could either wait OR synthesize per-completion.
  // We synthesize per-completion so findings are always current.

  // Get the sub-agent's conclusion
  const { data: steps } = await db
    .from("agent_steps")
    .select("type, tool_input")
    .eq("session_id", completedSessionId)
    .eq("type", "conclude")
    .limit(1);

  const conclusionStep = steps?.[0];
  const concludeInput = (conclusionStep?.tool_input ?? {}) as Record<string, unknown>;
  const summary = String(concludeInput.summary ?? "No conclusion recorded.");

  const memoryContext = await getMemoryContext(orch.project_id);
  const questionsWithMark = orch.research_questions.map(q =>
    q.id === completedQ.id ? { ...q, status: "complete" as const, summary } : q
  );

  const synthArgs = await callTool(
    openai,
    buildOrchestratorMessages({ ...orch, research_questions: questionsWithMark }, memoryContext),
    ORCHESTRATOR_TOOLS[2] // synthesize_findings
  );

  const outputsByQ = (synthArgs?.outputs_by_question as Record<string, Record<string, unknown>> | undefined) ?? {};
  const newOutputs = outputsByQ[completedQ.id];

  const updatedQuestions = orch.research_questions.map(q =>
    q.id === completedQ.id
      ? {
          ...q,
          status: "complete" as const,
          summary: String(synthArgs?.question_summary ?? summary),
          outputs: newOutputs ?? q.outputs,
        }
      : q
  );

  await db.from("orchestrator_sessions").update({
    research_questions: updatedQuestions,
    synthesis: String(synthArgs?.synthesis ?? orch.synthesis),
    status: "running",
    config: {
      ...orch.config,
      proposed_plan_update: synthArgs?.plan_update
        ? String(synthArgs.plan_update)
        : (orch.config.proposed_plan_update ?? null),
    },
    updated_at: new Date().toISOString(),
  }).eq("id", orchId);

  // Try to propose the next wave (only propose if no other sub-agents are still running
  // and there are ready tasks; otherwise just mark completion and let the next completion trigger it)
  const stillRunning = updatedQuestions.filter(q => q.status === "running");
  if (stillRunning.length === 0) {
    await runOrchestratorTick(orchId);
  }
}

// ── Plan markdown update ─────────────────────────────────────────────────────

export async function approveAndApplyPlanUpdate(orchId: string, planMd: string): Promise<void> {
  const db = createSupabaseAdminClient();
  if (!db) return;

  const { data: orch } = await db
    .from("orchestrator_sessions")
    .select("config")
    .eq("id", orchId)
    .single<{ config: Record<string, unknown> }>();
  if (!orch) return;

  await db.from("orchestrator_sessions").update({
    plan_md: planMd,
    config: { ...orch.config, proposed_plan_update: null },
    updated_at: new Date().toISOString(),
  }).eq("id", orchId);
}
