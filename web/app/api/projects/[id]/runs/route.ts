import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: runs, error } = await admin
    .from("experiment_runs")
    .select("id, title, description, status, ai_analysis, ai_analysis_status, metrics, created_at, updated_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "Failed to load runs." }, { status: 500 });

  // Load file counts per run
  const runIds = (runs ?? []).map(r => r.id as string);
  let fileCounts: Record<string, number> = {};
  if (runIds.length > 0) {
    const { data: files } = await admin
      .from("run_files")
      .select("run_id")
      .in("run_id", runIds);
    fileCounts = (files ?? []).reduce((acc: Record<string, number>, f) => {
      acc[f.run_id as string] = (acc[f.run_id as string] ?? 0) + 1;
      return acc;
    }, {});
  }

  const enriched = (runs ?? []).map(r => ({ ...r, fileCount: fileCounts[r.id as string] ?? 0 }));
  return NextResponse.json({ runs: enriched });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const body = (await request.json()) as {
    workspaceId: string;
    title?: string;
    description?: string;
    status?: string;
    protocolSnapshot?: Record<string, unknown>;
  };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: run, error } = await admin
    .from("experiment_runs")
    .insert({
      project_id: projectId,
      workspace_id: body.workspaceId,
      title: body.title ?? "New run",
      description: body.description ?? "",
      status: body.status ?? "draft",
      protocol_snapshot: body.protocolSnapshot ?? {},
      created_by: user.id,
    })
    .select("id")
    .single();

  if (error || !run) return NextResponse.json({ error: "Failed to create run." }, { status: 500 });

  return NextResponse.json({ runId: run.id });
}
