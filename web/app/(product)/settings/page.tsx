import { redirect } from "next/navigation";

import { WorkspaceConfigForm } from "@/components/settings/workspace-config-form";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function SettingsPage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect("/sign-in");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const admin = createSupabaseAdminClient();
  if (!admin) redirect("/sign-in");

  const { data: membership } = await admin
    .from("workspace_members")
    .select("workspace_id, workspace:workspaces(id, name, metadata)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (!membership) redirect("/workspace/new");

  const workspace = Array.isArray(membership.workspace)
    ? membership.workspace[0]
    : membership.workspace;

  const workspaceId = (workspace as { id: string }).id;
  const workspaceName = (workspace as { name: string }).name;
  const meta = (workspace as { metadata?: { config?: Record<string, string> } }).metadata ?? {};
  const initialConfig: Record<string, string> = meta.config ?? {};

  return (
    <div className="settings-shell">
      <div className="settings-header">
        <h1>Settings</h1>
        <p>{workspaceName}</p>
      </div>

      <div className="settings-section">
        <div className="settings-section-label">
          <strong>Lab context</strong>
          <span>Used by the AI across all projects in this workspace. Helps ground answers in your specific research environment.</span>
        </div>
        <div className="settings-section-body">
          <WorkspaceConfigForm workspaceId={workspaceId} initialConfig={initialConfig} />
        </div>
      </div>
    </div>
  );
}
