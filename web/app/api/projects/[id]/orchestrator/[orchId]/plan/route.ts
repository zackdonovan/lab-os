import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { approveAndApplyPlanUpdate } from "@/lib/labframe/orchestrator";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; orchId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { orchId } = await params;
  const body = (await request.json()) as { planMd: string };

  if (typeof body.planMd !== "string") {
    return NextResponse.json({ error: "planMd is required." }, { status: 400 });
  }

  await approveAndApplyPlanUpdate(orchId, body.planMd);
  return NextResponse.json({ ok: true });
}
