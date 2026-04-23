import { after } from "next/server";
import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { approveDecomposition, approveWaveSpawn } from "@/lib/labframe/orchestrator";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; orchId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { orchId } = await params;
  const body = (await request.json()) as {
    type: "decomposition" | "wave";
    questionIds?: string[]; // optional subset; if omitted, spawn all pending_wave proposals
  };

  if (body.type === "decomposition") {
    after(async () => {
      try {
        await approveDecomposition(orchId);
      } catch (err) {
        console.error("[orchestrator/approve] approveDecomposition failed:", err);
      }
    });
    return NextResponse.json({ ok: true });
  }

  if (body.type === "wave") {
    try {
      const result = await approveWaveSpawn(orchId, body.questionIds);
      return NextResponse.json({ spawned: result.spawned });
    } catch (err) {
      console.error("[orchestrator/approve] approveWaveSpawn failed:", err);
      return NextResponse.json({ error: "Internal error." }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Invalid type." }, { status: 400 });
}
