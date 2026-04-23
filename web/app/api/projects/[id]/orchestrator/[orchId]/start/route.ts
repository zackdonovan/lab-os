import { after } from "next/server";
import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runOrchestratorTick } from "@/lib/labframe/orchestrator";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string; orchId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { orchId } = await params;
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: orch } = await db
    .from("orchestrator_sessions")
    .select("id, status")
    .eq("id", orchId)
    .single();

  if (!orch) return NextResponse.json({ error: "Not found." }, { status: 404 });

  after(async () => {
    try {
      await runOrchestratorTick(orchId);
    } catch (err) {
      console.error("[orchestrator/start] tick failed:", err);
    }
  });

  return NextResponse.json({ ok: true });
}
