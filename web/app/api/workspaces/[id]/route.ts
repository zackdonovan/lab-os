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
  const body = (await request.json()) as { config?: Record<string, string> };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  // Verify user is a member of this workspace
  const { data: membership } = await admin
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  // Fetch current metadata to merge
  const { data: ws } = await admin
    .from("workspaces")
    .select("metadata")
    .eq("id", id)
    .single();

  const currentMeta = (ws?.metadata as Record<string, unknown>) ?? {};

  const { error } = await admin
    .from("workspaces")
    .update({
      metadata: { ...currentMeta, config: body.config ?? {} },
      onboarding_complete: true,
    })
    .eq("id", id);

  if (error) return NextResponse.json({ error: "Failed to update workspace." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
