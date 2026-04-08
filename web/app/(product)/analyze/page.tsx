import { PageHeader } from "@/components/layout/page-header";
import { AnalyzeStudio } from "@/components/analyze/analyze-studio";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function AnalyzePage() {
  const snapshot = await getWorkspaceSnapshot();

  return (
    <>
      <PageHeader
        eyebrow="Analyze data"
        title="Analysis workspace"
        description="Bring in uploaded artifacts or attach live connector context, then analyze the run with the full experiment picture preserved."
      />
      <AnalyzeStudio
        workspaceId={snapshot.workspace.id}
        experiments={snapshot.experiments}
        runs={snapshot.runs}
      />
    </>
  );
}
