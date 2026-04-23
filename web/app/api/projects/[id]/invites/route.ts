import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: members } = await admin
    .from("project_members")
    .select("id, user_id, role, created_at, profiles(email, full_name)")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  const { data: invites } = await admin
    .from("project_invites")
    .select("id, email, role, status, token, created_at, expires_at")
    .eq("project_id", projectId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  return NextResponse.json({ members: members ?? [], invites: invites ?? [] });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const body = (await request.json()) as { email: string; role?: "owner" | "admin" | "member" };
  const email = body.email?.trim().toLowerCase();
  if (!email) {
    return NextResponse.json({ error: "email is required." }, { status: 400 });
  }
  const role = body.role ?? "member";

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  // Enforce admin-only via membership lookup.
  const { data: caller } = await admin
    .from("project_members")
    .select("role")
    .eq("project_id", projectId)
    .eq("user_id", user.id)
    .maybeSingle<{ role: string }>();
  if (!caller || !["owner", "admin"].includes(caller.role)) {
    return NextResponse.json({ error: "Not authorised." }, { status: 403 });
  }

  const { data: invite, error } = await admin
    .from("project_invites")
    .insert({
      project_id: projectId,
      email,
      role,
      invited_by: user.id,
    })
    .select("id, token")
    .single<{ id: string; token: string }>();

  if (error || !invite) {
    return NextResponse.json({ error: "Failed to create invite." }, { status: 500 });
  }

  return NextResponse.json({ inviteId: invite.id, token: invite.token }, { status: 201 });
}
