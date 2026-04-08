import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Panel } from "@/components/ui/panel";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function ExperimentDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const snapshot = await getWorkspaceSnapshot();
  const experiment = snapshot.experiments.find((item) => item.id === id);
  const runs = snapshot.runs.filter((run) => run.experimentId === id);

  if (!experiment) {
    return (
      <div className="empty-state">
        <strong>Experiment not found</strong>
        <p>The selected experiment record is not available in the current workspace snapshot.</p>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Experiment detail"
        title={experiment.name}
        description={experiment.description}
      />
      <div className="detail-grid">
        <Panel eyebrow="Protocol" title="Template and context">
          <p className="body-copy">{experiment.protocolSummary}</p>
          <div className="chip-row">
            {experiment.tags.map((tag) => (
              <span className="chip" key={tag}>
                {tag}
              </span>
            ))}
          </div>
        </Panel>
        <Panel eyebrow="Recent runs" title={`${runs.length} linked run(s)`}>
          <div className="run-list">
            {runs.map((run) => (
              <div className="run-card" key={run.id}>
                <h3>{run.title}</h3>
                <div className="run-meta">
                  <span>{new Date(run.createdAt).toLocaleString()}</span>
                  <span>{run.status}</span>
                </div>
                <Link className="inline-button" href={`/runs/${run.id}`}>
                  Open run
                </Link>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}
