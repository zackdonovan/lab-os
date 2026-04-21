import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { bootstrapWorkspaceForUser } from "@/lib/labframe/bootstrap";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST() {
  const admin = createSupabaseAdminClient();
  const user = await getAuthenticatedUser();

  if (!admin || !user) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const result = await bootstrapWorkspaceForUser(
    admin,
    {
      userId: user.id,
      email: user.email ?? "user@labframe.local",
      fullName:
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : undefined
    },
    env.allowSelfServeWorkspace
  );

  if (!result) {
    return NextResponse.json(
      { error: "Self-serve workspaces are disabled for this environment." },
      { status: 403 }
    );
  }

  return NextResponse.json(result);
}
