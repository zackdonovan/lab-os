import { after } from "next/server";
import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { encryptToken } from "@/lib/labframe/integrations/github";
import { runOnboardingTick } from "@/lib/labframe/onboarding";

export const maxDuration = 300;

// List connected GitHub integrations + repo card for this project
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const { id: projectId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: integrations } = await admin
    .from("project_integrations")
    .select("id, type, status, config, onboarding_session_id, created_at, updated_at")
    .eq("project_id", projectId)
    .eq("type", "github");

  const { data: cards } = await admin
    .from("repo_context_cards")
    .select("id, integration_id, markdown, inventory, updated_at")
    .eq("project_id", projectId);

  // Scrub encrypted_pat before returning
  const scrubbed = (integrations ?? []).map(i => {
    const cfg = (i.config as Record<string, unknown>) ?? {};
    const { encrypted_pat: _pat, ...rest } = cfg;
    return { ...i, config: rest, has_token: Boolean(_pat) };
  });

  return NextResponse.json({ integrations: scrubbed, cards: cards ?? [] });
}

// Connect a new GitHub repo to this project
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const { id: projectId } = await params;

  const body = (await request.json()) as {
    owner: string;
    repo: string;
    branch?: string;
    pat?: string;
  };
  if (!body.owner || !body.repo) {
    return NextResponse.json({ error: "owner and repo are required." }, { status: 400 });
  }
  if (!body.pat) {
    return NextResponse.json({ error: "GitHub PAT required (GitHub App flow not yet wired)." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: project } = await admin
    .from("experiments")
    .select("id")
    .eq("id", projectId)
    .single<{ id: string }>();
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });

  const encryptedPat = encryptToken(body.pat);

  const { data: integration, error: insErr } = await admin
    .from("project_integrations")
    .insert({
      project_id: projectId,
      type: "github",
      config: {
        owner: body.owner,
        repo: body.repo,
        branch: body.branch ?? "main",
        encrypted_pat: encryptedPat,
      },
      status: "connected",
    })
    .select("id")
    .single<{ id: string }>();

  if (insErr || !integration) {
    console.error("[github] integration insert failed:", insErr);
    return NextResponse.json({ error: "Failed to create integration." }, { status: 500 });
  }

  // Kick off the onboarding agent as a dedicated agent_session
  const { data: session } = await admin
    .from("agent_sessions")
    .insert({
      project_id: projectId,
      title: `Repo onboarding: ${body.owner}/${body.repo}`,
      goal: `Onboard ${body.owner}/${body.repo} — build the Repo Context Card for this project.`,
      integration: "vercel-sandbox", // not used for onboarding, but column is required
      context_run_ids: [],
      max_iterations: 25,
      status: "running",
      config: {
        role: "repo_onboarding",
        integration_id: integration.id,
      },
    })
    .select("id")
    .single<{ id: string }>();

  if (session) {
    await admin.from("project_integrations").update({
      onboarding_session_id: session.id,
    }).eq("id", integration.id);

    after(async () => {
      try {
        await runOnboardingTick(session.id);
      } catch (err) {
        console.error("[github onboarding] tick failed:", err);
        const bg = createSupabaseAdminClient();
        if (bg) await bg.from("agent_sessions").update({ status: "error" }).eq("id", session.id);
      }
    });
  }

  return NextResponse.json({
    integration_id: integration.id,
    onboarding_session_id: session?.id ?? null,
  });
}

// Disconnect
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const { id: projectId } = await params;
  const url = new URL(request.url);
  const integrationId = url.searchParams.get("integration_id");
  if (!integrationId) return NextResponse.json({ error: "integration_id required." }, { status: 400 });

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  await admin.from("project_integrations")
    .update({ status: "disconnected" })
    .eq("id", integrationId)
    .eq("project_id", projectId);

  return NextResponse.json({ ok: true });
}
