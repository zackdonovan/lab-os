import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// POST = approve (moves proposal into experiments.metadata.sections)
// DELETE = reject

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string; proposalId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId, proposalId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: proposal } = await admin
    .from("section_proposals")
    .select("id, project_id, title, summary, section_type, items, integration_slug, status")
    .eq("id", proposalId)
    .single();

  if (!proposal || proposal.project_id !== projectId) {
    return NextResponse.json({ error: "Proposal not found." }, { status: 404 });
  }
  if (proposal.status !== "pending") {
    return NextResponse.json({ error: `Proposal is ${proposal.status}.` }, { status: 410 });
  }

  const { data: project } = await admin
    .from("experiments")
    .select("metadata")
    .eq("id", projectId)
    .single<{ metadata: Record<string, unknown> | null }>();

  const meta = project?.metadata ?? {};
  const sections = Array.isArray((meta as { sections?: unknown[] }).sections)
    ? ((meta as { sections: unknown[] }).sections as Array<Record<string, unknown>>)
    : [];

  sections.push({
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: proposal.title,
    summary: proposal.summary,
    sectionType: proposal.section_type,
    items: proposal.items ?? [],
    integrationSlug: proposal.integration_slug ?? undefined,
  });

  await admin
    .from("experiments")
    .update({ metadata: { ...meta, sections } })
    .eq("id", projectId);

  await admin
    .from("section_proposals")
    .update({
      status: "approved",
      approved_at: new Date().toISOString(),
      approved_by: user.id,
    })
    .eq("id", proposalId);

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; proposalId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId, proposalId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  await admin
    .from("section_proposals")
    .update({ status: "rejected" })
    .eq("id", proposalId)
    .eq("project_id", projectId);

  return NextResponse.json({ ok: true });
}
