import { NextResponse } from "next/server";

import { generateSessionMessage } from "@/lib/labframe/ai";
import { getAuthenticatedUser } from "@/lib/labframe/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const TEXT_MIME_PREFIXES = ["text/", "application/json", "application/jsonl", "application/ndjson", "application/csv", "application/x-ndjson"];
const TEXT_EXTENSIONS = new Set([".csv", ".json", ".jsonl", ".ndjson", ".txt", ".log", ".tsv", ".yaml", ".yml", ".xml", ".md"]);
const MAX_FILE_BYTES = 400_000; // 400 KB — truncate beyond this
const MAX_FILE_LINES = 300;

function isTextFile(filename: string, mimeType: string) {
  const ext = filename.toLowerCase().slice(filename.lastIndexOf("."));
  if (TEXT_EXTENSIONS.has(ext)) return true;
  return TEXT_MIME_PREFIXES.some(p => mimeType?.startsWith(p));
}

async function readFileContent(admin: ReturnType<typeof createSupabaseAdminClient>, storagePath: string, filename: string, fileSize: number): Promise<string | null> {
  if (!admin) return null;
  if (fileSize > 10_000_000) return null; // skip files > 10 MB entirely

  try {
    const { data, error } = await admin.storage.from("run-data").download(storagePath);
    if (error || !data) return null;

    const raw = await data.text();
    const truncated = raw.length > MAX_FILE_BYTES ? raw.slice(0, MAX_FILE_BYTES) + "\n[...truncated]" : raw;
    const lines = truncated.split("\n");
    return lines.length > MAX_FILE_LINES
      ? lines.slice(0, MAX_FILE_LINES).join("\n") + "\n[...truncated after 300 lines]"
      : truncated;
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ sessions: [] });

  const { id } = await params;

  const { data } = await supabase
    .from("project_sessions")
    .select("id, title, session_type, summary, status, created_at, updated_at")
    .eq("project_id", id)
    .order("updated_at", { ascending: false });

  return NextResponse.json({ sessions: data ?? [] });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { id: projectId } = await params;

  const body = (await request.json()) as {
    workspaceId: string;
    sessionId?: string;
    title?: string;
    sessionType?: string;
    userMessage: string;
    transcript: Array<{ role: "assistant" | "user"; content: string }>;
    projectContext: string;
  };

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable." }, { status: 503 });

  // Load experiment runs + file contents to enrich AI context
  let runsContext = "";
  try {
    const { data: runs } = await admin
      .from("experiment_runs")
      .select("id, title, description, status, ai_analysis, metrics, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (runs && runs.length > 0) {
      // Load files for all runs in one query
      const runIds = runs.map(r => r.id as string);
      const { data: allFiles } = await admin
        .from("run_files")
        .select("id, run_id, filename, storage_path, file_size, mime_type")
        .in("run_id", runIds)
        .order("created_at", { ascending: true });

      const filesByRun = (allFiles ?? []).reduce<Record<string, typeof allFiles>>((acc, f) => {
        const rid = f!.run_id as string;
        acc[rid] = acc[rid] ?? [];
        acc[rid]!.push(f);
        return acc;
      }, {});

      const runSections = await Promise.all(runs.map(async (r, i) => {
        const lines = [`### Run ${i + 1}: ${r.title ?? "Untitled"} (${r.status ?? "draft"})`];
        lines.push(`ID: ${r.id}`);
        lines.push(`Date: ${r.created_at}`);
        if (r.description) lines.push(`Description: ${r.description}`);
        if (r.metrics && Object.keys(r.metrics as object).length > 0) {
          lines.push(`Metrics: ${JSON.stringify(r.metrics)}`);
        }
        if (r.ai_analysis) lines.push(`AI Analysis: ${r.ai_analysis}`);

        const files = filesByRun[r.id as string] ?? [];
        for (const f of files) {
          if (!f) continue;
          const fname = f.filename as string;
          const fsize = f.file_size as number;
          const fmime = (f.mime_type as string) ?? "";
          const fpath = f.storage_path as string;

          lines.push(`\n#### File: ${fname} (${Math.round(fsize / 1024)} KB)`);
          if (isTextFile(fname, fmime)) {
            const content = await readFileContent(admin, fpath, fname, fsize);
            if (content) {
              lines.push("```");
              lines.push(content);
              lines.push("```");
            } else {
              lines.push("[File could not be read]");
            }
          } else {
            lines.push(`[Binary file — ${fmime || "unknown type"}, not included in context]`);
          }
        }

        return lines.join("\n");
      }));

      runsContext = `\n\n## Experiment Runs (${runs.length} total)\n` + runSections.join("\n\n");
    }
  } catch (err) {
    console.error("[sessions] runs context error:", err);
  }

  const enrichedContext = body.projectContext + runsContext;

  let aiReply: string;
  try {
    aiReply = await generateSessionMessage({
      projectContext: enrichedContext,
      transcript: body.transcript,
      userMessage: body.userMessage,
    });
  } catch (err) {
    console.error("[sessions] generateSessionMessage error:", err);
    aiReply = "I ran into an issue generating a response. Please try again.";
  }

  const updatedTranscript = [
    ...body.transcript,
    { role: "user" as const, content: body.userMessage },
    { role: "assistant" as const, content: aiReply },
  ];

  if (body.sessionId) {
    await admin
      .from("project_sessions")
      .update({ transcript: updatedTranscript, summary: aiReply.slice(0, 200) })
      .eq("id", body.sessionId);
    return NextResponse.json({ reply: aiReply, sessionId: body.sessionId });
  }

  const { data: session } = await admin
    .from("project_sessions")
    .insert({
      workspace_id: body.workspaceId,
      project_id: projectId,
      title: body.title ?? "New session",
      session_type: body.sessionType ?? "general",
      transcript: updatedTranscript,
      summary: aiReply.slice(0, 200),
      created_by: user.id,
    })
    .select("id")
    .single();

  return NextResponse.json({ reply: aiReply, sessionId: session?.id });
}
