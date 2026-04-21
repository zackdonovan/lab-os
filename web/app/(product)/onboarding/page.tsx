import { redirect } from "next/navigation";

import { OnboardingConcierge } from "@/components/onboarding/onboarding-concierge";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function OnboardingPage() {
  const snapshot = await getWorkspaceSnapshot();
  if (!snapshot.authRequired || !snapshot.viewer.authenticated) redirect("/sign-in");

  return (
    <div style={{ padding: "48px 48px 80px", minHeight: "100vh", background: "var(--bg)" }}>
      <div style={{ maxWidth: "680px", margin: "0 auto 32px" }}>
        <h1 style={{ fontSize: "1.8rem", fontWeight: 800, letterSpacing: "-0.03em", color: "var(--text)", margin: "0 0 6px" }}>
          Configure workspace
        </h1>
        <p style={{ color: "var(--muted)", fontSize: "0.92rem", margin: 0 }}>
          Help the AI understand your research context. Takes about 2 minutes.
        </p>
      </div>
      <OnboardingConcierge workspaceId={snapshot.workspace.id} />
    </div>
  );
}
