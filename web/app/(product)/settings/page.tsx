import { PageHeader } from "@/components/layout/page-header";
import { InviteManager } from "@/components/settings/invite-manager";
import { Panel } from "@/components/ui/panel";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function SettingsPage() {
  const snapshot = await getWorkspaceSnapshot();

  return (
    <>
      <PageHeader
        eyebrow="Workspace admin"
        title="Settings and access"
        description="Manage membership, invite-only access, connector defaults, and the infrastructure assumptions behind the Labframe workspace."
      />
      <div className="settings-grid">
        <Panel eyebrow="Access control" title="Invite teammates">
          <InviteManager workspaceId={snapshot.workspace.id} />
        </Panel>
        <Panel eyebrow="Current state" title="Workspace defaults">
          <ul className="compact-list">
            <li>{snapshot.workspace.memberCount} workspace member(s)</li>
            <li>{snapshot.workspace.activeExperiments} experiment(s)</li>
            <li>{snapshot.connectors.length} connector(s)</li>
            <li>{snapshot.mode === "supabase" ? "Supabase-backed state active" : "Running from legacy import seed data"}</li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
