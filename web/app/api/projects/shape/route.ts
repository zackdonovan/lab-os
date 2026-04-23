import { NextResponse } from "next/server";
import OpenAI from "openai";

import { env, hasOpenAiConfig } from "@/lib/env";
import { getAuthenticatedUser } from "@/lib/labframe/auth";

// Conversational project creation: the user describes what they're working on
// in free text (optionally multi-turn), and the model shapes it into a concrete
// project spec — name, lab, domain, initial sections, integrations to suggest.
// The client previews the shape and confirms; confirmation hits /api/projects.

export const maxDuration = 60;

type ShapeRequest = {
  transcript: Array<{ role: "assistant" | "user"; content: string }>;
};

type ShapedProject = {
  name: string;
  description: string;
  labTag: string | null;
  experimentType:
    | "general"
    | "wet-lab"
    | "ml-research"
    | "robotics"
    | "analytical-chem"
    | "microscopy";
  autonomy: "advise" | "suggest" | "do";
  sections: Array<{
    title: string;
    summary: string;
    sectionType:
      | "objective"
      | "data-log"
      | "analysis"
      | "protocol"
      | "corpus"
      | "results"
      | "notes"
      | "timeline"
      | "literature"
      | "integration";
    items: string[];
  }>;
  suggestedIntegrations: string[]; // catalog slugs
  nextQuestion: string | null;
  confidence: "low" | "medium" | "high";
};

const SYSTEM_PROMPT = `You are Labframe's project-shaping agent. The researcher has just started a new project and is describing what they want to work on. Your job: read their messages and extract a concrete project shape.

Output strict JSON with this schema:
{
  "name": "Short descriptive project name (3-8 words).",
  "description": "One-paragraph summary of the project.",
  "labTag": "Lab / group name if the researcher mentioned one, else null.",
  "experimentType": "general | wet-lab | ml-research | robotics | analytical-chem | microscopy",
  "autonomy": "advise | suggest | do — infer from how hands-on they want the AI. Default to 'suggest'.",
  "sections": [
    { "title": "...", "summary": "...", "sectionType": "one of: objective, data-log, analysis, protocol, corpus, results, notes, timeline, literature, integration", "items": ["..."] }
  ],
  "suggestedIntegrations": ["slug1", "slug2"],
  "nextQuestion": "If confidence is low and one more question would meaningfully improve the shape, ask it here; else null.",
  "confidence": "low | medium | high"
}

Rules:
- Prefer 4-6 sections that fit the domain. Don't invent sections that don't have real content to hold.
- suggestedIntegrations values MUST be one of: mqtt-instrument-bridge, generic-rest-ingest, scpi-bench-instruments, ni-daq, labjack, google-drive, onedrive-sharepoint, dropbox-box, s3-gcs-archive, benchling, notion-lab-notes, airtable-coda, confluence, slack, microsoft-teams, email-notifications, webhooks, benchling-lims, labguru-elabnext-scinote, labarchives-quartzy, jupyterhub, hex-deepnote-databricks, snowflake-bigquery-postgres-redshift, omero, imagej-fiji, confocal-export-watcher, fcs-ingestion, flowjo, cytoflex-export-watcher, qpcr-export-watcher, quantstudio-biorad, opentrons, hamilton-tecan, ros-bag-intake, barcode-sample-tracking, freezer-inventory, audit-log-export. Match to what the user mentioned.
- If the user hasn't given enough detail (less than 2 concrete facts about the work), set confidence to "low" and provide a nextQuestion.
- If confidence is "medium" or "high", set nextQuestion to null.
- Never ask more than one question at a time. After 2 turns of user input, commit to confidence "medium" or "high" and do not ask another question.`;

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const body = (await request.json()) as ShapeRequest;
  if (!body.transcript || body.transcript.length === 0) {
    return NextResponse.json({ error: "transcript is required." }, { status: 400 });
  }

  if (!hasOpenAiConfig()) {
    return NextResponse.json({ error: "LLM not configured." }, { status: 503 });
  }

  const openai = new OpenAI({ apiKey: env.openAiKey });

  const userTurnCount = body.transcript.filter((t) => t.role === "user").length;
  const mustCommit = userTurnCount >= 2;

  const messages: OpenAI.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...body.transcript.map((t) => ({ role: t.role, content: t.content } as const)),
    ...(mustCommit
      ? [{
          role: "system" as const,
          content: "The user has answered twice. Commit to a final shape now — set nextQuestion to null and confidence to 'medium' or 'high'.",
        }]
      : []),
  ];

  try {
    const response = await openai.chat.completions.create({
      model: env.openAiModel,
      messages,
      response_format: { type: "json_object" },
    });

    const raw = response.choices[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(raw) as Partial<ShapedProject>;

    // Defensive defaults.
    const shape: ShapedProject = {
      name: parsed.name?.trim() || "Untitled project",
      description: parsed.description ?? "",
      labTag: parsed.labTag ?? null,
      experimentType: parsed.experimentType ?? "general",
      autonomy: parsed.autonomy ?? "suggest",
      sections: parsed.sections ?? [],
      suggestedIntegrations: parsed.suggestedIntegrations ?? [],
      nextQuestion: mustCommit ? null : parsed.nextQuestion ?? null,
      confidence: parsed.confidence ?? "medium",
    };

    return NextResponse.json({ shape });
  } catch (err) {
    console.error("[projects/shape] LLM failed:", err);
    return NextResponse.json({ error: "Failed to shape project." }, { status: 500 });
  }
}
