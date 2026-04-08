import { NextResponse } from "next/server";

import { generateOnboardingResponse } from "@/lib/labframe/ai";
import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createId } from "@/lib/labframe/helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    workspaceId: string;
    transcript: Array<{ role: "assistant" | "user"; content: string }>;
  };

  const payload = await generateOnboardingResponse({
    transcript: body.transcript ?? []
  });

  const admin = createSupabaseAdminClient();
  const user = await getAuthenticatedUser();

  if (!admin || !user) {
    return NextResponse.json(payload);
  }

  await admin.from("onboarding_sessions").upsert(
    {
      id: createId("onboarding"),
      workspace_id: body.workspaceId,
      created_by: user.id,
      status: "active",
      transcript: [
        ...(body.transcript ?? []),
        { role: "assistant", content: payload.assistantMessage }
      ],
      playbook: payload.playbook,
      suggested_templates: payload.suggestedTemplates,
      suggested_connectors: payload.suggestedConnectors
    },
    {
      onConflict: "id"
    }
  );

  return NextResponse.json(payload);
}
