import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string; sessionId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { sessionId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  // Flag any active Modal jobs for cancellation. Poll cron picks this up on its next tick
  // and calls the external /cancel endpoint. In-process Vercel Sandbox execution re-reads
  // session.status at each await point, so it aborts within one tick.
  await admin
    .from("agent_jobs")
    .update({ cancel_requested: true })
    .eq("session_id", sessionId)
    .in("status", ["submitted", "running"]);

  await admin
    .from("agent_sessions")
    .update({ status: "stopped" })
    .eq("id", sessionId);

  return NextResponse.json({ ok: true });
}
