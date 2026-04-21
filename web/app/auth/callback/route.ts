import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { bootstrapWorkspaceForUser } from "@/lib/labframe/bootstrap";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextPath = url.searchParams.get("next") ?? "/app";
  const redirectUrl = new URL(nextPath, env.siteUrl);

  if (!code) {
    return NextResponse.redirect(redirectUrl);
  }

  const supabase = await createSupabaseServerClient();
  if (supabase) {
    await supabase.auth.exchangeCodeForSession(code);

    const {
      data: { user }
    } = await supabase.auth.getUser();

    if (user) {
      const admin = createSupabaseAdminClient();
      if (admin) {
        await bootstrapWorkspaceForUser(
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
      }
    }
  }

  return NextResponse.redirect(redirectUrl);
}
