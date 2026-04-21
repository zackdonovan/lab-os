import { NextResponse } from "next/server";

import { generateProjectWorkspace } from "@/lib/labframe/ai";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    goal: string;
    systemSample: string;
    stage: string;
    constraints: string;
    priorAttempts: string;
    success: string;
  };

  const payload = await generateProjectWorkspace({
    goal: body.goal ?? "",
    systemSample: body.systemSample ?? "",
    stage: body.stage ?? "",
    constraints: body.constraints ?? "",
    priorAttempts: body.priorAttempts ?? "",
    success: body.success ?? ""
  });

  return NextResponse.json(payload);
}
