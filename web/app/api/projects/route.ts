import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { slugify } from "@/lib/labframe/helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ProjectAutonomy } from "@/lib/labframe/types";

type ProjectShapeBody = {
  name: string;
  description?: string;
  labTag?: string;
  experimentType?: string;
  source?: "blank" | "ai-generated" | "prior-project" | "lab-template";
  autonomy?: ProjectAutonomy;
  sections?: Array<{
    id?: string;
    title: string;
    summary: string;
    sectionType?: string;
    items?: string[];
  }>;
  integrations?: string[]; // catalog slugs the user wants suggested
  metadata?: Record<string, unknown>;
};

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const body = (await request.json()) as ProjectShapeBody;

  if (!body.name?.trim()) {
    return NextResponse.json({ error: "name is required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const slug = `${slugify(body.name)}-${Date.now().toString(36)}`;
  const source = body.source ?? "blank";
  const autonomy: ProjectAutonomy = body.autonomy ?? "do";
  const sections = (body.sections ?? []).map((section, index) => ({
    id: section.id ?? `sec-${Date.now()}-${index}`,
    title: section.title,
    sectionType: section.sectionType ?? "notes",
    summary: section.summary ?? "",
    items: section.items ?? [],
  }));

  const metadata = {
    source,
    sections,
    autonomy,
    ...(body.labTag ? { labTag: body.labTag } : {}),
    ...(body.integrations && body.integrations.length > 0
      ? { suggestedIntegrationSlugs: body.integrations }
      : {}),
    ...(body.metadata ?? {}),
  };

  const { data: project, error } = await admin
    .from("experiments")
    .insert({
      owner_user_id: user.id,
      name: body.name.trim(),
      slug,
      experiment_type: body.experimentType ?? "general",
      status: "active",
      description: body.description ?? "",
      protocol_summary: "",
      tags: [],
      metadata,
      created_by: user.id,
    })
    .select("id, slug")
    .single();

  if (error || !project) {
    console.error("[projects] create failed:", error);
    return NextResponse.json({ error: "Failed to create project." }, { status: 500 });
  }

  await admin
    .from("project_members")
    .upsert(
      { project_id: project.id, user_id: user.id, role: "owner" },
      { onConflict: "project_id,user_id" }
    );

  // Auto-create the master session so every project has a permanent chat surface.
  const { data: master } = await admin
    .from("agent_sessions")
    .insert({
      project_id: project.id,
      title: `Master — ${body.name.trim()}`,
      goal: body.description?.trim() || `Ongoing research for ${body.name.trim()}`,
      integration: "vercel-sandbox",
      context_run_ids: [],
      max_iterations: 999,
      status: "idle",
      is_master: true,
      config: { role: "master" },
    })
    .select("id")
    .single<{ id: string }>();

  return NextResponse.json({
    projectId: project.id,
    slug: project.slug,
    masterSessionId: master?.id ?? null,
  });
}

export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ projects: [] });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ projects: [] });

  const { data } = await supabase
    .from("experiments")
    .select("id, name, slug, experiment_type, status, description, owner_user_id, metadata, created_at, updated_at")
    .eq("status", "active")
    .order("updated_at", { ascending: false });

  return NextResponse.json({ projects: data ?? [] });
}
