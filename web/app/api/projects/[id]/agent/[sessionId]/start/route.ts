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

  const { data: session, error } = await admin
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

  if (error || !session) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  // Parse optional direction from body (for resuming with new instructions)
  let direction: string | null = null;
  try {
    const body = await request.json() as { direction?: string };
    if (typeof body.direction === "string" && body.direction.trim()) {
      direction = body.direction.trim();
    }
  } catch { /* no body — that's fine */ }

  // Completed sessions can be re-directed. Require a new direction so the agent
  // knows what to do next and bump the iteration cap so it has room to work.
  const isCompleted = session.status === "complete";
  if (isCompleted && !direction) {
    return NextResponse.json(
      { error: "Session is complete. Provide a new direction to resume." },
      { status: 400 }
    );
  }

  // If a direction was provided, insert it as a user_message step
  if (direction) {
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
      title: "Researcher direction",
      content: direction,
      tool_input: null,
      approval_status: "auto",
      status: "complete",
    });
  }

  const updates: Record<string, unknown> = { status: "running" };
  if (isCompleted && !session.is_master) {
    // Non-master sessions have tight iteration caps. Give them 5 more to make
    // progress on the new direction.
    updates.max_iterations = session.max_iterations + 5;
  }

  await admin
    .from("agent_sessions")
    .update(updates)
    .eq("id", sessionId);

  const isOnboarding = session.config?.role === "repo_onboarding";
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
        await adminBg
          .from("agent_sessions")
          .update({ status: "error" })
          .eq("id", sessionId);
      }
      console.error("[agent] tick failed:", err);
    }
  });

  return NextResponse.json({ ok: true });
}
