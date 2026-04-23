import { NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Records file metadata after client has uploaded to Supabase Storage directly
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId, runId } = await params;
  const body = (await request.json()) as {
    filename: string;
    storagePath: string;
    fileSize: number;
    mimeType: string;
    sectionId?: string;
    integrationSlug?: string;
  };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: file, error } = await admin
    .from("run_files")
    .insert({
      run_id: runId,
      project_id: projectId,
      filename: body.filename,
      storage_path: body.storagePath,
      file_size: body.fileSize,
      mime_type: body.mimeType,
      section_id: body.sectionId ?? null,
      integration_slug: body.integrationSlug ?? null,
      uploaded_by: user.id,
    })
    .select("id")
    .single();

  if (error || !file) return NextResponse.json({ error: "Failed to record file." }, { status: 500 });

  return NextResponse.json({ fileId: file.id });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { runId } = await params;
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  const { data: files } = await admin
    .from("run_files")
    .select("id, filename, storage_path, file_size, mime_type, created_at")
    .eq("run_id", runId)
    .order("created_at", { ascending: true });

  return NextResponse.json({ files: files ?? [] });
}
