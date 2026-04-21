import OpenAI from "openai";

import { env, hasOpenAiConfig } from "@/lib/env";
import type { ProjectRecord, RunRecord } from "@/lib/labframe/types";

type OnboardingResult = {
  assistantMessage: string;
  playbook: string[];
  suggestedTemplates: string[];
  suggestedConnectors: string[];
  answers?: {
    researchArea?: string;
    experimentTypes?: string[];
    teamRoles?: string[];
    institutionName?: string;
    preferredOutputStyle?: string;
    safetyNotes?: string;
    instruments?: string[];
  };
};

type ProjectGenerationResult = {
  project: Pick<
    ProjectRecord,
    | "name"
    | "objective"
    | "experimentType"
    | "stage"
    | "successDefinition"
    | "constraints"
    | "priorAttempts"
    | "sections"
    | "nextSteps"
  > & {
    activityLabel: string;
  };
};

function createClient() {
  if (!hasOpenAiConfig()) {
    return null;
  }

  return new OpenAI({
    apiKey: env.openAiKey
  });
}

export async function generateOnboardingResponse(input: {
  transcript: Array<{ role: "assistant" | "user"; content: string }>;
}): Promise<OnboardingResult> {
  const client = createClient();
  const latestUserMessage =
    input.transcript
      .filter((item) => item.role === "user")
      .map((item) => item.content)
      .at(-1) ?? "";

  if (!client) {
    return {
      assistantMessage:
        "I’ve translated your orientation into a lab workspace setup: recurring experiment templates, shared output defaults, and the first AI copilot loops your team will actually use day to day.",
      answers: {
        researchArea: "Immune cell activation and assay development",
        experimentTypes: ["Flow cytometry", "qPCR", "Cell culture"],
        teamRoles: ["PI", "Postdoc", "Grad student", "Research technician"],
        institutionName: "Lopez Lab",
        preferredOutputStyle: "Concise checklists plus experiment logs",
        safetyNotes: "BSL-2 handling and donor sample traceability",
        instruments: ["CytoFLEX", "qPCR thermocycler", "CO2 incubator"]
      },
      playbook: [
        "Define reusable project templates for the experiment families your team repeats most.",
        "Keep long-lived projects separate from individual run or analysis sessions.",
        "Use AI most heavily for project generation, troubleshooting, summaries, and handoffs."
      ],
      suggestedTemplates: [
        "qPCR assay optimization",
        "Flow cytometry activation panel",
        "Cell differentiation timeline"
      ],
      suggestedConnectors: [
        "CSV / FCS upload",
        "Protocol notes",
        "Instrument metadata sync"
      ]
    };
  }

  const response = await client.responses.create({
    model: env.openAiModel,
    input: [
      {
        role: "system",
        content: [
          {
            type: "input_text",
            text:
              "You are Labframe's onboarding concierge for research teams. Convert the user's onboarding responses into a short assistant reply plus practical workspace setup. Reply as strict JSON with keys assistantMessage, playbook, suggestedTemplates, suggestedConnectors, and answers. The answers object should include researchArea, experimentTypes, teamRoles, institutionName, preferredOutputStyle, safetyNotes, and instruments when available."
          }
        ]
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: latestUserMessage
          }
        ]
      }
    ]
  });

  try {
    return JSON.parse(response.output_text) as OnboardingResult;
  } catch {
    return {
      assistantMessage: response.output_text,
      playbook: [
        "Define experiment templates before inviting the broader team.",
        "Separate long-lived projects from day-to-day sessions.",
        "Focus AI on high-value project creation and troubleshooting flows."
      ],
      suggestedTemplates: ["Baseline run", "Troubleshooting run"],
      suggestedConnectors: ["Artifact upload", "Protocol notes"]
    };
  }
}

