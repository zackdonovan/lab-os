import OpenAI from "openai";

import { env, hasOpenAiConfig } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ensureIntegrationsRegistered } from "@/lib/labframe/integrations/register";
import { getIntegration, isAsyncIntegration } from "@/lib/labframe/integrations/index";
import { storeMemory } from "@/lib/labframe/memory";
import { buildSubagentSystemPrompt } from "@/lib/labframe/context";
import type { AgentStepType } from "@/lib/labframe/types";

async function isSessionStopped(
  db: NonNullable<ReturnType<typeof createSupabaseAdminClient>>,
  sessionId: string
): Promise<boolean> {
  const { data } = await db
    .from("agent_sessions")
    .select("status")
    .eq("id", sessionId)
    .single<{ status: string }>();
  return data?.status === "stopped" || data?.status === "error";
}

async function notifyOrchestratorIfSubAgent(sessionId: string, config: Record<string, unknown>): Promise<void> {
  const orchId = config?.orchestrator_id as string | undefined;
  if (!orchId) return;
  // Lazy import to avoid circular dependency
  const { onSubAgentComplete } = await import("@/lib/labframe/orchestrator");
  try {
    await onSubAgentComplete(orchId, sessionId);
  } catch (err) {
    console.error("[agent] onSubAgentComplete failed:", err);
  }
}

ensureIntegrationsRegistered();

function createOpenAIClient() {
  if (!hasOpenAiConfig()) return null;
  return new OpenAI({ apiKey: env.openAiKey });
}

type Autonomy = "advise" | "suggest" | "do";

// Approval policy is set per-project by the autonomy dial. The agent sees the
// same tool surface regardless; what differs is what requires explicit approval
// and whether write_code is permitted at all.
function approvalSetFor(autonomy: Autonomy): Set<string> {
  if (autonomy === "suggest") {
    return new Set(["propose_experiment", "propose_iteration", "write_code", "propose_section"]);
  }
  // "do" (default) — only high-level design gates require a human
  return new Set(["propose_experiment", "propose_iteration", "propose_section"]);
}

function autonomyFromMetadata(meta: Record<string, unknown> | null | undefined): Autonomy {
  const raw = (meta as { autonomy?: string } | null)?.autonomy;
  if (raw === "advise" || raw === "suggest" || raw === "do") return raw;
  return "do";
}

const ROLE_PROMPTS: Record<string, string> = {
  data_prep: "Your role is Data Preparation Agent. Your primary goal is to find, load, and describe a suitable dataset for the research question. Output dataset details (name, source, size, splits) as structured JSON. Do NOT run training.",
  training: "Your role is Training Agent. Your primary goal is to write and execute fine-tuning code using the dataset identified by the Data Preparation Agent. Save checkpoints to /checkpoints/. Print final eval metrics as JSON.",
  eval: "Your role is Evaluation Agent. Your primary goal is to load a checkpoint and evaluate it thoroughly — accuracy, perplexity, and task-specific metrics. Print all results as JSON.",
  analysis: "Your role is Analysis Agent. Your primary goal is to synthesize results from completed experiments, identify patterns, and produce actionable recommendations. Do NOT write training code.",
};

