import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function RunDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const snapshot = await getWorkspaceSnapshot();
  const run = snapshot.runs.find((item) => item.id === id);
  const analyses = snapshot.analyses.filter((item) => item.runId === id);

  if (!run) {
    return (
      <div className="empty-state">
        <strong>Run not found</strong>
        <p>The selected run is not present in the current workspace snapshot.</p>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Run detail"
        title={run.title}
        description="Review run context, stored artifacts, parameter state, and AI analyses without leaving the workspace memory trail."
      />
      <div className="detail-grid">
        <Panel eyebrow="Context" title="Run metadata">
          <div className="form-stack">
            <div className="run-card">
              <h3>Overview</h3>
              <div className="run-meta">
                <span>{run.experimentName}</span>
                <span>{run.experimentType}</span>
                <span>{run.status}</span>
              </div>
              <p className="body-copy">{run.notes || "No notes attached."}</p>
            </div>
            <div className="run-card">
              <h3>Parameters</h3>
              <pre className="mono">{JSON.stringify(run.params, null, 2)}</pre>
            </div>
            <div className="run-card">
              <h3>Results</h3>
              <pre className="mono">{JSON.stringify(run.results, null, 2)}</pre>
            </div>
          </div>
        </Panel>
        <Panel eyebrow="Artifacts and analyses" title="What was stored">
          <div className="form-stack">
            <div className="run-card">
              <h3>Artifacts</h3>
              <div className="template-list">
                {run.artifacts.map((artifact) => (
                  <div className="data-row" key={artifact.id}>
                    <strong>{artifact.label}</strong>
                    <div className="run-meta">
                      <span>{artifact.kind}</span>
                      <code>{artifact.path}</code>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="run-card">
              <h3>Analyses</h3>
              {analyses.length === 0 ? (
                <p className="body-copy">No analyses persisted yet for this run.</p>
              ) : (
                analyses.map((analysis) => (
                  <div className="data-row" key={analysis.id}>
                    <strong>{new Date(analysis.createdAt).toLocaleString()}</strong>
                    <p className="body-copy">{analysis.summary}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </Panel>
      </div>
    </>
  );
}