export async function generateProjectWorkspace(input: {
  goal: string;
  systemSample: string;
  stage: string;
  constraints: string;
  priorAttempts: string;
  success: string;
  workspaceContext?: string;
}): Promise<ProjectGenerationResult> {
  const client = createClient();

  const SECTION_TYPES_DESC = `Available sectionTypes: objective, data-log, analysis, protocol, corpus, results, notes, timeline, literature.
- objective: goals, success criteria, constraints
- data-log: chronological log of experiments/runs/trials with timestamped entries
- analysis: AI-powered data analysis section; stores analysis results
- protocol: step-by-step SOP or procedure
- corpus: large dataset management (files, GBs of data, training sets)
- results: key metrics, outcomes, and conclusions
- notes: free-form notes and observations
- timeline: milestones and checkpoints with completion tracking
- literature: papers, references, and reading list`;

  function inferProjectName(goal: string, systemSample?: string): string {
    const combined = `${goal} ${systemSample ?? ""}`.toLowerCase();

    // Pull out specific system/product/tool names (capitalized or compound proper nouns)
    const properNouns = goal.match(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})*/g) ?? [];

    // Domain-specific terms that often appear lowercase in casual writing
    const domainTerms = combined.match(/\b(paxini|leap\s+hand|dexterous|fingertip|gripper|manipulator|actuator|servo|ros|slam|lidar|imu|torque|tendon|eval|evals|evaluation|benchmark|qpcr|pcr|primer|cytometry|crispr|transfection|assay|sequencing|rna|dna|cnn|lstm|transformer|diffusion|pretrain|finetune|inference|ablation|baseline)\w*/gi) ?? [];

    const candidates = [
      ...domainTerms.map(t => t.charAt(0).toUpperCase() + t.slice(1)),
      ...properNouns,
    ];
    const unique = [...new Set(candidates)].slice(0, 5);

    if (unique.length >= 2) return unique.join(" ");

    // Fallback: strip opener phrases and extract meaningful nouns
    const stripped = goal
      .replace(/^(I am|I'm|We are|We're|I want to|We want to|The goal is|My goal is|Our goal is)\s+/i, "")
      .replace(/^(creating|building|developing|running|testing|evaluating|making|working on)\s+(a|an|the)?\s*/i, "")
      .split(/\s*[-–—|]\s*/)[0]  // take first clause only
      .trim();

    const stopWords = new Set(["a","an","the","to","for","and","or","of","in","on","at","is","are","we","i","this","that","with","as","by","from","our","my","its","am","be","but","so","do","it","if","some","any","all","first","couple","few","just","also","then","than","well","good","next","into","onto"]);
    const words = stripped.replace(/[^\w\s]/g, " ").split(/\s+/).filter(w => w.length > 2 && !stopWords.has(w.toLowerCase()));
    return words.slice(0, 5).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }

  if (!client) {
    const lowerGoal = input.goal.toLowerCase();
    const isRobotics = lowerGoal.includes("robot") || lowerGoal.includes("training data") || lowerGoal.includes("ml") || lowerGoal.includes("model");
    const isQPCR = lowerGoal.includes("qpcr") || lowerGoal.includes("pcr") || lowerGoal.includes("primer");
    const isFlow = lowerGoal.includes("flow") || lowerGoal.includes("cytometry");
    const isDataAnalysis = lowerGoal.includes("analyz") || lowerGoal.includes("analysis") || lowerGoal.includes("dataset");

    const experimentType = isRobotics
      ? "Robotics / ML"
      : isQPCR
        ? "qPCR"
        : isFlow
          ? "Flow cytometry"
          : isDataAnalysis
            ? "Data analysis"
            : "Research project";

    const activityLabel = isRobotics ? "run" : isDataAnalysis ? "analysis" : "experiment";

    const sections = isRobotics || isDataAnalysis
      ? [
          { id: "objective", title: "Project objective", sectionType: "objective" as const, summary: input.goal, items: [input.success] },
          { id: "corpus", title: "Data corpus", sectionType: "corpus" as const, summary: "Manage and track datasets used in this project.", items: [input.systemSample, input.constraints].filter(Boolean) },
          { id: "analysis", title: "Analysis workspace", sectionType: "analysis" as const, summary: "Run AI analysis across your datasets and review findings.", items: ["Quality assessment", "Statistical summary", "Outlier detection"] },
          { id: "results", title: "Results", sectionType: "results" as const, summary: "Key findings and outcomes from each analysis pass.", items: [] },
        ]
      : isQPCR
        ? [
            { id: "objective", title: "Project objective", sectionType: "objective" as const, summary: input.goal, items: [input.success] },
            { id: "protocol", title: "Protocol & primer design", sectionType: "protocol" as const, summary: "Track primer sets, cycling conditions, and protocol versions.", items: ["Primary targets", "Reference genes", "Cycling conditions"] },
            { id: "runs", title: "Run log", sectionType: "data-log" as const, summary: "Timestamped log of each PCR run with conditions and observations.", items: [] },
            { id: "results", title: "Results & troubleshooting", sectionType: "results" as const, summary: "Capture Ct values, melt curves, and failed run diagnoses.", items: [] },
          ]
        : [
            { id: "objective", title: "Project objective", sectionType: "objective" as const, summary: input.goal, items: [input.success] },
            { id: "protocol", title: "Protocol", sectionType: "protocol" as const, summary: "Methods, reagents, and conditions for this project.", items: [input.systemSample, input.constraints].filter(Boolean) },
            { id: "experiments", title: "Experiment log", sectionType: "data-log" as const, summary: "Chronological record of each experiment run.", items: [] },
            { id: "results", title: "Results & analysis", sectionType: "results" as const, summary: "Observations, quantification, and interpretation.", items: [] },
          ];

    return {
      project: {
        name: inferProjectName(input.goal, input.systemSample),
        objective: input.goal,
        experimentType,
        activityLabel,
        stage: input.stage,
        successDefinition: input.success,
        constraints: input.constraints.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
        priorAttempts: input.priorAttempts.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
        sections,
        nextSteps: [
          "Review and edit the generated sections before starting work.",
          `Log your first ${activityLabel} to begin tracking progress.`,
          "Use the AI assistant to analyze results as they come in."
        ]
      }
    };
  }

  const response = await client.responses.create({
    model: env.openAiModel,
    input: [
      {
        role: "system",
        content: [
          {
            type: "input_text",
            text: `You are Labframe's project generator for research teams. Turn the intake into a structured project workspace.

${input.workspaceContext ? `Lab context:\n${input.workspaceContext}\n` : ""}

Reply as strict JSON with a top-level key "project". The project object must include:
- name: auto-generated project title derived from the lab context and intake answers — specific, descriptive, 3-7 words (e.g. "GAPDH qPCR Primer Optimization", "Robotics Arm Training Data QA", "CD4 T-cell Activation Flow Panel"). Do NOT ask the user — generate it from context.
- objective, experimentType, stage, successDefinition, constraints (array), priorAttempts (array), nextSteps (array)
- activityLabel: one of "run", "experiment", "trial", "session", "test" — pick what fits this lab's terminology based on their domain
- sections: array of 3-5 section objects, each with id, title, summary, items (array of strings), and sectionType

${SECTION_TYPES_DESC}

Choose section types that match this lab's actual workflow. For data-heavy projects (robotics, ML, genomics), include corpus and analysis. For wet-lab biology, include protocol and data-log. Always include objective. The experiment-log / data-log section is especially important — it's where users log individual runs with data and AI analysis.`
          }
        ]
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: JSON.stringify(input, null, 2)
          }
        ]
      }
    ]
  });

  try {
    return JSON.parse(response.output_text) as ProjectGenerationResult;
  } catch {
    return {
      project: {
        name: inferProjectName(input.goal, input.systemSample),
        objective: input.goal,
        experimentType: "Research project",
        activityLabel: "experiment",
        stage: input.stage,
        successDefinition: input.success,
        constraints: input.constraints.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
        priorAttempts: input.priorAttempts.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
        sections: [
          { id: "objective", title: "Project objective", sectionType: "objective" as const, summary: input.goal, items: [input.success] },
          { id: "protocol", title: "Protocol", sectionType: "protocol" as const, summary: input.systemSample, items: [input.constraints].filter(Boolean) },
          { id: "log", title: "Experiment log", sectionType: "data-log" as const, summary: "Track each experiment chronologically.", items: [] },
          { id: "results", title: "Results", sectionType: "results" as const, summary: "Outcomes, findings, and interpretation.", items: [] },
        ],
        nextSteps: [
          "Review the generated structure.",
          "Log your first experiment to begin tracking progress.",
          "Use the AI assistant to analyze results as they come in."
        ]
      }
    };
  }
}

