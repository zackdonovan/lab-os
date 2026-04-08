import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await request.json()) as { email?: string; role?: string };
  const user = await getAuthenticatedUser();
  const admin = createSupabaseAdminClient();

  if (!body.email) {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }

  if (!admin || !user) {
    const token = randomUUID();
    return NextResponse.json({
      inviteUrl: `${env.siteUrl}/accept-invite?token=${token}`,
      mode: "mock"
    });
  }

  const token = randomUUID();
  const invite = {
    workspace_id: id,
    email: body.email.toLowerCase(),
    role: body.role ?? "member",
    token,
    invited_by: user.id,
    status: "pending"
  };

  const { error } = await admin.from("workspace_invites").insert(invite);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    inviteUrl: `${env.siteUrl}/accept-invite?token=${token}`
  });
}
