/**
 * Layered context for subagents.
 *
 * A subagent's system prompt is composed from 4 ordered layers:
 *   L1 — Project shell           (name, type, agenda TL;DR, repo card if present)
 *   L2 — Orchestrator plan slice (this subagent's task, inputs threaded from upstream, sibling awareness)
 *   L3 — Memory recall           (tag-filtered past findings + error fixes)
 *   L4 — Role prompt             (data_prep / training / eval / analysis)
 *
 * Each layer has a soft token budget. If we exceed the overall budget we trim
 * in order: L3 (memory) → L2 (sibling list) → L1 (repo card). TL;DR + role are
 * never trimmed.
 */

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { searchMemories } from "@/lib/labframe/memory";
import type { ResearchQuestion } from "@/lib/labframe/types";

// Very rough approximation: 1 token ≈ 4 chars of English.
// Good enough for budget enforcement without pulling tiktoken.
function approxTokens(s: string): number {
  return Math.ceil(s.length / 4);
}

function truncateToTokens(s: string, maxTokens: number): string {
  const maxChars = maxTokens * 4;
  if (s.length <= maxChars) return s;
  return s.slice(0, maxChars - 30) + "\n…[trimmed for context budget]";
}

// ── Layer builders ────────────────────────────────────────────────────────────

function firstSection(md: string, sectionNames: string[]): string {
  if (!md) return "";
  // Extract a top section like "## TL;DR" or "## Summary"
  for (const name of sectionNames) {
    const re = new RegExp(`##\\s+${name}\\s*\\n([\\s\\S]*?)(?=\\n##\\s|$)`, "i");
    const m = md.match(re);
    if (m) return m[1].trim();
  }
  // Fall back to first 600 chars
  return md.slice(0, 600);
}

type ProjectRow = {
  name: string;
  experiment_type: string;
  metadata: Record<string, unknown> | null;
};

async function buildL1_projectShell(
  db: NonNullable<ReturnType<typeof createSupabaseAdminClient>>,
  projectId: string
): Promise<string> {
  const { data: project } = await db
    .from("experiments")
    .select("name, experiment_type, metadata")
    .eq("id", projectId)
    .single<ProjectRow>();

  if (!project) return "";

  const meta = project.metadata ?? {};
  const agendaMd = (meta as { researchAgendaMd?: string }).researchAgendaMd ?? "";
  const tldr = firstSection(agendaMd, ["TL;DR", "Summary", "Goal"]);

  const { data: repoCards } = await db
    .from("repo_context_cards")
    .select("markdown")
    .eq("project_id", projectId)
    .order("updated_at", { ascending: false })
    .limit(1);
  const repoCardMd = repoCards?.[0]?.markdown ?? "";

  const parts: string[] = [];
  parts.push(`## Project\nName: ${project.name}${project.experiment_type && project.experiment_type !== "general" ? ` (${project.experiment_type})` : ""}`);
  if (tldr) parts.push(`## Agenda TL;DR\n${tldr}`);
  if (repoCardMd) parts.push(`## Repo Context\n${truncateToTokens(repoCardMd, 800)}`);
  return parts.join("\n\n");
}

type OrchRow = {
  id: string;
  research_agenda: string;
  research_questions: ResearchQuestion[];
  synthesis: string;
};

async function buildL2_planSlice(
  db: NonNullable<ReturnType<typeof createSupabaseAdminClient>>,
  sessionConfig: Record<string, unknown>
): Promise<string> {
  const orchId = sessionConfig.orchestrator_id as string | undefined;
  const questionId = sessionConfig.question_id as string | undefined;
  const inputs = (sessionConfig.inputs as Record<string, unknown> | undefined) ?? {};

  if (!orchId || !questionId) {
    // Not a subagent — no plan slice
    if (Object.keys(inputs).length > 0) {
      return `## Inputs\n${JSON.stringify(inputs, null, 2)}`;
    }
    return "";
  }

  const { data: orch } = await db
    .from("orchestrator_sessions")
    .select("id, research_agenda, research_questions, synthesis")
    .eq("id", orchId)
    .single<OrchRow>();
  if (!orch) return "";

  const qs = orch.research_questions ?? [];
  const myQ = qs.find(q => q.id === questionId);
  const upstream = qs.filter(q => (myQ?.dependsOn ?? []).includes(q.id) && q.status === "complete");
  const siblings = qs.filter(q => q.status === "running" && q.id !== questionId);

  const lines: string[] = [];
  lines.push(`## Your task in the bigger plan`);
  lines.push(`Agenda: ${orch.research_agenda}`);
  if (myQ) {
    lines.push(`\nYour specific question [${myQ.id}]: ${myQ.question}`);
  }

  if (Object.keys(inputs).length > 0) {
    lines.push(`\n### Inputs from upstream tasks\n${JSON.stringify(inputs, null, 2)}`);
  }

  if (upstream.length > 0) {
    lines.push(`\n### Completed prerequisites`);
    for (const u of upstream) {
      lines.push(`- [${u.id}] ${u.question}\n  Summary: ${u.summary ?? "(no summary)"}${u.outputs ? `\n  Outputs: ${JSON.stringify(u.outputs)}` : ""}`);
    }
  }

  if (siblings.length > 0) {
    lines.push(`\n### Running in parallel (do not duplicate their work)`);
    for (const s of siblings) {
      lines.push(`- [${s.id}] ${s.question}`);
    }
  }

  if (orch.synthesis) {
    lines.push(`\n### Current synthesis across the agenda\n${orch.synthesis}`);
  }

  return lines.join("\n");
}