export async function generateCrossRunAnalysis(input: {
  runs: RunRecord[];
  question: string;
}): Promise<{ summary: string; recommendations: string[]; model: string }> {
  const client = createClient();

  if (!client) {
    return {
      summary: `Comparing ${input.runs.length} runs across ${[...new Set(input.runs.map((r) => r.experimentType))].join(", ")}. Key differences visible in parameters and artifact counts. ${input.question ? `You asked: ${input.question}` : ""}`,
      recommendations: [
        "Align parameter schemas across runs before deeper comparison.",
        "Tag runs consistently so future filters surface the right cohort.",
        "Promote diverging parameters into the experiment template."
      ],
      model: "heuristic-fallback"
    };
  }

  const runSummaries = input.runs.map((run, idx) => ({
    index: idx + 1,
    id: run.id,
    title: run.title,
    experimentName: run.experimentName,
    experimentType: run.experimentType,
    createdAt: run.createdAt,
    instrumentName: run.instrumentName,
    notes: run.notes,
    tags: run.tags,
    params: run.params,
    results: run.results,
    artifactCount: run.artifacts.length,
    artifacts: run.artifacts.map((a) => ({ label: a.label, kind: a.kind, path: a.path, sizeBytes: (a as { sizeBytes?: number }).sizeBytes }))
  }));

  const response = await client.responses.create({
    model: env.openAiModel,
    input: [
      {
        role: "system",
        content: [
          {
            type: "input_text",
            text: "You are Labframe's cross-run comparison engine. You are given multiple experiment runs and a comparison question. Identify what changed between the runs — parameters, results, artifacts, instruments, notes. Be specific about numerical differences. Return strict JSON with keys summary (3-5 sentences covering what changed and what it means) and recommendations (array of 3-5 actionable next steps based on the differences)."
          }
        ]
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: JSON.stringify({ question: input.question, runs: runSummaries }, null, 2)
          }
        ]
      }
    ]
  });

  try {
    const parsed = JSON.parse(response.output_text) as { summary: string; recommendations: string[] };
    return { summary: parsed.summary, recommendations: parsed.recommendations, model: env.openAiModel };
  } catch {
    return {
      summary: response.output_text,
      recommendations: [
        "Review parameter divergence between the selected runs.",
        "Check if instrument differences explain the result delta.",
        "Store a written comparison note so the team inherits the context."
      ],
      model: env.openAiModel
    };
  }
}

