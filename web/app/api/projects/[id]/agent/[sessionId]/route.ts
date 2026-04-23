import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; sessionId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { sessionId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: session, error } = await admin
    .from("agent_sessions")
    .select("*")
    .eq("id", sessionId)
    .single();

  if (error || !session) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  const { data: rawSteps } = await admin
    .from("agent_steps")
    .select("*")
    .eq("session_id", sessionId)
    .order("step_number", { ascending: true });

  const steps = (rawSteps ?? []).map(s => ({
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

  return NextResponse.json({ session: { ...session, steps } });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; sessionId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { sessionId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const body = (await request.json()) as { integration?: string };
  if (!body.integration) return NextResponse.json({ error: "integration is required." }, { status: 400 });

  const allowed = ["vercel-sandbox", "modal"];
  if (!allowed.includes(body.integration)) {
    return NextResponse.json({ error: "Invalid integration." }, { status: 400 });
  }

  const { error } = await admin
    .from("agent_sessions")
    .update({ integration: body.integration, updated_at: new Date().toISOString() })
    .eq("id", sessionId);

  if (error) return NextResponse.json({ error: "Failed to update session." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