async function buildL3_memory(
  projectId: string,
  role: string | undefined
): Promise<string> {
  // Role-based memory filter
  const types = (() => {
    switch (role) {
      case "data_prep": return ["dataset_info", "finding"] as const;
      case "training": return ["experiment_result", "model_checkpoint", "error_fix"] as const;
      case "eval":     return ["experiment_result", "model_checkpoint", "finding"] as const;
      case "analysis": return ["finding", "experiment_result"] as const;
      default:         return ["experiment_result", "finding", "error_fix"] as const;
    }
  })();

  const memories = await searchMemories({
    projectId,
    types: [...types],
    limit: 8,
  });
  if (memories.length === 0) return "";

  const lines = memories.map(m => {
    const metrics = m.data && typeof m.data === "object" && "metrics" in m.data
      ? JSON.stringify((m.data as Record<string, unknown>).metrics)
      : "";
    return `- [${m.type}] ${m.title}${metrics ? ` — ${metrics}` : ""}${m.content ? `\n  ${m.content.slice(0, 160)}` : ""}`;
  });
  return `## Relevant past findings\n${lines.join("\n")}`;
}

const ROLE_PROMPTS: Record<string, string> = {
  data_prep: "You are a Data Preparation Agent. Goal: find, load, describe a dataset. Output dataset specs (name, source, size, splits) as JSON. Do NOT train.",
  training:  "You are a Training Agent. Goal: implement fine-tuning code. Save checkpoints to /checkpoints/. Print final eval metrics as JSON.",
  eval:      "You are an Evaluation Agent. Goal: load a checkpoint and evaluate it thoroughly. Print all metrics as JSON.",
  analysis:  "You are an Analysis Agent. Goal: synthesize results across runs and produce actionable recommendations. Do NOT train.",
  repo_onboarding: "You are a Repo Onboarding Agent. Goal: explore the connected GitHub repo, understand how it runs, search relevant literature, then write a single Repo Context Card that future subagents will rely on.",
};

// ── Token budget ──────────────────────────────────────────────────────────────

const BUDGET = {
  total: 6000,         // hard cap on the composed system prompt
  l3_memory: 900,      // trim first
  l1_repo: 1200,       // already truncated when built; budget is total for L1
  min_l1: 300,
  min_l2: 400,
  min_l4: 150,
};

function enforceBudget(layers: { l1: string; l2: string; l3: string; l4: string }): string {
  let { l1, l2, l3, l4 } = layers;

  const total = () => approxTokens(l1) + approxTokens(l2) + approxTokens(l3) + approxTokens(l4);

  // Trim L3 first
  if (total() > BUDGET.total && approxTokens(l3) > BUDGET.l3_memory) {
    l3 = truncateToTokens(l3, BUDGET.l3_memory);
  }
  // Then L2 (drop siblings / synthesis if still over)
  if (total() > BUDGET.total) {
    l2 = truncateToTokens(l2, Math.max(BUDGET.min_l2, 1200));
  }
  // Finally L1 (repo card is the big one)
  if (total() > BUDGET.total) {
    l1 = truncateToTokens(l1, Math.max(BUDGET.min_l1, 1000));
  }
  // Hard cap
  if (total() > BUDGET.total) {
    l3 = "";
    if (total() > BUDGET.total) {
      l2 = truncateToTokens(l2, BUDGET.min_l2);
    }
  }

  const parts = [l4, l1, l2, l3].filter(Boolean);
  return parts.join("\n\n---\n\n");
}

// ── Public entry point ───────────────────────────────────────────────────────

export type SubagentContextInput = {
  projectId: string;
  sessionConfig: Record<string, unknown>;
  goal: string;
  iterationsLeft: number;
};

export async function buildSubagentSystemPrompt(input: SubagentContextInput): Promise<string> {
  const db = createSupabaseAdminClient();
  if (!db) throw new Error("No Supabase admin config");

  const role = input.sessionConfig?.role as string | undefined;
  const roleBlock = role && ROLE_PROMPTS[role] ? ROLE_PROMPTS[role] : "";

  const [l1, l2, l3] = await Promise.all([
    buildL1_projectShell(db, input.projectId),
    buildL2_planSlice(db, input.sessionConfig),
    buildL3_memory(input.projectId, role),
  ]);

  const l4 = [
    `You are a proactive ML research agent running inside a research project. You design AND EXECUTE experiments.`,
    roleBlock,
    `\nResearch goal: ${input.goal}`,
    `\nOperating rules:
- propose_experiment: design a high-level experiment (researcher approves DESIGN, not code)
- write_code: write Python. Code runs AUTOMATICALLY — no approval. Don't ask; just run.
- analyze: interpret code output
- propose_iteration: next experiment based on learnings (researcher approves design)
- conclude: produce final answer to your goal
- request_clarification: if blocked, ask the orchestrator (or user)
- Researchers may inject messages mid-run — treat them as authoritative guidance
- Iterations remaining: ${input.iterationsLeft}`,
  ].filter(Boolean).join("\n");

  return enforceBudget({ l1, l2, l3, l4 });
}
