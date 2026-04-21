import { NextResponse } from "next/server";

import { generateCrossRunAnalysis } from "@/lib/labframe/ai";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export async function POST(request: Request) {
  const body = (await request.json()) as { runIds?: string[]; question?: string };
  const { runIds = [], question = "What changed between these runs and what does it mean?" } = body;

  if (runIds.length < 2) {
    return NextResponse.json({ error: "Select at least 2 runs to compare." }, { status: 400 });
  }

  const snapshot = await getWorkspaceSnapshot();
  const runs = runIds
    .map((id) => snapshot.runs.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => r !== undefined);

  if (runs.length < 2) {
    return NextResponse.json({ error: "Could not load the selected runs." }, { status: 404 });
  }

  const result = await generateCrossRunAnalysis({ runs, question });
  return NextResponse.json({ analysis: result, runs: runs.map((r) => ({ id: r.id, title: r.title })) });
}
