import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; orchId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { orchId } = await params;
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data, error } = await db
    .from("orchestrator_sessions")
    .select("*")
    .eq("id", orchId)
    .single();

  if (error || !data) return NextResponse.json({ error: "Not found." }, { status: 404 });

  return NextResponse.json({ orchestrator: data });
}
