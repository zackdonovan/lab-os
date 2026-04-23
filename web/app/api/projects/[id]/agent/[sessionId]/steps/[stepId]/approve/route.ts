import { after } from "next/server";
import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runAgentTick } from "@/lib/labframe/agent";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; sessionId: string; stepId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { sessionId, stepId } = await params;
  const body = (await request.json()) as { editedContent?: string; skip?: boolean };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  // Approve or skip the step
  const approvalStatus = body.skip ? "skipped" : body.editedContent ? "edited" : "approved";
  const { error: stepErr } = await admin
    .from("agent_steps")
    .update({
      approval_status: approvalStatus,
      approved_content: body.editedContent ?? null,
      approved_at: new Date().toISOString(),
    })
    .eq("id", stepId)
    .eq("session_id", sessionId);

  if (stepErr) {
    return NextResponse.json({ error: "Failed to approve step." }, { status: 500 });
  }

  // Resume the session
  await admin
    .from("agent_sessions")
    .update({ status: "running" })
    .eq("id", sessionId);

  // Continue the agent loop in the background
  after(async () => {
    try {
      await runAgentTick(sessionId);
    } catch (err) {
      const adminBg = createSupabaseAdminClient();
      if (adminBg) {
        await adminBg
          .from("agent_sessions")
          .update({ status: "error" })
          .eq("id", sessionId);
      }
      console.error("[agent] tick failed after approval:", err);
    }
  });

  return NextResponse.json({ ok: true });
}
