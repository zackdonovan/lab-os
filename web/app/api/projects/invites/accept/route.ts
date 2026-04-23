import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const body = (await request.json()) as { token: string };
  if (!body.token) return NextResponse.json({ error: "token is required." }, { status: 400 });

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: invite } = await admin
    .from("project_invites")
    .select("id, project_id, email, role, status, expires_at")
    .eq("token", body.token)
    .maybeSingle<{
      id: string;
      project_id: string;
      email: string;
      role: "owner" | "admin" | "member";
      status: string;
      expires_at: string | null;
    }>();

  if (!invite) return NextResponse.json({ error: "Invite not found." }, { status: 404 });
  if (invite.status !== "pending") {
    return NextResponse.json({ error: `Invite is ${invite.status}.` }, { status: 410 });
  }
  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    await admin.from("project_invites").update({ status: "expired" }).eq("id", invite.id);
    return NextResponse.json({ error: "Invite expired." }, { status: 410 });
  }
  if ((user.email ?? "").toLowerCase() !== invite.email.toLowerCase()) {
    return NextResponse.json({ error: "Invite is for a different email." }, { status: 403 });
  }

  await admin
    .from("project_members")
    .upsert(
      { project_id: invite.project_id, user_id: user.id, role: invite.role },
      { onConflict: "project_id,user_id" }
    );

  await admin
    .from("project_invites")
    .update({ status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", invite.id);

  return NextResponse.json({ projectId: invite.project_id });
}
