import { NextResponse } from "next/server";

import { analyzeExperimentRun } from "@/lib/labframe/ai";
import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId, runId } = await params;
  const body = (await request.json()) as { workspaceContext?: string };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  // Load run + files
  const { data: run } = await admin
    .from("experiment_runs")
    .select("title, description, status, metrics, integration_slug")
    .eq("id", runId)
    .single();

  if (!run) return NextResponse.json({ error: "Run not found." }, { status: 404 });

  const { data: files } = await admin
    .from("run_files")
    .select("filename, file_size")
    .eq("run_id", runId);

  // Load project name + activityLabel
  const { data: project } = await admin
    .from("experiments")
    .select("name, metadata")
    .eq("id", projectId)
    .single();

  const meta = (project?.metadata as { activityLabel?: string } | null) ?? {};

  // Mark as pending
  await admin.from("experiment_runs").update({ ai_analysis_status: "pending" }).eq("id", runId);

  const { analysis } = await analyzeExperimentRun({
    projectName: project?.name ?? "Project",
    activityLabel: meta.activityLabel ?? "experiment",
    runTitle: run.title as string,
    description: run.description as string,
    fileNames: (files ?? []).map(f => f.filename as string),
    fileSizes: (files ?? []).map(f => (f.file_size as number) ?? 0),
    metrics: (run.metrics as Record<string, unknown>) ?? {},
    integrationSlug: (run.integration_slug as string | null) ?? undefined,
    workspaceContext: body.workspaceContext,
  });

  await admin.from("experiment_runs").update({
    ai_analysis: analysis,
    ai_analysis_status: "complete",
  }).eq("id", runId);

  return NextResponse.json({ analysis });
}
