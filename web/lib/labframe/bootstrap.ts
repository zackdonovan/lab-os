import "server-only";

import { createId, slugify } from "@/lib/labframe/helpers";
import type { WorkspaceRecord } from "@/lib/labframe/types";

type BootstrapWorkspaceInput = {
  userId: string;
  email: string;
  fullName?: string;
};

type BootstrapWorkspaceResult = {
  workspace: WorkspaceRecord;
  created: boolean;
};

function demoWorkspaceName(email: string, fullName?: string) {
  if (fullName) {
    return `${fullName}'s Lab`;
  }

  const prefix = email.split("@")[0] || "Test";
  return `${prefix}'s Lab`;
}

export async function bootstrapWorkspaceForUser(
  admin: NonNullable<ReturnType<typeof import("@/lib/supabase/admin").createSupabaseAdminClient>>,
  input: BootstrapWorkspaceInput,
  allowSelfServe: boolean
): Promise<BootstrapWorkspaceResult | null> {
  const { data: membership } = await admin
    .from("workspace_members")
    .select("workspace:workspaces(*)")
    .eq("user_id", input.userId)
    .limit(1)
    .maybeSingle();

  const existingWorkspace = Array.isArray(membership?.workspace)
    ? membership.workspace[0]
    : membership?.workspace;

  if (existingWorkspace) {
    const workspace = existingWorkspace as {
      id: string;
      name: string;
      slug: string;
      domain: string;
      description: string;
      onboarding_complete: boolean;
    };

    return {
      created: false,
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        domain: workspace.domain,
        description: workspace.description,
        memberCount: 1,
        onboardingComplete: Boolean(workspace.onboarding_complete),
        activeExperiments: 0,
        activeRuns: 0,
        alertsOpen: 0
      }
    };
  }

  if (!allowSelfServe) {
    return null;
  }

  const workspaceId = createId("workspace");
  const name = demoWorkspaceName(input.email, input.fullName);
  const slug = `${slugify(name)}-${input.userId.slice(0, 8)}`;
  const now = new Date().toISOString();

  await admin.from("workspaces").insert({
    id: workspaceId,
    name,
    slug,
    domain: "Self-serve test workspace",
    description:
      "Created automatically for a new signed-in user so the app can be tested without an invite.",
    onboarding_complete: false,
    created_by: input.userId
  });

  await admin.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: input.userId,
    role: "owner"
  });

  const templateId = createId("template");
  await admin.from("experiment_templates").insert({
    id: templateId,
    workspace_id: workspaceId,
    name: "Quick demo run",
    slug: "quick-demo-run",
    experiment_type: "demo",
    description: "Starter template created during test signup.",
    protocol_schema: {},
    default_params: { voltage: 3.3 },
    notes: "Use this to verify the Analyze, History, and Run detail pages."
  });

  const experimentId = createId("experiment");
  await admin.from("experiments").insert({
    id: experimentId,
    workspace_id: workspaceId,
    template_id: templateId,
    name: "Quick demo run",
    slug: "quick-demo-run",
    experiment_type: "demo",
    description: "Seeded experiment for testing the app without invites.",
    status: "active",
    protocol_summary:
      "A starter experiment that proves the product flow from sign-up to analysis.",
    tags: ["demo", "seeded"],
    run_count: 1,
    last_run_at: now,
    created_by: input.userId
  });

  const runId = createId("run");
  await admin.from("runs").insert({
    id: runId,
    workspace_id: workspaceId,
    experiment_id: experimentId,
    experiment_type: "demo",
    title: "Seeded demo run",
    source: "legacy",
    status: "completed",
    notes: "Automatically created so the product has something to analyze.",
    params: { voltage: 3.3, duration_s: 10 },
    results: { summary: "Seeded demo run" },
    tags: ["demo", "seeded"],
    owner_name: input.email,
    created_by: input.userId
  });

  await admin.from("analyses").insert({
    id: createId("analysis"),
    workspace_id: workspaceId,
    experiment_id: experimentId,
    run_id: runId,
    summary:
      "Seeded analysis for the demo workspace. You can replace this with a real analysis after uploading data.",
    recommendations: [
      "Upload your own file in Analyze.",
      "Try the Run Trail filters and comparison view.",
      "Add a real connector once you're ready."
    ],
    model: "seeded-demo",
    status: "completed",
    created_by: input.userId
  });

  await admin.from("tool_connections").insert({
    id: createId("connector"),
    workspace_id: workspaceId,
    name: "Demo MQTT Bridge",
    slug: "demo-mqtt-bridge",
    connector_type: "stream",
    status: "connected",
    details: "Seeded connector for a first successful test experience.",
    linked_experiments: ["Quick demo run"],
    last_synced_at: now,
    created_by: input.userId
  });

  await admin.from("onboarding_sessions").insert({
    id: createId("onboarding"),
    workspace_id: workspaceId,
    created_by: input.userId,
    status: "complete",
    transcript: [
      {
        role: "assistant",
        content:
          "I created a starter workspace so you can test Labframe without needing an invite."
      },
      {
        role: "user",
        content:
          "I want to sign in normally and immediately use the app."
      }
    ],
    playbook: [
      "Sign in normally with email and password.",
      "Open Analyze to upload or inspect a seeded run.",
      "Use History and Connectors to explore the product flow."
    ],
    suggested_templates: ["Quick demo run"],
    suggested_connectors: ["Demo MQTT Bridge"]
  });

  return {
    created: true,
    workspace: {
      id: workspaceId,
      name,
      slug,
      domain: "Self-serve test workspace",
      description:
        "Created automatically for a new signed-in user so the app can be tested without an invite.",
      memberCount: 1,
      onboardingComplete: false,
      activeExperiments: 1,
      activeRuns: 1,
      alertsOpen: 0
    }
  };
}