const AGENT_TOOLS: OpenAI.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "propose_experiment",
      description:
        "Propose a new experiment to run. Specify hypothesis, parameters, and expected outcomes. Will be shown to the researcher for approval before proceeding.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Short title for this experiment" },
          hypothesis: { type: "string", description: "What you are testing and why" },
          parameters: {
            type: "object",
            description: "Key parameters to vary (e.g. { learning_rate: 0.001, epochs: 20 })",
          },
          expected_outcome: { type: "string", description: "What result you expect and why" },
        },
        required: ["title", "hypothesis", "parameters", "expected_outcome"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_code",
      description:
        "Write Python code to execute the proposed experiment. Include metric printing so results can be parsed. Will be shown to the researcher for approval before running.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          code: {
            type: "string",
            description:
              "Complete Python code. Must print final metrics as JSON: print(json.dumps({'metric': value, ...}))",
          },
          packages: {
            type: "array",
            items: { type: "string" },
            description: "pip packages to install (e.g. ['scikit-learn', 'numpy'])",
          },
        },
        required: ["title", "code"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "analyze",
      description: "Analyze the results from a completed experiment and extract insights.",
      parameters: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Short HIGH-LEVEL directional title, 3-8 words. Describe the DIRECTION or THEME, not the specific numeric result. Bad: 'LLaMA accuracy 0.72 vs GPT-4 0.85'. Good: 'Baseline gap vs frontier models'.",
          },
          findings: { type: "string", description: "Summary of what the results show (1-3 sentences)." },
          insights: {
            type: "array",
            items: { type: "string" },
            description: "Key insights derived from the results",
          },
          next_questions: {
            type: "array",
            items: { type: "string" },
            description: "Open questions raised by these results",
          },
        },
        required: ["title", "findings", "insights", "next_questions"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_iteration",
      description:
        "Based on results so far, propose what experiment to run next. Will be shown to the researcher for approval.",
      parameters: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Short directional title, 3-8 words. The THEME of the next step, not a specific number.",
          },
          rationale: { type: "string", description: "Why this next experiment follows from the results" },
          next_hypothesis: { type: "string" },
          changes_from_last: {
            type: "array",
            items: { type: "string" },
            description: "What you are changing relative to the previous experiment",
          },
        },
        required: ["title", "rationale", "next_hypothesis", "changes_from_last"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "conclude",
      description:
        "Conclude the research session with final findings. Call when you have enough data to answer the original goal.",
      parameters: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Short HIGH-LEVEL directional title for the session outcome, 3-8 words. Describe the DIRECTION, not a specific metric. Bad: 'LLaMA scored 0.72 on PubMedQA'. Good: 'Fine-tune trails GPT-4 on medical QA'.",
          },
          summary: { type: "string" },
          key_findings: { type: "array", items: { type: "string" } },
          recommendations: { type: "array", items: { type: "string" } },
          future_work: { type: "array", items: { type: "string" } },
        },
        required: ["title", "summary", "key_findings", "recommendations"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_section",
      description:
        "Propose a new section to add to the project workspace. Sections organise the project — protocols, datasets, findings, literature, etc. The researcher approves with one click before the section appears.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Short human-readable title for the section." },
          summary: { type: "string", description: "One-sentence description of what this section holds." },
          section_type: {
            type: "string",
            enum: ["objective", "data-log", "analysis", "protocol", "corpus", "results", "notes", "timeline", "literature", "integration"],
            description: "Canonical section type. Pick the closest match; default to 'notes'.",
          },
          items: {
            type: "array",
            items: { type: "string" },
            description: "Optional bullet-point items to seed the section with (2-6 concise bullets).",
          },
        },
        required: ["title", "summary", "section_type"],
      },
    },
  },
];

type DbSession = {
  id: string;
  project_id: string;
  goal: string;
  integration: string;
  iteration_count: number;
  max_iterations: number;
  status: string;
  config: Record<string, unknown>;
};

type DbStep = {
  id: string;
  step_number: number;
  type: string;
  title: string | null;
  content: string | null;
  tool_input: Record<string, unknown> | null;
  run_id: string | null;
  sandbox_result: { stdout: string; stderr: string; exitCode?: number; exit_code?: number; success: boolean } | null;
  approval_status: string;
  approved_content: string | null;
  status: string;
};

function buildMessageHistory(
  session: DbSession,
  systemPrompt: string,
  steps: DbStep[]
): OpenAI.ChatCompletionMessageParam[] {
  const messages: OpenAI.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
  ];

  for (const step of steps) {
    // Researcher direction — injected as a plain user message, not a tool call
    if (step.type === "user_message") {
      messages.push({ role: "user", content: step.content ?? "" });
      continue;
    }

    const toolInput = step.tool_input ?? {};

    messages.push({
      role: "assistant",
      content: null,
      tool_calls: [
        {
          id: `call_${step.id}`,
          type: "function",
          function: {
            name: step.type,
            arguments: JSON.stringify(toolInput),
          },
        },
      ],
    } as OpenAI.ChatCompletionAssistantMessageParam);

    let resultContent = "";
    if (step.approval_status === "pending") {
      resultContent = "(awaiting approval)";
    } else if (step.approval_status === "skipped") {
      resultContent = "Skipped by researcher.";
    } else if ((step.type === "write_code" || step.type === "submit_job") && step.sandbox_result) {
      const r = step.sandbox_result;
      const exitCode = r.exitCode ?? r.exit_code ?? 0;
      resultContent = r.success
        ? `Code executed successfully.\nOutput:\n${r.stdout}`
        : `Code execution failed (exit ${exitCode}).\nError:\n${r.stderr}`;
    } else if (step.type === "analyze" || step.type === "conclude") {
      resultContent = "Recorded.";
    } else {
      resultContent = step.approval_status === "approved"
        ? `Approved by researcher.${step.approved_content ? ` Notes: ${step.approved_content}` : ""}`
        : "Acknowledged.";
    }

    messages.push({
      role: "tool",
      tool_call_id: `call_${step.id}`,
      content: resultContent,
    });
  }

  return messages;
}

