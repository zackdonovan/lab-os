import OpenAI from "openai";

import { env, hasOpenAiConfig } from "@/lib/env";
import { getSuggestedIntegrationSlugs } from "@/lib/labframe/integrations";
import type { ProjectRecord } from "@/lib/labframe/types";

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
    suggestedIntegrationSlugs: string[];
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
  const suggestedIntegrationSlugs = getSuggestedIntegrationSlugs({
    workspaceContext: input.workspaceContext,
    experimentType: input.systemSample,
    intakeAnswers: {
      goal: input.goal,
      systemSample: input.systemSample,
      stage: input.stage,
      constraints: input.constraints,
      priorAttempts: input.priorAttempts,
      success: input.success,
    },
  });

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
        suggestedIntegrationSlugs,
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
    const parsed = JSON.parse(response.output_text) as ProjectGenerationResult;
    return {
      project: {
        ...parsed.project,
        suggestedIntegrationSlugs:
          parsed.project.suggestedIntegrationSlugs?.length
            ? parsed.project.suggestedIntegrationSlugs
            : suggestedIntegrationSlugs,
      },
    };
  } catch {
    return {
      project: {
        name: inferProjectName(input.goal, input.systemSample),
        objective: input.goal,
        experimentType: "Research project",
        activityLabel: "experiment",
        suggestedIntegrationSlugs,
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


export async function analyzeExperimentRun(input: {
  projectName: string;
  activityLabel: string;
  runTitle: string;
  description: string;
  fileNames: string[];
  fileSizes: number[];
  metrics?: Record<string, unknown>;
  integrationSlug?: string;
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
        content: [{ type: "input_text", text: `You are an AI research analyst. Analyze this ${input.activityLabel} entry and provide a concise scientific analysis. Be specific and actionable. Reply in plain text (2-4 paragraphs).${input.integrationSlug ? `\n\nTool context: ${input.integrationSlug}` : ""}${input.workspaceContext ? `\n\nLab context: ${input.workspaceContext}` : ""}` }],
      },
      {
        role: "user",
        content: [{ type: "input_text", text: JSON.stringify({ project: input.projectName, activityLabel: input.activityLabel, runTitle: input.runTitle, description: input.description, metrics: input.metrics ?? {}, attachedFiles: fileInfo }, null, 2) }],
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
