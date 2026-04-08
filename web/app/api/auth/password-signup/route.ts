import { NextResponse } from "next/server";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase admin access is not configured." },
      { status: 503 }
    );
  }

  const body = (await request.json().catch(() => null)) as
    | {
        email?: string;
        password?: string;
        fullName?: string;
      }
    | null;

  const email = body?.email?.trim().toLowerCase() ?? "";
  const password = body?.password ?? "";
  const fullName = body?.fullName?.trim() ?? "";

  if (!email || !password) {
    return NextResponse.json(
      { error: "Email and password are required." },
      { status: 400 }
    );
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: fullName ? { full_name: fullName } : undefined
  });

  if (error) {
    const status = error.message.toLowerCase().includes("already")
      ? 409
      : 400;

    return NextResponse.json({ error: error.message }, { status });
  }

  return NextResponse.json({
    userId: data.user?.id ?? null,
    email: data.user?.email ?? email
  });
}
