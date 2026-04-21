import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { slugify } from "@/lib/labframe/helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const body = (await request.json()) as {
    workspaceId: string;
    name: string;
    source: "blank" | "ai-generated" | "prior-project" | "lab-template";
    experimentType?: string;
    metadata?: Record<string, unknown>;
  };

  if (!body.workspaceId || !body.name?.trim()) {
    return NextResponse.json({ error: "workspaceId and name are required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const slug = `${slugify(body.name)}-${Date.now().toString(36)}`;

  const { data, error } = await admin
    .from("experiments")
    .insert({
      workspace_id: body.workspaceId,
      name: body.name.trim(),
      slug,
      experiment_type: body.experimentType ?? "general",
      status: "active",
      description: "",
      protocol_summary: "",
      tags: [],
      metadata: body.metadata ?? { source: body.source, sections: [] },
      created_by: user.id,
    })
    .select("id, slug")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Failed to create project." }, { status: 500 });
  }

  return NextResponse.json({ projectId: data.id, slug: data.slug });
}

export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ projects: [] });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ projects: [] });

  const { data } = await supabase
    .from("experiments")
    .select("id, name, slug, experiment_type, status, metadata, created_at, updated_at")
    .eq("status", "active")
    .order("updated_at", { ascending: false });

  return NextResponse.json({ projects: data ?? [] });
}
