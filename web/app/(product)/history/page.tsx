import { PageHeader } from "@/components/layout/page-header";
import { HistoryConsole } from "@/components/history/history-console";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function HistoryPage() {
  const snapshot = await getWorkspaceSnapshot();

  return (
    <>
      <PageHeader
        eyebrow="Run trail"
        title="History and replay"
        description="Use the timeline-plus-table view to search, filter, reopen, and compare every run in the workspace."
      />
      <HistoryConsole runs={snapshot.runs} />
    </>
  );
}
