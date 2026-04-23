import { after } from "next/server";
import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runOrchestratorTick } from "@/lib/labframe/orchestrator";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data, error } = await db
    .from("orchestrator_sessions")
    .select("id, title, status, research_agenda, research_questions, synthesis, created_at, updated_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ orchestrators: data ?? [] });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const body = (await request.json()) as { title: string; researchAgenda: string };

  if (!body.researchAgenda?.trim()) {
    return NextResponse.json({ error: "researchAgenda is required." }, { status: 400 });
  }

  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: orch, error } = await db
    .from("orchestrator_sessions")
    .insert({
      project_id: projectId,
      title: body.title ?? body.researchAgenda.slice(0, 80),
      research_agenda: body.researchAgenda,
      status: "planning",
      research_questions: [],
      synthesis: "",
      config: {},
    })
    .select("id")
    .single();

  if (error || !orch) return NextResponse.json({ error: error?.message ?? "Insert failed." }, { status: 500 });

  after(async () => {
    try {
      await runOrchestratorTick(orch.id as string);
    } catch (err) {
      console.error("[orchestrator] initial tick failed:", err);
    }
  });

  return NextResponse.json({ id: orch.id }, { status: 201 });
}
