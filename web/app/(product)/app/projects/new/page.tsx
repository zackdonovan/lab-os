import { redirect } from "next/navigation";

import { CreateProject } from "@/components/projects/create-project";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function NewProjectPage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/sign-in");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const admin = createSupabaseAdminClient();
  if (!admin) redirect("/sign-in");

  const { data: membership } = await admin
    .from("workspace_members")
    .select("workspace_id, workspace:workspaces(metadata)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (!membership) redirect("/workspace/new");

  const workspaceId = membership.workspace_id as string;

  // Pull workspace lab context so the AI can generate a better title + sections
  const ws = Array.isArray(membership.workspace) ? membership.workspace[0] : membership.workspace;
  const wsMeta = (ws as { metadata?: { config?: { context?: string } } } | null)?.metadata ?? {};
  const workspaceContext: string = wsMeta.config?.context ?? "";

  const { data: experiments } = await supabase
    .from("experiments")
    .select("id, name, metadata")
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .order("updated_at", { ascending: false });

  const existingProjects = (experiments ?? []).map((e) => ({
    id: e.id as string,
    name: e.name as string,
    metadata: e.metadata,
  }));

  return (
    <div className="pw-page-shell">
      <CreateProject
        workspaceId={workspaceId}
        workspaceContext={workspaceContext}
        existingProjects={existingProjects}
      />
    </div>
  );
}
