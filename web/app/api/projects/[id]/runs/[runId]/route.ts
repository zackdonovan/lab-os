import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { runId } = await params;
  const body = (await request.json()) as {
    title?: string;
    description?: string;
    status?: string;
    metrics?: Record<string, unknown>;
  };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const updates: Record<string, unknown> = {};
  if (body.title !== undefined) updates.title = body.title;
  if (body.description !== undefined) updates.description = body.description;
  if (body.status !== undefined) updates.status = body.status;
  if (body.metrics !== undefined) updates.metrics = body.metrics;

  const { error } = await admin.from("experiment_runs").update(updates).eq("id", runId);
  if (error) return NextResponse.json({ error: "Failed to update run." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
