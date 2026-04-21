import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextPath = url.searchParams.get("next");

  if (!code) {
    return NextResponse.redirect(new URL(nextPath ?? "/app", env.siteUrl));
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL(nextPath ?? "/app", env.siteUrl));
  }

  await supabase.auth.exchangeCodeForSession(code);

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/sign-in", env.siteUrl));
  }

  // If an explicit next path was provided (e.g. accept-invite), honour it.
  if (nextPath && nextPath !== "/app") {
    return NextResponse.redirect(new URL(nextPath, env.siteUrl));
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.redirect(new URL("/app", env.siteUrl));
  }

  const { data: membership } = await admin
    .from("workspace_members")
    .select("workspace:workspaces(id, onboarding_complete)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  const workspace = Array.isArray(membership?.workspace)
    ? membership.workspace[0]
    : membership?.workspace;

  // No workspace yet — send to workspace creation.
  if (!workspace) {
    return NextResponse.redirect(new URL("/workspace/new", env.siteUrl));
  }

  // Workspace exists but orientation not done — send to onboarding.
  const onboardingDone = Boolean((workspace as { onboarding_complete?: boolean }).onboarding_complete);
  if (!onboardingDone) {
    return NextResponse.redirect(new URL("/onboarding", env.siteUrl));
  }

  return NextResponse.redirect(new URL("/app", env.siteUrl));
}
