import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { searchMemories } from "@/lib/labframe/memory";
import type { MemoryType } from "@/lib/labframe/types";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;
  const url = new URL(request.url);

  const typeParam = url.searchParams.get("type");
  const tagsParam = url.searchParams.get("tags");
  const query = url.searchParams.get("q") ?? undefined;
  const limitParam = url.searchParams.get("limit");

  const types = typeParam ? (typeParam.split(",") as MemoryType[]) : undefined;
  const tags = tagsParam ? tagsParam.split(",") : undefined;
  const limit = limitParam ? Math.min(parseInt(limitParam, 10), 100) : 50;

  try {
    const memories = await searchMemories({ projectId, types, tags, query, limit });
    return NextResponse.json({ memories });
  } catch (err) {
    console.error("[memories] searchMemories failed:", err);
    return NextResponse.json({ error: "Internal error." }, { status: 500 });
  }
}
