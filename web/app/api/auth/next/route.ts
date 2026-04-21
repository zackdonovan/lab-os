import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Returns the correct post-auth destination for the current session. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ redirect: "/app" });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ redirect: "/sign-in" });

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ redirect: "/app" });

  const { data: membership } = await admin
    .from("workspace_members")
    .select("workspace:workspaces(id, onboarding_complete)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  const workspace = Array.isArray(membership?.workspace)
    ? membership.workspace[0]
    : membership?.workspace;

  if (!workspace) return NextResponse.json({ redirect: "/workspace/new" });

  const done = Boolean((workspace as { onboarding_complete?: boolean }).onboarding_complete);
  return NextResponse.json({ redirect: done ? "/app" : "/onboarding" });
}
