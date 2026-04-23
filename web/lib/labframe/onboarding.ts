import OpenAI from "openai";

import { env, hasOpenAiConfig } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  loadGithubIntegration,
  createGithubClient,
  listRepoTree,
  readRepoFile,
  searchCode,
  type GithubIntegrationConfig,
} from "@/lib/labframe/integrations/github";
import { generateInitialResearchPlan } from "@/lib/labframe/research";

function createOpenAIClient() {
  if (!hasOpenAiConfig()) return null;
  return new OpenAI({ apiKey: env.openAiKey });
}

// ── Onboarding tools ─────────────────────────────────────────────────────────

const ONBOARDING_TOOLS: OpenAI.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "list_tree",
      description: "List files and directories at a path in the repo. Start with path='' for root.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Repo-relative path. '' for root." } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a text file in the repo (capped at 50KB). Use for READMEs, package manifests, entry scripts, configs.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_code",
      description: "Grep-style search within the repo via GitHub Code Search.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_papers",
      description: "Research relevant prior work online. Use once you understand what the repo does and you want to link it to existing literature.",
      parameters: {
        type: "object",
        properties: {
          topic: { type: "string", description: "Research topic / task to search papers for" },
        },
        required: ["topic"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ask_researcher",
      description: "Pause the onboarding and ask the human researcher a question when you lack info only they have (private datasets, preferred branch, intent). The question appears as a chat message. Use sparingly.",
      parameters: {
        type: "object",
        properties: {
          question: { type: "string" },
        },
        required: ["question"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_repo_context_card",
      description: "FINAL step. Produce the comprehensive Repo Context Card in markdown. This ends the onboarding — every future subagent reads this card.",
      parameters: {
        type: "object",
        properties: {
          markdown: {
            type: "string",
            description: "Full Repo Context Card. Sections required: Repo purpose, How to run it, Key files, Dependencies, Data flow, Related papers, Gotchas.",
          },
          inventory: {
            type: "object",
            description: "Structured file tree with 1-line summaries. Keys are paths.",
            additionalProperties: true,
          },
        },
        required: ["markdown"],
      },
    },
  },
];

// ── Types ────────────────────────────────────────────────────────────────────

type DbSession = {
  id: string;
  project_id: string;
  goal: string;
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
  approval_status: string;
  status: string;
};

// ── System prompt ────────────────────────────────────────────────────────────

function systemPrompt(cfg: GithubIntegrationConfig, agenda: string, iterationsLeft: number): string {
  return `You are a Repo Onboarding Agent. Your single job is to produce one comprehensive Repo Context Card that every future subagent will read.

Connected repo: ${cfg.owner}/${cfg.repo} (branch: ${cfg.branch || "default"})

Researcher's agenda (what they ultimately want to work on):
${agenda}

Process (follow in order):
1. list_tree('') — see top-level layout
2. read_file('README.md') — understand purpose
3. Read package manifests (pyproject.toml, requirements.txt, package.json, setup.py) to know dependencies
4. Read entry points (main.py, train.py, scripts/, cli.py) to know how to run things
5. Skim key source modules to understand data flow (inputs, training loop, checkpoints)
6. search_code for anything non-obvious
7. search_papers once you know the topic — find 3-5 directly relevant works
8. ask_researcher ONLY if blocked (e.g. "which dataset variant?")
9. write_repo_context_card — final step with ALL sections

Write the card so a fresh subagent with NO repo exposure can run experiments correctly. Be specific about commands, env vars, file paths, and gotchas you discovered.

Iterations remaining: ${iterationsLeft}.`;
}

function buildMessageHistory(
  session: DbSession,
  cfg: GithubIntegrationConfig,
  agenda: string,
  steps: DbStep[]
): OpenAI.ChatCompletionMessageParam[] {
  const msgs: OpenAI.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: systemPrompt(cfg, agenda, session.max_iterations - session.iteration_count),
    },
  ];

  for (const step of steps) {
    if (step.type === "user_message") {
      msgs.push({ role: "user", content: step.content ?? "" });
      continue;
    }

    const toolInput = step.tool_input ?? {};
    msgs.push({
      role: "assistant",
      content: null,
      tool_calls: [{
        id: `call_${step.id}`,
        type: "function",
        function: { name: step.type, arguments: JSON.stringify(toolInput) },
      }],
    } as OpenAI.ChatCompletionAssistantMessageParam);

    // Tool result is stored in content
    msgs.push({
      role: "tool",
      tool_call_id: `call_${step.id}`,
      content: step.content ?? "(no result)",
    });
  }
  return msgs;
}

// ── Tool executors ───────────────────────────────────────────────────────────

