import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { createId, slugify } from "@/lib/labframe/helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type IngestPayload = {
  type: "run.created" | "run.updated" | "connector.event";
  workspaceId?: string;
  payload: Record<string, unknown>;
};

async function ensureExperiment(input: {
  workspaceId: string;
  experimentType: string;
}) {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    return null;
  }

  const slug = slugify(input.experimentType);
  const { data: existing } = await admin
    .from("experiments")
    .select("*")
    .eq("workspace_id", input.workspaceId)
    .eq("slug", slug)
    .maybeSingle();

  if (existing) {
    return existing;
  }

  const { data } = await admin
    .from("experiments")
    .insert({
      id: createId("experiment"),
      workspace_id: input.workspaceId,
      name: input.experimentType,
      slug,
      experiment_type: input.experimentType,
      status: "active",
      description: "Auto-created from Python ingest bridge.",
      protocol_summary:
        "Created automatically when the Python ingestion service mirrored a run into the product layer."
    })
    .select("*")
    .single();

  return data;
}

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  const expected = env.internalServiceSecret;

  if (expected && authHeader !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json()) as IngestPayload;
  const workspaceId = body.workspaceId ?? env.defaultWorkspaceId;
  const admin = createSupabaseAdminClient();

  if (!admin || !workspaceId) {
    return NextResponse.json({
      accepted: true,
      mode: "mock",
      reason: "Supabase admin config or default workspace is missing."
    });
  }

  if (body.type === "connector.event") {
    await admin.from("run_events").insert({
      id: createId("event"),
      workspace_id: workspaceId,
      connector_id: typeof body.payload.connectorId === "string" ? body.payload.connectorId : null,
      event_type: "connector.event",
      payload: body.payload
    });
    return NextResponse.json({ accepted: true });
  }

  const experimentType =
    typeof body.payload.experiment_type === "string"
      ? body.payload.experiment_type
      : "legacy_run";
  const experiment = await ensureExperiment({
    workspaceId,
    experimentType
  });

  await admin.from("runs").upsert(
    {
      id:
        typeof body.payload.run_id === "string"
          ? body.payload.run_id
          : createId("run"),
      workspace_id: workspaceId,
      experiment_id: experiment?.id,
      experiment_type: experimentType,
      title: `${experimentType} run`,
      source: "live",
      status: body.type === "run.created" ? "running" : "completed",
      notes:
        typeof body.payload.notes === "string" ? body.payload.notes : "",
      params:
        body.payload.params && typeof body.payload.params === "object"
          ? body.payload.params
          : {},
      tags: Array.isArray(body.payload.tags) ? body.payload.tags : [],
      results:
        body.payload.results && typeof body.payload.results === "object"
          ? body.payload.results
          : {},
      parent_run_id:
        typeof body.payload.parent_run_id === "string"
          ? body.payload.parent_run_id
          : null,
      comparison_group_id:
        typeof body.payload.comparison_group_id === "string"
          ? body.payload.comparison_group_id
          : null,
      project_id:
        typeof body.payload.project_id === "string"
          ? body.payload.project_id
          : null
    },
    { onConflict: "id" }
  );

  await admin.from("run_events").insert({
    id: createId("event"),
    workspace_id: workspaceId,
    event_type: body.type,
    payload: body.payload
  });

  return NextResponse.json({ accepted: true });
}
