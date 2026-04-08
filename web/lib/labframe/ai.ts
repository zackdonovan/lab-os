import OpenAI from "openai";

import { env, hasOpenAiConfig } from "@/lib/env";
import type { RunRecord } from "@/lib/labframe/types";

type OnboardingResult = {
  assistantMessage: string;
  playbook: string[];
  suggestedTemplates: string[];
  suggestedConnectors: string[];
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
        "I’d start by turning your tool stack into three visible workstreams: data intake, experiment operations, and troubleshooting. Tell me which instruments or lab tools matter most, and I’ll draft the first workspace playbook.",
      playbook: [
        "Connect the two most important instruments or data sources first.",
        "Define 2-3 experiment templates with expected outputs and failure signals.",
        "Use Analyze for new uploads and History for comparisons after each run."
      ],
      suggestedTemplates: [
        "Voltage stability check",
        "Instrument validation run",
        "Troubleshooting trial"
      ],
      suggestedConnectors: [
        "MQTT telemetry bridge",
        "CSV / JSON artifact upload",
        "Manual protocol notes"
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
              "You are Labframe's onboarding concierge. Convert the user's onboarding responses into a short assistant reply plus a practical playbook, suggested experiment templates, and suggested connectors. Reply as strict JSON with keys assistantMessage, playbook, suggestedTemplates, suggestedConnectors."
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
        "Translate the current tool stack into named connectors.",
        "Define experiment templates before inviting the broader team.",
        "Start with one upload workflow and one live workflow."
      ],
      suggestedTemplates: ["Baseline run", "Troubleshooting run"],
      suggestedConnectors: ["MQTT telemetry bridge", "Artifact upload"]
    };
  }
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
