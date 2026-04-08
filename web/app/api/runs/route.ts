import { NextResponse } from "next/server";

import { getWorkspaceSnapshot } from "@/lib/labframe/data";
import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createId, safeJsonParse } from "@/lib/labframe/helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

async function uploadArtifacts(input: {
  workspaceId: string;
  runId: string;
  files: File[];
}) {
  const admin = createSupabaseAdminClient();
  if (!admin || input.files.length === 0) {
    return [];
  }

  const rows: Array<Record<string, unknown>> = [];

  for (const file of input.files) {
    const objectPath = `${input.workspaceId}/runs/${input.runId}/raw/${file.name}`;
    const buffer = await file.arrayBuffer();

    const { error } = await admin.storage
      .from("labframe-artifacts")
      .upload(objectPath, buffer, {
        upsert: true,
        contentType: file.type || "application/octet-stream"
      });

    if (error) {
      throw error;
    }

    rows.push({
      id: createId("artifact"),
      workspace_id: input.workspaceId,
      run_id: input.runId,
      kind: "raw",
      label: file.name,
      storage_bucket: "labframe-artifacts",
      storage_path: objectPath,
      size_bytes: file.size,
      metadata: {
        contentType: file.type
      }
    });
  }

  return rows;
}

export async function GET() {
  const snapshot = await getWorkspaceSnapshot();
  return NextResponse.json({
    runs: snapshot.runs
  });
}

export async function POST(request: Request) {
  const formData = await request.formData();
  const workspaceId = String(formData.get("workspaceId") ?? "");
  const experimentId = String(formData.get("experimentId") ?? "");
  const title = String(formData.get("title") ?? "New run");
  const source = String(formData.get("source") ?? "upload");
  const notes = String(formData.get("notes") ?? "");
  const params = safeJsonParse<Record<string, unknown>>(
    String(formData.get("params") ?? "{}"),
    {}
  );
  const tags = safeJsonParse<string[]>(
    String(formData.get("tags") ?? "[]"),
    []
  );
  const files = formData
    .getAll("files")
    .filter((item): item is File => item instanceof File && item.size > 0);

  const runId = createId("run");
  const admin = createSupabaseAdminClient();
  const user = await getAuthenticatedUser();

  const snapshot = await getWorkspaceSnapshot();
  const experiment =
    snapshot.experiments.find((item) => item.id === experimentId) ??
    snapshot.experiments[0];

  const runPayload = {
    id: runId,
    workspace_id: workspaceId || snapshot.workspace.id,
    experiment_id: experiment?.id ?? "",
    experiment_type: experiment?.experimentType ?? "general",
    source,
    status: source === "live" ? "running" : "completed",
    title,
    notes,
    params,
    tags,
    created_by: user?.id ?? null,
    owner_name: user?.email ?? "Demo uploader"
  };

  if (!admin || !user) {
    return NextResponse.json({
      run: {
        id: runId,
        workspaceId: runPayload.workspace_id,
        experimentId: experiment?.id ?? "",
        experimentName: experiment?.name ?? "Experiment",
        experimentType: experiment?.experimentType ?? "general",
        status: runPayload.status,
        source,
        title,
        createdAt: new Date().toISOString(),
        notes,
        tags,
        params,
        results: {},
        artifacts: files.map((file) => ({
          id: createId("artifact"),
          runId,
          label: file.name,
          kind: "raw",
          path: file.name
        })),
        analysesCount: 0
      }
    });
  }

  const { error: runError } = await admin.from("runs").insert(runPayload);
  if (runError) {
    return NextResponse.json({ error: runError.message }, { status: 400 });
  }

  const artifactRows = await uploadArtifacts({
    workspaceId: runPayload.workspace_id,
    runId,
    files
  });

  if (artifactRows.length > 0) {
    const { error: artifactError } = await admin
      .from("run_artifacts")
      .insert(artifactRows);
    if (artifactError) {
      return NextResponse.json({ error: artifactError.message }, { status: 400 });
    }
  }

  const { data } = await admin
    .from("runs")
    .select("*, experiment:experiments(name), run_artifacts(*)")
    .eq("id", runId)
    .single();

  return NextResponse.json({ run: data });
}
