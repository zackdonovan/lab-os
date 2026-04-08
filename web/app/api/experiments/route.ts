import { NextResponse } from "next/server";

import { getWorkspaceSnapshot } from "@/lib/labframe/data";
import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createId, slugify } from "@/lib/labframe/helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const snapshot = await getWorkspaceSnapshot();
  return NextResponse.json({
    experiments: snapshot.experiments
  });
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    workspaceId: string;
    name: string;
    description?: string;
    experimentType?: string;
    protocolSummary?: string;
    tags?: string[];
  };

  const admin = createSupabaseAdminClient();
  const user = await getAuthenticatedUser();

  const payload = {
    id: createId("experiment"),
    workspace_id: body.workspaceId,
    name: body.name,
    slug: slugify(body.name),
    description: body.description ?? "",
    experiment_type: body.experimentType ?? body.name,
    protocol_summary: body.protocolSummary ?? "",
    tags: body.tags ?? [],
    status: "active",
    created_by: user?.id ?? null
  };

  if (!admin || !user) {
    return NextResponse.json({
      experiment: {
        ...payload,
        workspaceId: body.workspaceId
      }
    });
  }

  const { data, error } = await admin
    .from("experiments")
    .insert(payload)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ experiment: data });
}
