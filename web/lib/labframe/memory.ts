import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { MemoryRecord, MemoryType } from "@/lib/labframe/types";

export async function storeMemory(memory: {
  projectId: string;
  sessionId?: string;
  type: MemoryType;
  title: string;
  content: string;
  data?: Record<string, unknown>;
  tags?: string[];
  importance?: number;
}): Promise<string | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  const { data, error } = await admin
    .from("agent_memories")
    .insert({
      project_id: memory.projectId,
      session_id: memory.sessionId ?? null,
      type: memory.type,
      title: memory.title,
      content: memory.content,
      data: memory.data ?? {},
      tags: memory.tags ?? [],
      importance: memory.importance ?? 3,
    })
    .select("id")
    .single();

  if (error) {
    console.error("[memory] storeMemory error:", error.message);
    return null;
  }
  return data.id as string;
}

export async function searchMemories(opts: {
  projectId: string;
  types?: MemoryType[];
  tags?: string[];
  query?: string;
  limit?: number;
}): Promise<MemoryRecord[]> {
  const admin = createSupabaseAdminClient();
  if (!admin) return [];

  let q = admin
    .from("agent_memories")
    .select("*")
    .eq("project_id", opts.projectId)
    .order("importance", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 50);

  if (opts.types && opts.types.length > 0) {
    q = q.in("type", opts.types);
  }
  if (opts.tags && opts.tags.length > 0) {
    q = q.overlaps("tags", opts.tags);
  }
  if (opts.query) {
    q = q.or(`title.ilike.%${opts.query}%,content.ilike.%${opts.query}%`);
  }

  const { data, error } = await q;
  if (error) {
    console.error("[memory] searchMemories error:", error.message);
    return [];
  }

  return (data ?? []).map(row => ({
    id: row.id as string,
    projectId: row.project_id as string,
    sessionId: row.session_id as string | null,
    type: row.type as MemoryType,
    title: row.title as string,
    content: row.content as string,
    data: (row.data as Record<string, unknown>) ?? {},
    tags: (row.tags as string[]) ?? [],
    importance: row.importance as number,
    createdAt: row.created_at as string,
  }));
}

export async function getMemoryContext(projectId: string): Promise<string> {
  const admin = createSupabaseAdminClient();
  if (!admin) return "";

  const types: MemoryType[] = [
    "experiment_result",
    "error_fix",
    "model_checkpoint",
    "finding",
    "dataset_info",
    "code_snippet",
  ];

  const { data } = await admin
    .from("agent_memories")
    .select("type, title, content, data, tags, importance")
    .eq("project_id", projectId)
    .order("importance", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(30);

  if (!data || data.length === 0) return "";

  const byType: Record<string, typeof data> = {};
  for (const row of data) {
    const t = row.type as string;
    if (!byType[t]) byType[t] = [];
    if (byType[t].length < 5) byType[t].push(row);
  }

  const TYPE_LABELS: Record<string, string> = {
    experiment_result: "Experiment Results",
    error_fix: "Known Errors & Fixes",
    model_checkpoint: "Model Checkpoints",
    finding: "Key Findings",
    dataset_info: "Datasets",
    code_snippet: "Reusable Code",
  };

  const sections: string[] = [];
  for (const type of types) {
    const rows = byType[type];
    if (!rows || rows.length === 0) continue;
    const lines = rows.map(r => {
      const d = r.data as Record<string, unknown>;
      const extras: string[] = [];
      if (d.metrics) extras.push(`metrics: ${JSON.stringify(d.metrics)}`);
      if (d.model) extras.push(`model: ${d.model}`);
      if (d.dataset) extras.push(`dataset: ${d.dataset}`);
      if (d.fix) extras.push(`fix: ${d.fix}`);
      if (d.modal_volume) extras.push(`checkpoint: ${d.modal_volume}`);
      const suffix = extras.length > 0 ? ` (${extras.join(", ")})` : "";
      return `- [${r.title}]${suffix}: ${(r.content as string).slice(0, 200)}`;
    });
    sections.push(`### ${TYPE_LABELS[type] ?? type}\n${lines.join("\n")}`);
  }

  if (sections.length === 0) return "";
  return `## Past Experiment Memory\n${sections.join("\n\n")}`;
}