export async function generateSessionMessage(input: {
  projectContext: string;
  transcript: Array<{ role: "assistant" | "user"; content: string }>;
  userMessage: string;
}): Promise<string> {
  const client = createClient();

  if (!client) {
    return `Got it. Based on the project context, here's my take: ${input.userMessage.length > 60 ? "that's a nuanced question worth unpacking in detail once you connect an AI key." : "I'd look at the controls first and compare against your baseline run."}`;
  }

  const response = await client.chat.completions.create({
    model: env.openAiModel,
    messages: [
      {
        role: "system",
        content: `You are an AI lab copilot embedded inside a research project workspace. You have full context on the project including its sections, goals, and all logged experiment runs. When the user asks about specific runs or experiments, refer to them by name and ID from the context. Be concise and practical — this is a working session, not a lecture. Use markdown sparingly.\n\nProject context:\n${input.projectContext}`,
      },
      ...input.transcript.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: input.userMessage },
    ],
  });

  return response.choices[0]?.message?.content ?? "";
}

export async function generateRunAnalysis(input: {
  run: RunRecord;
  question: string;
}): Promise<{ summary: string; recommendations: string[]; model: string }> {
  const client = createClient();

  if (!client) {
    return {
      summary: `This ${input.run.experimentType} run contains ${input.run.artifacts.length} artifact(s), ${Object.keys(input.run.params).length} parameter field(s), and ${Object.keys(input.run.results).length} stored result field(s). ${input.question ? `You asked: ${input.question}` : "Use a focused question to get a deeper summary."}`,
      recommendations: [
        "Attach a comparison run to identify drift or regression.",
        "Promote the important parameters into an experiment template.",
        "Store a written takeaway so future runs inherit the same context."
      ],
      model: "heuristic-fallback"
    };
  }

  const response = await client.responses.create({
    model: env.openAiModel,
    input: [
      {
        role: "system",
        content: [
          {
            type: "input_text",
            text:
              "You are Labframe's scientific analysis copilot. Produce a concise structured JSON object with keys summary and recommendations. The summary should be 2-4 sentences. Recommendations should be an array of 3 short, actionable next steps."
          }
        ]
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: JSON.stringify(
              {
                question: input.question,
                run: {
                  id: input.run.id,
                  title: input.run.title,
                  experimentName: input.run.experimentName,
                  experimentType: input.run.experimentType,
                  notes: input.run.notes,
                  tags: input.run.tags,
                  params: input.run.params,
                  results: input.run.results,
                  artifacts: input.run.artifacts.map((artifact) => ({
                    label: artifact.label,
                    kind: artifact.kind,
                    path: artifact.path
                  }))
                }
              },
              null,
              2
            )
          }
        ]
      }
    ]
  });

  try {
    const parsed = JSON.parse(response.output_text) as {
      summary: string;
      recommendations: string[];
    };
    return {
      summary: parsed.summary,
      recommendations: parsed.recommendations,
      model: env.openAiModel
    };
  } catch {
    return {
      summary: response.output_text,
      recommendations: [
        "Capture a comparison run with the same template.",
        "Attach more context on the instrument setup.",
        "Save the analysis into the run history for the team."
      ],
      model: env.openAiModel
    };
  }
}

