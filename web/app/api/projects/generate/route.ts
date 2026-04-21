import { NextResponse } from "next/server";

import { generateProjectWorkspace } from "@/lib/labframe/ai";
import { getAuthenticatedUser } from "@/lib/labframe/auth";

export async function POST(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const body = (await request.json()) as {
    goal: string;
    systemSample: string;
    stage: string;
    constraints: string;
    priorAttempts: string;
    success: string;
    workspaceContext?: string;
  };

  const result = await generateProjectWorkspace(body);
  return NextResponse.json(result);
}
