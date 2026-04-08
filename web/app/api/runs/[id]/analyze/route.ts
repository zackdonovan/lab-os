import { NextResponse } from "next/server";

import { generateRunAnalysis } from "@/lib/labframe/ai";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";
import { createId } from "@/lib/labframe/helpers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await request.json()) as { question?: string };
  const snapshot = await getWorkspaceSnapshot();
  const run = snapshot.runs.find((item) => item.id === id);

  if (!run) {
    return NextResponse.json({ error: "Run not found." }, { status: 404 });
  }

  const analysis = await generateRunAnalysis({
    run,
    question: body.question ?? ""
  });

  const admin = createSupabaseAdminClient();
  if (admin) {
    await admin.from("analyses").insert({
      id: createId("analysis"),
      workspace_id: run.workspaceId,
      experiment_id: run.experimentId,
      run_id: run.id,
      summary: analysis.summary,
      recommendations: analysis.recommendations,
      model: analysis.model,
      status: "completed"
    });
    await admin
      .from("runs")
      .update({ analyses_count: run.analysesCount + 1 })
      .eq("id", run.id);
  }

  return NextResponse.json({ analysis });
}
