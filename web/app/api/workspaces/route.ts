import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createId, slugify } from "@/lib/labframe/helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const body = (await request.json()) as { type?: string; name?: string };
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const type = body.type === "personal" ? "personal" : "lab";

  if (!name) {
    return NextResponse.json({ error: "Workspace name is required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Service unavailable." }, { status: 503 });
  }

  // Check user doesn't already have a workspace.
  const { data: existing } = await admin
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ error: "You already belong to a workspace." }, { status: 409 });
  }

  const workspaceId = createId("workspace");
  const slug = `${slugify(name)}-${user.id.slice(0, 8)}`;

  const { error: wsError } = await admin.from("workspaces").insert({
    id: workspaceId,
    name,
    slug,
    domain: type === "personal" ? "Personal workspace" : "Lab workspace",
    description: `${name} workspace on Labframe.`,
    workspace_type: type,
    onboarding_complete: false,
    created_by: user.id
  });

  if (wsError) {
    return NextResponse.json({ error: "Failed to create workspace." }, { status: 500 });
  }

  await admin.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: user.id,
    role: "owner"
  });

  return NextResponse.json({ workspaceId, name, slug });
}
