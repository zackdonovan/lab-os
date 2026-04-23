import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/sign-in", env.siteUrl));
  }

  if (nextPath) {
    return NextResponse.redirect(new URL(nextPath, env.siteUrl));
  }

  return NextResponse.redirect(new URL("/app", env.siteUrl));
}
