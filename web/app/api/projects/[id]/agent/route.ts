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

  const { data: sessions, error } = await admin
    .from("agent_sessions")
    .select("id, title, goal, status, integration, iteration_count, max_iterations, created_at, updated_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) return NextResponse.json({ error: "Failed to load sessions." }, { status: 500 });

  return NextResponse.json({ sessions: sessions ?? [] });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const body = (await request.json()) as {
    goal: string;
    title?: string;
    maxIterations?: number;
    integration?: string;
    contextRunIds?: string[];
  };

  if (!body.goal?.trim()) {
    return NextResponse.json({ error: "goal is required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: session, error } = await admin
    .from("agent_sessions")
    .insert({
      project_id: projectId,
      title: body.title ?? body.goal.slice(0, 80),
      goal: body.goal,
      integration: body.integration ?? "vercel-sandbox",
      context_run_ids: body.contextRunIds ?? [],
      max_iterations: body.maxIterations ?? 5,
      status: "idle",
    })
    .select("id")
    .single();

  if (error || !session) {
    return NextResponse.json({ error: "Failed to create session." }, { status: 500 });
  }

  return NextResponse.json({ sessionId: session.id });
}
