import { PageHeader } from "@/components/layout/page-header";
import { OnboardingConcierge } from "@/components/onboarding/onboarding-concierge";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function OnboardingPage() {
  const snapshot = await getWorkspaceSnapshot();

  return (
    <>
      <PageHeader
        eyebrow="Onboarding"
        title="AI workspace setup"
        description="Capture the lab’s tools, experiment patterns, failure modes, and desired outputs so the product can turn them into templates, connectors, and operating guidance."
      />
      <OnboardingConcierge
        workspaceId={snapshot.workspace.id}
        session={snapshot.onboardingSessions[0]}
      />
    </>
  );
}
