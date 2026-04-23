import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Returns the project's master session, creating one if it doesn't exist yet
// (projects created before the master-session migration).

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  let { data: master } = await admin
    .from("agent_sessions")
    .select("*")
    .eq("project_id", projectId)
    .eq("is_master", true)
    .maybeSingle();

  if (!master) {
    const { data: project } = await admin
      .from("experiments")
      .select("name")
      .eq("id", projectId)
      .single<{ name: string }>();

    const { data: created } = await admin
      .from("agent_sessions")
      .insert({
        project_id: projectId,
        title: `Master — ${project?.name ?? "Project"}`,
        goal: `Ongoing research for ${project?.name ?? "this project"}`,
        integration: "vercel-sandbox",
        context_run_ids: [],
        max_iterations: 999,
        status: "idle",
        is_master: true,
        config: { role: "master" },
      })
      .select("*")
      .single();

    master = created;
  }

  if (!master) {
    return NextResponse.json({ error: "Failed to resolve master session." }, { status: 500 });
  }

  const { data: rawSteps } = await admin
    .from("agent_steps")
    .select("*")
    .eq("session_id", master.id)
    .order("step_number", { ascending: true });

  const steps = (rawSteps ?? []).map((s) => ({
    id: s.id,
    sessionId: s.session_id,
    stepNumber: s.step_number,
    type: s.type,
    title: s.title ?? null,
    content: s.content ?? null,
    toolInput: s.tool_input ?? null,
    sandboxResult: s.sandbox_result ?? null,
    approvalStatus: s.approval_status,
    approvedContent: s.approved_content ?? null,
    approvedAt: s.approved_at ?? null,
    status: s.status,
    createdAt: s.created_at,
  }));

  return NextResponse.json({ session: { ...master, steps } });
}
