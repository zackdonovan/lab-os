import { NextResponse } from "next/server";

import { generateProjectSummary } from "@/lib/labframe/ai";
import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const body = (await request.json()) as { workspaceContext?: string };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: project } = await admin
    .from("experiments")
    .select("name, metadata")
    .eq("id", projectId)
    .single();

  const meta = (project?.metadata as { activityLabel?: string } | null) ?? {};

  const { data: runs } = await admin
    .from("experiment_runs")
    .select("title, description, status, ai_analysis, created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  const result = await generateProjectSummary({
    projectName: project?.name ?? "Project",
    activityLabel: meta.activityLabel ?? "experiment",
    runs: (runs ?? []).map(r => ({
      title: r.title as string,
      description: r.description as string,
      status: r.status as string,
      ai_analysis: r.ai_analysis as string | null,
      created_at: r.created_at as string,
    })),
    workspaceContext: body.workspaceContext,
  });

  return NextResponse.json(result);
}