async function loadProjectContext(db: NonNullable<ReturnType<typeof createSupabaseAdminClient>>, projectId: string): Promise<string> {
  const { data: project } = await db
    .from("experiments")
    .select("name, experiment_type, metadata")
    .eq("id", projectId)
    .single();

  if (!project) return "";

  const meta = (project.metadata as Record<string, unknown>) ?? {};
  const sections = (meta.sections as Array<{ title: string; summary: string; items: string[] }>) ?? [];
  const sectionText = sections
    .map((s) => `${s.title}: ${s.summary ?? ""} ${s.items?.join("; ") ?? ""}`)
    .join("\n");

  return `Project: ${project.name} (${project.experiment_type})\nSections:\n${sectionText}`;
}

export async function runAgentTick(sessionId: string): Promise<void> {
  const db = createSupabaseAdminClient();
  if (!db) throw new Error("No Supabase admin config");

  const openai = createOpenAIClient();
  if (!openai) throw new Error("No OpenAI config");

  // Load session
  const { data: session, error: sessionErr } = await db
    .from("agent_sessions")
    .select("*")
    .eq("id", sessionId)
    .single<DbSession>();

  if (sessionErr || !session) throw new Error(`Session not found: ${sessionId}`);
  if (["complete", "stopped", "error"].includes(session.status)) return;
  if (session.iteration_count >= session.max_iterations) {
    await db.from("agent_sessions").update({ status: "complete" }).eq("id", sessionId);
    await notifyOrchestratorIfSubAgent(sessionId, session.config);
    return;
  }

  // Load steps
  const { data: steps = [] } = await db
    .from("agent_steps")
    .select("*")
    .eq("session_id", sessionId)
    .order("step_number", { ascending: true });

  const dbSteps = (steps ?? []) as DbStep[];

  // Handle pending execution: last step is approved write_code with no sandbox_result
  const lastStep = dbSteps[dbSteps.length - 1];
  if (
    lastStep?.type === "write_code" &&
    (lastStep.approval_status === "approved" || lastStep.approval_status === "edited") &&
    !lastStep.sandbox_result
  ) {
    const code = lastStep.approved_content ?? lastStep.content ?? "";
    const toolInput = lastStep.tool_input ?? {};
    const packages = (toolInput.packages as string[] | undefined) ?? [];

    await db.from("agent_steps").update({ status: "running" }).eq("id", lastStep.id);

    let integration;
    try {
      integration = getIntegration(session.integration);
    } catch {
      integration = getIntegration("vercel-sandbox");
    }

    // Async integration (Modal GPU) — submit job and defer
    if (isAsyncIntegration(integration)) {
      try {
        const { jobId } = await integration.submitJob(code, packages, session.config ?? {});
        await db.from("agent_jobs").insert({
          session_id: sessionId,
          step_id: lastStep.id,
          integration: integration.id,
          external_job_id: jobId,
          status: "submitted",
          code,
          packages,
          config: session.config ?? {},
        });
        await db.from("agent_sessions").update({ status: "running_async" }).eq("id", sessionId);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        await db.from("agent_steps").update({
          sandbox_result: { stdout: "", stderr: errMsg, exit_code: 1, success: false },
          status: "failed",
        }).eq("id", lastStep.id);
        await db.from("agent_sessions").update({ status: "error" }).eq("id", sessionId);
        // Store error in memory
        await storeMemory({
          projectId: session.project_id,
          sessionId,
          type: "error_fix",
          title: `Job submission failed: ${errMsg.slice(0, 80)}`,
          content: errMsg,
          data: { error_type: "submit_error", error_msg: errMsg, context: session.goal },
          tags: ["submission", "error"],
          importance: 4,
        });
      }
      return; // cron will resume when job finishes
    }

    // Synchronous integration (Vercel Sandbox)
    // Check if user stopped the session before we dispatch
    if (await isSessionStopped(db, sessionId)) {
      await db.from("agent_steps").update({
        sandbox_result: { stdout: "", stderr: "Cancelled by researcher before execution.", exit_code: 130, success: false },
        status: "cancelled",
      }).eq("id", lastStep.id);
      return;
    }

    let sandboxResult;
    try {
      sandboxResult = await integration.execute(code, packages);
    } catch (err) {
      sandboxResult = {
        stdout: "",
        stderr: err instanceof Error ? err.message : String(err),
        exitCode: 1,
        success: false,
      };
    }

    // If the user stopped mid-execution, discard the result and mark cancelled
    if (await isSessionStopped(db, sessionId)) {
      await db.from("agent_steps").update({
        sandbox_result: { ...sandboxResult, stderr: (sandboxResult.stderr ?? "") + "\n[Cancelled by researcher]" },
        status: "cancelled",
      }).eq("id", lastStep.id);
      return;
    }

    // Auto-store error fixes
    if (!sandboxResult.success && sandboxResult.stderr) {
      await storeMemory({
        projectId: session.project_id,
        sessionId,
        type: "error_fix",
        title: sandboxResult.stderr.split("\n").pop()?.slice(0, 100) ?? "Execution error",
        content: sandboxResult.stderr,
        data: { error_type: "runtime", error_msg: sandboxResult.stderr, context: session.goal },
        tags: ["error", session.integration],
        importance: 3,
      });
    }

    const title = String(toolInput.title ?? lastStep.title ?? "Agent Run");
    const { data: run } = await db
      .from("experiment_runs")
      .insert({
        project_id: session.project_id,
        title,
        description: `Agent-generated run. Goal: ${session.goal}`,
        status: sandboxResult.success ? "complete" : "failed",
        ai_analysis: sandboxResult.stdout,
        ai_analysis_status: "complete",
      })
      .select("id")
      .single();

    await db.from("agent_steps").update({
      sandbox_result: sandboxResult,
      run_id: run?.id ?? null,
      status: "complete",
    }).eq("id", lastStep.id);

    await db.from("agent_sessions").update({ iteration_count: session.iteration_count + 1 }).eq("id", sessionId);

    const { data: refreshed } = await db
      .from("agent_steps")
      .select("*")
      .eq("session_id", sessionId)
      .order("step_number", { ascending: true });
    dbSteps.splice(0, dbSteps.length, ...((refreshed ?? []) as DbStep[]));
  }

  // Load autonomy from the project so the approval policy and tool surface match.
  const { data: projectRow } = await db
    .from("experiments")
    .select("metadata")
    .eq("id", session.project_id)
    .single<{ metadata: Record<string, unknown> | null }>();
  const autonomy = autonomyFromMetadata(projectRow?.metadata ?? null);
  const approvalRequired = approvalSetFor(autonomy);

  // In "advise" mode the agent is not allowed to write/run code.
  const toolsForTick = autonomy === "advise"
    ? AGENT_TOOLS.filter(
        (t) => t.type !== "function" || t.function.name !== "write_code"
      )
    : AGENT_TOOLS;

  // Build context via the layered system (project shell + orchestrator slice + memory + role)
  const systemPrompt = await buildSubagentSystemPrompt({
    projectId: session.project_id,
    sessionConfig: session.config ?? {},
    goal: session.goal,
    iterationsLeft: session.max_iterations - session.iteration_count,
  });
  const autonomyBlock = `\n\nAutonomy mode for this project: ${autonomy.toUpperCase()}.\n${
    autonomy === "advise"
      ? "You cannot write or run code. Produce analysis, plans, and recommendations only."
      : autonomy === "suggest"
      ? "Every code-writing action must be approved by the researcher before it runs."
      : "Code you write runs automatically. Only major design decisions need approval."
  }`;
  const messages = buildMessageHistory(session, systemPrompt + autonomyBlock, dbSteps);

  // Call the model
  const response = await openai.chat.completions.create({
    model: env.openAiModel,
    messages,
    tools: toolsForTick,
    tool_choice: "required",
  });

  const message = response.choices[0]?.message;
  const toolCall = message?.tool_calls?.[0];

  if (!toolCall || toolCall.type !== "function") {
    await db.from("agent_sessions").update({ status: "complete" }).eq("id", sessionId);
    await notifyOrchestratorIfSubAgent(sessionId, session.config);
    return;
  }

  const stepType = toolCall.function.name as AgentStepType;
  let toolInput: Record<string, unknown> = {};
  try {
    toolInput = JSON.parse(toolCall.function.arguments);
  } catch {
    // keep empty
  }

  const needsApproval = approvalRequired.has(stepType);

  let content: string | null = null;
  if (stepType === "write_code") content = String(toolInput.code ?? "");
  else if (stepType === "propose_experiment") content = String(toolInput.hypothesis ?? "");
  else if (stepType === "propose_iteration") content = String(toolInput.rationale ?? "");
  else if (stepType === "analyze") content = String(toolInput.findings ?? "");
  else if (stepType === "conclude") content = String(toolInput.summary ?? "");
  else if ((stepType as string) === "propose_section") content = String(toolInput.summary ?? "");

  const { data: newStep } = await db.from("agent_steps").insert({
    session_id: sessionId,
    step_number: dbSteps.length + 1,
    type: stepType,
    title: String(toolInput.title ?? stepType),
    content,
    tool_input: toolInput,
    approval_status: needsApproval ? "pending" : "auto",
    status: "complete",
  }).select("id").single();

  // propose_section creates a pending proposal row for the UI to approve.
  if ((stepType as string) === "propose_section" && newStep) {
    await db.from("section_proposals").insert({
      project_id: session.project_id,
      session_id: sessionId,
      title: String(toolInput.title ?? "New section"),
      summary: String(toolInput.summary ?? ""),
      section_type: String(toolInput.section_type ?? "notes"),
      items: (toolInput.items as string[] | undefined) ?? [],
      proposed_by_step_id: newStep.id as string,
      status: "pending",
    });
  }

  if (needsApproval) {
    await db.from("agent_sessions").update({ status: "awaiting_approval" }).eq("id", sessionId);
    return;
  }

  // Auto-store memories for analyze/conclude steps.
  // Use the high-level `title` from the tool call — not the raw findings text —
  // so the memory list stays directional instead of leaking specific numbers.
  if (stepType === "analyze" && newStep) {
    const rawTitle = String(toolInput.title ?? "").trim();
    const fallbackTitle = String(toolInput.findings ?? "").slice(0, 80);
    await storeMemory({
      projectId: session.project_id,
      sessionId,
      type: "finding",
      title: rawTitle || fallbackTitle || "Finding",
      content: String(toolInput.findings ?? ""),
      data: {
        insights: toolInput.insights,
        next_questions: toolInput.next_questions,
        goal: session.goal,
      },
      tags: ["finding", session.integration],
      importance: 3,
    });
  }

  if (stepType === "conclude") {
    const rawTitle = String(toolInput.title ?? "").trim();
    const fallbackTitle = String(toolInput.summary ?? "").slice(0, 80);
    await storeMemory({
      projectId: session.project_id,
      sessionId,
      type: "experiment_result",
      title: rawTitle || fallbackTitle || "Session result",
      content: String(toolInput.summary ?? ""),
      data: {
        key_findings: toolInput.key_findings,
        recommendations: toolInput.recommendations,
        future_work: toolInput.future_work,
        goal: session.goal,
        iteration_count: session.iteration_count,
      },
      tags: ["result", session.integration, "concluded"],
      importance: 5,
    });
    await db.from("agent_sessions").update({ status: "complete" }).eq("id", sessionId);
    await notifyOrchestratorIfSubAgent(sessionId, session.config);
    return;
  }

  // Continue for auto steps
  await runAgentTick(sessionId);
}
