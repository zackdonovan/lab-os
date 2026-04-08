import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const body = (await request.json()) as { token?: string };
  const admin = createSupabaseAdminClient();
  const user = await getAuthenticatedUser();

  if (!body.token) {
    return NextResponse.json({ error: "Invite token required." }, { status: 400 });
  }

  if (!admin || !user) {
    return NextResponse.json({ accepted: true, mode: "mock" });
  }

  const { data: invite, error: inviteError } = await admin
    .from("workspace_invites")
    .select("*")
    .eq("token", body.token)
    .eq("status", "pending")
    .maybeSingle();

  if (inviteError || !invite) {
    return NextResponse.json({ error: "Invite not found." }, { status: 404 });
  }

  if (
    typeof user.email === "string" &&
    invite.email &&
    invite.email.toLowerCase() !== user.email.toLowerCase()
  ) {
    return NextResponse.json(
      { error: "Sign in with the same email address used on the invite." },
      { status: 403 }
    );
  }

  await admin.from("workspace_members").insert({
    workspace_id: invite.workspace_id,
    user_id: user.id,
    role: invite.role
  });

  await admin
    .from("workspace_invites")
    .update({ status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", invite.id);

  return NextResponse.json({ accepted: true, workspaceId: invite.workspace_id });
}
