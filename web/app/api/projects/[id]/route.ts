import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id } = await params;
  const body = (await request.json()) as { sections?: unknown[]; name?: string; activityLabel?: string; intake?: Record<string, string> };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  // Fetch current metadata to merge
  const { data: existing } = await admin
    .from("experiments")
    .select("metadata, name")
    .eq("id", id)
    .single();

  const currentMeta = (existing?.metadata as Record<string, unknown>) ?? {};

  const updates: Record<string, unknown> = {};
  if (body.sections !== undefined || body.activityLabel !== undefined || body.intake !== undefined) {
    updates.metadata = {
      ...currentMeta,
      ...(body.sections !== undefined ? { sections: body.sections } : {}),
      ...(body.activityLabel !== undefined ? { activityLabel: body.activityLabel } : {}),
      ...(body.intake !== undefined ? { intake: body.intake } : {}),
    };
  }
  if (body.name) updates.name = body.name;

  const { error } = await admin.from("experiments").update(updates).eq("id", id);

  if (error) return NextResponse.json({ error: "Failed to update project." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
