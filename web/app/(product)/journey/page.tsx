import { PageHeader } from "@/components/layout/page-header";
import { JourneyConfigurator } from "@/components/journey/journey-configurator";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function JourneyPage() {
  const snapshot = await getWorkspaceSnapshot();

  return (
    <>
      <PageHeader
        eyebrow="Journey"
        title="Customize your workspace journey"
        description="Toggle and rename every step a workspace member sees — from how they join, to what questions are asked when starting an experiment, to which AI modes are available. Changes apply to all new members and experiments."
      />
      <JourneyConfigurator
        journeyConfig={snapshot.journeyConfig}
        workspaceId={snapshot.workspace.id}
      />
    </>
  );
}
