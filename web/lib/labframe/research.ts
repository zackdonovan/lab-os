import OpenAI from "openai";

import { env, hasOpenAiConfig } from "@/lib/env";

function createOpenAIClient() {
  if (!hasOpenAiConfig()) return null;
  return new OpenAI({ apiKey: env.openAiKey });
}

const PLANNER_SYSTEM = `You are a world-class ML research planner. Given a researcher's goal, you produce a comprehensive, concrete, actionable research plan that a team of autonomous ML agents can execute.

Your output MUST be valid Markdown with these exact sections:

# {Concise Research Title}

## TL;DR
One paragraph summarizing the whole plan.

## Background & Motivation
Why this matters. What's the gap. 2-3 paragraphs.

## Related Work
5-8 key prior works in "Author et al. (Year)" format with a one-sentence summary of each. Focus on directly relevant papers, established baselines, and current SOTA. Note any datasets/benchmarks that are standard in this area.

## Research Questions
RQ1: ...
RQ2: ...
RQ3: ... (3-5 specific testable questions, ordered from foundational to advanced)

## Methodology
- **Dataset(s):** Concrete dataset names, sizes, splits
- **Models:** Architecture + base checkpoint choices
- **Training:** Optimizer, schedule, hyperparams with reasonable defaults
- **Baselines:** What to compare against
- **Evaluation:** Primary + secondary metrics

## Experiments
Break into 4-7 concrete experiments. For each:

### Experiment N: {title}
- **Question addressed:** RQ{n}
- **Hypothesis:** Specific, testable
- **Setup:** Key variables/parameters
- **Expected outcome:** What would confirm the hypothesis
- **Dependencies:** Which experiments must complete first (or "none — can run in parallel")
- **Compute:** Rough estimate (e.g. "1 GPU-hour on T4", "30 min CPU")

## Evaluation Plan
How to know we're done. What's the bar for success.

## Compute Budget
Total rough estimate. GPU-hours, dataset storage, etc.

## Risks & Mitigations
3-5 things that could go wrong, with fallbacks.

## Open Questions
Things the researcher needs to confirm before we start.

Be concrete and technical. Prefer specific numbers, dataset names, and model IDs over vague descriptions. If the goal is ambiguous, make reasonable assumptions and explicitly state them under "Open Questions".`;

export type InitialResearchInput = {
  projectName: string;
  experimentType?: string;
  goal: string;
  existingContext?: string; // Optional existing notes/agenda
};

export async function generateInitialResearchPlan(input: InitialResearchInput): Promise<string> {
  const openai = createOpenAIClient();
  if (!openai) throw new Error("OpenAI is not configured");

  const userMsg = `Project name: ${input.projectName}
${input.experimentType && input.experimentType !== "general" ? `Domain: ${input.experimentType}\n` : ""}Researcher's goal:
${input.goal}
${input.existingContext ? `\nExisting notes:\n${input.existingContext}` : ""}

Produce the full research plan now.`;

  const response = await openai.chat.completions.create({
    model: env.openAiModel,
    messages: [
      { role: "system", content: PLANNER_SYSTEM },
      { role: "user", content: userMsg },
    ],
    // Large-ish budget — we want a thorough plan
    max_tokens: 4500,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) throw new Error("LLM returned empty plan");
  return content.trim();
}