async function executeTool(
  toolName: string,
  args: Record<string, unknown>,
  cfg: GithubIntegrationConfig,
  projectName: string,
  agenda: string
): Promise<{ content: string; done?: { markdown: string; inventory: Record<string, unknown> } }> {
  if (toolName === "list_tree") {
    const octokit = createGithubClient(cfg);
    try {
      const items = await listRepoTree(octokit, cfg, String(args.path ?? ""));
      return { content: items.map(i => `${i.type === "dir" ? "📁" : "📄"} ${i.path}${i.size ? ` (${i.size}B)` : ""}`).join("\n") };
    } catch (err) {
      return { content: `Error: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  if (toolName === "read_file") {
    const octokit = createGithubClient(cfg);
    try {
      const { content, truncated } = await readRepoFile(octokit, cfg, String(args.path ?? ""));
      return { content: content + (truncated ? "\n\n[...truncated at 50KB]" : "") };
    } catch (err) {
      return { content: `Error: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  if (toolName === "search_code") {
    const octokit = createGithubClient(cfg);
    try {
      const results = await searchCode(octokit, cfg, String(args.query ?? ""));
      if (results.length === 0) return { content: "No matches." };
      return { content: results.map(r => `${r.path}`).join("\n") };
    } catch (err) {
      return { content: `Error: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  if (toolName === "search_papers") {
    try {
      const plan = await generateInitialResearchPlan({
        projectName,
        goal: `Find related prior work for: ${String(args.topic ?? "")}. Context: ${agenda}. Only output the "Related Work" section — 4-6 papers with one-sentence summaries and brief notes on relevance.`,
      });
      return { content: plan.slice(0, 6000) };
    } catch (err) {
      return { content: `Error: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  if (toolName === "ask_researcher") {
    // The question is stored as the step content; the poll UI shows it;
    // when the researcher replies (via /message endpoint) a user_message step
    // is appended and the next tick sees it.
    return { content: String(args.question ?? "") };
  }

  if (toolName === "write_repo_context_card") {
    const markdown = String(args.markdown ?? "");
    const inventory = (args.inventory as Record<string, unknown>) ?? {};
    return {
      content: "Repo Context Card written.",
      done: { markdown, inventory },
    };
  }

  return { content: `Unknown tool: ${toolName}` };
}

// ── Main tick ────────────────────────────────────────────────────────────────

export async function runOnboardingTick(sessionId: string): Promise<void> {
  const db = createSupabaseAdminClient();
  if (!db) throw new Error("No Supabase admin config");

  const openai = createOpenAIClient();
  if (!openai) throw new Error("No OpenAI config");

  const { data: session } = await db
    .from("agent_sessions")
    .select("*")
    .eq("id", sessionId)
    .single<DbSession>();
  if (!session) throw new Error(`Session not found: ${sessionId}`);
  if (["complete", "stopped", "error"].includes(session.status)) return;
  if (session.iteration_count >= session.max_iterations) {
    await db.from("agent_sessions").update({ status: "complete" }).eq("id", sessionId);
    return;
  }

  const integration = await loadGithubIntegration(session.project_id);
  if (!integration) {
    await db.from("agent_sessions").update({ status: "error" }).eq("id", sessionId);
    return;
  }

  const { data: project } = await db
    .from("experiments")
    .select("name, metadata")
    .eq("id", session.project_id)
    .single<{ name: string; metadata: Record<string, unknown> | null }>();
  const projectName = project?.name ?? "Unknown";
  const agenda = (project?.metadata as { researchAgendaMd?: string } | null)?.researchAgendaMd ?? session.goal;

  const { data: stepsData } = await db
    .from("agent_steps")
    .select("*")
    .eq("session_id", sessionId)
    .order("step_number", { ascending: true });
  const dbSteps = (stepsData ?? []) as DbStep[];

  // If the last step was ask_researcher and awaiting_approval — wait for user_message
  const lastStep = dbSteps[dbSteps.length - 1];
  if (lastStep?.type === "ask_researcher" && lastStep.approval_status === "pending") {
    return;
  }

  const messages = buildMessageHistory(session, integration.config, agenda, dbSteps);

  const response = await openai.chat.completions.create({
    model: env.openAiModel,
    messages,
    tools: ONBOARDING_TOOLS,
    tool_choice: "required",
  });

  const toolCall = response.choices[0]?.message?.tool_calls?.[0];
  if (!toolCall || toolCall.type !== "function") {
    await db.from("agent_sessions").update({ status: "complete" }).eq("id", sessionId);
    return;
  }

  const toolName = toolCall.function.name;
  let args: Record<string, unknown> = {};
  try { args = JSON.parse(toolCall.function.arguments); } catch { /* keep empty */ }

  const result = await executeTool(toolName, args, integration.config, projectName, agenda);

  // Insert the step
  const nextStepNumber = (lastStep?.step_number ?? 0) + 1;
  const pending = toolName === "ask_researcher";
  const title = toolName === "read_file" ? String(args.path) : toolName === "list_tree" ? `list ${String(args.path) || "/"}` : toolName === "search_code" ? String(args.query) : toolName === "search_papers" ? String(args.topic) : null;

  await db.from("agent_steps").insert({
    session_id: sessionId,
    step_number: nextStepNumber,
    type: toolName,
    title,
    content: result.content,
    tool_input: args,
    approval_status: pending ? "pending" : "auto",
    status: pending ? "awaiting" : "complete",
  });

  await db.from("agent_sessions").update({
    iteration_count: session.iteration_count + 1,
    status: pending ? "awaiting_approval" : "running",
  }).eq("id", sessionId);

  // Completion
  if (result.done) {
    // Replace any prior card for this integration
    await db.from("repo_context_cards").delete().eq("integration_id", integration.id);
    await db.from("repo_context_cards").insert({
      project_id: session.project_id,
      integration_id: integration.id,
      markdown: result.done.markdown,
      inventory: result.done.inventory,
    });
    await db.from("agent_sessions").update({ status: "complete" }).eq("id", sessionId);
    return;
  }

  // Continue loop unless awaiting the researcher
  if (!pending) {
    await runOnboardingTick(sessionId);
  }
}