export async function analyzeExperimentRun(input: {
  projectName: string;
  activityLabel: string;
  runTitle: string;
  description: string;
  fileNames: string[];
  fileSizes: number[];
  workspaceContext?: string;
}): Promise<{ analysis: string; model: string }> {
  const client = createClient();

  if (!client) {
    return {
      analysis: `Analysis of "${input.runTitle}": Based on the ${input.activityLabel} description and ${input.fileNames.length} attached file(s), the data appears relevant to the project goals. Review the attached files for quantitative patterns and compare against protocol expectations.`,
      model: "heuristic-fallback",
    };
  }

  const fileInfo = input.fileNames.map((name, i) => {
    const size = input.fileSizes[i] ?? 0;
    const mb = (size / 1024 / 1024).toFixed(1);
    return `${name} (${mb} MB)`;
  });

  const response = await client.responses.create({
    model: env.openAiModel,
    input: [
      {
        role: "system",
        content: [{ type: "input_text", text: `You are an AI research analyst. Analyze this ${input.activityLabel} entry and provide a concise scientific analysis. Be specific and actionable. Reply in plain text (2-4 paragraphs).${input.workspaceContext ? `\n\nLab context: ${input.workspaceContext}` : ""}` }],
      },
      {
        role: "user",
        content: [{ type: "input_text", text: JSON.stringify({ project: input.projectName, activityLabel: input.activityLabel, runTitle: input.runTitle, description: input.description, attachedFiles: fileInfo }, null, 2) }],
      },
    ],
  });

  return { analysis: response.output_text, model: env.openAiModel };
}

export async function generateProjectSummary(input: {
  projectName: string;
  activityLabel: string;
  runs: Array<{ title: string; description: string; status: string; ai_analysis?: string | null; created_at: string }>;
  workspaceContext?: string;
}): Promise<{ summary: string; model: string }> {
  const client = createClient();

  if (!client) {
    const completed = input.runs.filter(r => r.status === "complete").length;
    return {
      summary: `This project has logged ${input.runs.length} ${input.activityLabel}(s), ${completed} complete. Review individual entries for detailed observations and AI analysis.`,
      model: "heuristic-fallback",
    };
  }

  const response = await client.responses.create({
    model: env.openAiModel,
    input: [
      {
        role: "system",
        content: [{ type: "input_text", text: `You are an AI research summarizer. Synthesize all the ${input.activityLabel}s in this project into a coherent summary: what was learned, key patterns, unresolved questions, and recommended next steps. Reply in plain text (3-5 paragraphs).${input.workspaceContext ? `\n\nLab context: ${input.workspaceContext}` : ""}` }],
      },
      {
        role: "user",
        content: [{ type: "input_text", text: JSON.stringify({ project: input.projectName, runs: input.runs }, null, 2) }],
      },
    ],
  });

  return { summary: response.output_text, model: env.openAiModel };
}
