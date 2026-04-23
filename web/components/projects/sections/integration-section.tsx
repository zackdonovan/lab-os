"use client";

import { ExperimentLogSection } from "@/components/projects/sections/experiment-log-section";
import { getIntegrationBySlug } from "@/lib/labframe/integrations";
import type { ProjectSectionRecord } from "@/lib/labframe/types";

type IntegrationSectionProps = {
  projectId: string;
  section: ProjectSectionRecord;
  activityLabel: string;
  projectContext?: string;
};

export function IntegrationSection({
  projectId,
  section,
  activityLabel,
  projectContext,
}: IntegrationSectionProps) {
  const integration = getIntegrationBySlug(section.integrationSlug);

  if (!integration) {
    return (
      <div className="pw-section-analysis">
        <p className="pw-section-summary">
          This integration section was added before its catalog entry was available.
        </p>
        <ExperimentLogSection
          projectId={projectId}
          activityLabel={activityLabel}
          projectContext={projectContext}
          sectionId={section.id}
          integrationSlug={section.integrationSlug}
        />
      </div>
    );
  }

  return (
    <div className="intg-shell">
      <div className="intg-overview">
        <div className="intg-overview-copy">
          <p className="pw-section-summary">{section.summary || integration.description}</p>
          <div className="intg-badge-row">
            <span className="intg-badge">{integration.category}</span>
            <span className="intg-badge">{integration.platformShape}</span>
            {integration.launchWave && <span className="intg-badge intg-badge-accent">Launch wave</span>}
          </div>
        </div>
        <div className="intg-score-grid">
          <div className="intg-score-card">
            <span>Demand</span>
            <strong>{integration.demandScore}/10</strong>
          </div>
          <div className="intg-score-card">
            <span>Effort</span>
            <strong>{integration.effortScore}/10</strong>
          </div>
          <div className="intg-score-card">
            <span>Differentiation</span>
            <strong>{integration.differentiationScore}/10</strong>
          </div>
        </div>
      </div>

      <div className="intg-meta-grid">
        <div className="intg-meta-card">
          <span className="intg-meta-label">Recommended for</span>
          <p>{integration.recommendedFor}</p>
        </div>
        <div className="intg-meta-card">
          <span className="intg-meta-label">Focus areas</span>
          <ul>
            {integration.focusAreas.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="intg-meta-card">
          <span className="intg-meta-label">Accepted data</span>
          <ul>
            {integration.acceptedData.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>

      <ExperimentLogSection
        projectId={projectId}
        activityLabel={activityLabel}
        projectContext={projectContext}
        sectionId={section.id}
        integrationSlug={integration.slug}
        recordLabel={integration.runLabel}
        recordLabelPlural={integration.runLabelPlural}
        acceptedData={integration.acceptedData}
        suggestedFields={integration.suggestedFields}
      />
    </div>
  );
}
