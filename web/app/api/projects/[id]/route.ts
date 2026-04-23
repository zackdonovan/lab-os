import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ProjectAutonomy } from "@/lib/labframe/types";

const AUTONOMY_VALUES: ProjectAutonomy[] = ["advise", "suggest", "do"];

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id } = await params;
  const body = (await request.json()) as {
    sections?: unknown[];
    name?: string;
    description?: string;
    labTag?: string | null;
    autonomy?: ProjectAutonomy;
    activityLabel?: string;
    intake?: Record<string, string>;
    researchAgendaMd?: string;
  };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: existing } = await admin
    .from("experiments")
    .select("metadata, name")
    .eq("id", id)
    .single();

  const currentMeta = (existing?.metadata as Record<string, unknown>) ?? {};

  const metaUpdates: Record<string, unknown> = {};
  if (body.sections !== undefined) metaUpdates.sections = body.sections;
  if (body.activityLabel !== undefined) metaUpdates.activityLabel = body.activityLabel;
  if (body.intake !== undefined) metaUpdates.intake = body.intake;
  if (body.researchAgendaMd !== undefined) metaUpdates.researchAgendaMd = body.researchAgendaMd;
  if (body.labTag !== undefined) {
    if (body.labTag) metaUpdates.labTag = body.labTag;
    else metaUpdates.labTag = null;
  }
  if (body.autonomy !== undefined) {
    if (!AUTONOMY_VALUES.includes(body.autonomy)) {
      return NextResponse.json({ error: "Invalid autonomy value." }, { status: 400 });
    }
    metaUpdates.autonomy = body.autonomy;
  }

  const updates: Record<string, unknown> = {};
  if (Object.keys(metaUpdates).length > 0) {
    updates.metadata = { ...currentMeta, ...metaUpdates };
  }
  if (body.name) updates.name = body.name;
  if (body.description !== undefined) updates.description = body.description;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ ok: true });
  }

  const { error } = await admin.from("experiments").update(updates).eq("id", id);
  if (error) return NextResponse.json({ error: "Failed to update project." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
