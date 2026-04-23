import { after } from "next/server";
import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runAgentTick } from "@/lib/labframe/agent";
import { runOnboardingTick } from "@/lib/labframe/onboarding";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; sessionId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { sessionId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const body = (await request.json()) as { message?: string };
  const message = body.message?.trim();
  if (!message) return NextResponse.json({ error: "message is required." }, { status: 400 });

  const { data: session } = await admin
    .from("agent_sessions")
    .select("id, status, config, iteration_count, max_iterations, is_master")
    .eq("id", sessionId)
    .single<{
      id: string;
      status: string;
      config: Record<string, unknown>;
      iteration_count: number;
      max_iterations: number;
      is_master: boolean | null;
    }>();
  if (!session) return NextResponse.json({ error: "Session not found." }, { status: 404 });

  // Append a user_message step to the session
  const { data: lastStep } = await admin
    .from("agent_steps")
    .select("step_number")
    .eq("session_id", sessionId)
    .order("step_number", { ascending: false })
    .limit(1)
    .maybeSingle<{ step_number: number }>();

  const nextStep = (lastStep?.step_number ?? 0) + 1;

  await admin.from("agent_steps").insert({
    session_id: sessionId,
    step_number: nextStep,
    type: "user_message",
    title: "Researcher message",
    content: message,
    tool_input: null,
    approval_status: "auto",
    status: "complete",
  });

  // If the session is currently stopped/idle/error/complete, kick off a new tick
  // with the user's message as direction. If it's already running/awaiting, the
  // agent will read the message on its next natural tick.
  const resumable = ["stopped", "idle", "error", "awaiting_approval", "complete"].includes(session.status);
  const isOnboarding = session.config?.role === "repo_onboarding";
  if (resumable) {
    const updates: Record<string, unknown> = { status: "running" };
    // Resuming a completed, non-master session: give it room to make progress.
    if (session.status === "complete" && !session.is_master) {
      updates.max_iterations = session.max_iterations + 5;
    }
    await admin.from("agent_sessions").update(updates).eq("id", sessionId);
    after(async () => {
      try {
        if (isOnboarding) {
          await runOnboardingTick(sessionId);
        } else {
          await runAgentTick(sessionId);
        }
      } catch (err) {
        const adminBg = createSupabaseAdminClient();
        if (adminBg) {
          await adminBg.from("agent_sessions").update({ status: "error" }).eq("id", sessionId);
        }
        console.error("[agent] tick failed:", err);
      }
    });
  }

  return NextResponse.json({ ok: true });
}
