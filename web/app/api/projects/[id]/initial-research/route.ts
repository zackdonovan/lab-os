import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { generateInitialResearchPlan } from "@/lib/labframe/research";

// Give the LLM up to 5 minutes to produce a thorough plan
export const maxDuration = 300;

// GET — check status / return existing plan
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: project } = await admin
    .from("experiments")
    .select("metadata")
    .eq("id", id)
    .single<{ metadata: Record<string, unknown> | null }>();

  const meta = project?.metadata ?? {};
  return NextResponse.json({
    complete: Boolean((meta as { initialResearchComplete?: boolean }).initialResearchComplete),
    researchAgendaMd: (meta as { researchAgendaMd?: string }).researchAgendaMd ?? null,
  });
}

// POST — run initial research
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { goal?: string; force?: boolean };

  const { data: project } = await admin
    .from("experiments")
    .select("name, experiment_type, metadata")
    .eq("id", id)
    .single<{ name: string; experiment_type: string; metadata: Record<string, unknown> | null }>();

  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });

  const meta = project.metadata ?? {};
  const alreadyComplete = Boolean((meta as { initialResearchComplete?: boolean }).initialResearchComplete);
  if (alreadyComplete && !body.force) {
    return NextResponse.json({
      complete: true,
      researchAgendaMd: (meta as { researchAgendaMd?: string }).researchAgendaMd ?? null,
    });
  }

  const goal = (body.goal ?? "").trim();
  if (!goal) return NextResponse.json({ error: "goal is required." }, { status: 400 });

  try {
    const plan = await generateInitialResearchPlan({
      projectName: project.name,
      experimentType: project.experiment_type,
      goal,
      existingContext: (meta as { researchAgendaMd?: string }).researchAgendaMd ?? undefined,
    });

    await admin.from("experiments").update({
      metadata: {
        ...(meta as Record<string, unknown>),
        researchAgendaMd: plan,
        initialResearchComplete: true,
        initialResearchGoal: goal,
        initialResearchAt: new Date().toISOString(),
      },
    }).eq("id", id);

    return NextResponse.json({ complete: true, researchAgendaMd: plan });
  } catch (err) {
    console.error("[initial-research] failed:", err);
    return NextResponse.json({ error: "Research generation failed." }, { status: 500 });
  }
}
