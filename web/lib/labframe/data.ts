import "server-only";

import type {
  AnalysisRecord,
  AiModeRecord,
  BillingSnapshot,
  ConnectorRecord,
  ExperimentRecord,
  JourneyConfig,
  OnboardingSessionRecord,
  ProjectRecord,
  RunRecord,
  TemplateRecord,
  WorkspaceSnapshot
} from "@/lib/labframe/types";
import { loadLegacyWorkspaceSnapshot } from "@/lib/labframe/legacy-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type DatabaseRow = Record<string, unknown>;

function asString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function asStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function asObject(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function titleCase(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function mapExperiment(row: DatabaseRow): ExperimentRecord {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    name: asString(row.name),
    slug: asString(row.slug),
    description: asString(row.description),
    experimentType: asString(row.experiment_type),
    status:
      (asString(row.status) as ExperimentRecord["status"]) || "active",
    protocolSummary: asString(row.protocol_summary),
    tags: asStringArray(row.tags),
    runCount: typeof row.run_count === "number" ? row.run_count : 0,
    lastRunAt: typeof row.last_run_at === "string" ? row.last_run_at : undefined
  };
}

function mapAnalysis(row: DatabaseRow): AnalysisRecord {
  return {
    id: asString(row.id),
    runId: asString(row.run_id),
    summary: asString(row.summary),
    recommendations: asStringArray(row.recommendations),
    createdAt: asString(row.created_at),
    model: asString(row.model),
    status:
      (asString(row.status) as AnalysisRecord["status"]) || "completed"
  };
}

function mapConnector(row: DatabaseRow): ConnectorRecord {
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    name: asString(row.name),
    slug: asString(row.slug),
    connectorType: asString(row.connector_type),
    status:
      (asString(row.status) as ConnectorRecord["status"]) || "connected",
    lastSyncedAt: asString(row.last_synced_at) || undefined,
    lastError: asString(row.last_error) || undefined,
    linkedExperiments: asStringArray(row.linked_experiments),
    details: asString(row.details)
  };
}

function mapOnboarding(row: DatabaseRow): OnboardingSessionRecord {
  const transcriptSource = Array.isArray(row.transcript) ? row.transcript : [];
  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    status:
      (asString(row.status) as OnboardingSessionRecord["status"]) || "draft",
    transcript: transcriptSource
      .map((item) =>
        item && typeof item === "object"
          ? {
              role:
                (asString((item as DatabaseRow).role) as
                  | "assistant"
                  | "user") || "assistant",
              content: asString((item as DatabaseRow).content)
            }
          : null
      )
      .filter(
        (
          item
        ): item is { role: "assistant" | "user"; content: string } =>
          item !== null
      ),
    playbook: asStringArray(row.playbook),
    suggestedTemplates: asStringArray(row.suggested_templates),
    suggestedConnectors: asStringArray(row.suggested_connectors),
    updatedAt: asString(row.updated_at)
  };
}

function mapRun(row: DatabaseRow): RunRecord {
  const experiment = asObject(row.experiment);
  const artifactRows = Array.isArray(row.run_artifacts) ? row.run_artifacts : [];

  return {
    id: asString(row.id),
    workspaceId: asString(row.workspace_id),
    experimentId: asString(row.experiment_id),
    experimentName: asString(experiment.name, "Experiment"),
    experimentType: asString(row.experiment_type),
    status: (asString(row.status) as RunRecord["status"]) || "completed",
    source: (asString(row.source) as RunRecord["source"]) || "upload",
    title: asString(row.title, "Experiment run"),
    createdAt: asString(row.created_at),
    instrumentName: asString(row.instrument_name) || undefined,
    ownerName: asString(row.owner_name) || undefined,
    notes: asString(row.notes),
    tags: asStringArray(row.tags),
    params: asObject(row.params),
    results: asObject(row.results),
    parentRunId: asString(row.parent_run_id) || undefined,
    comparisonGroupId: asString(row.comparison_group_id) || undefined,
    projectId: asString(row.project_id) || undefined,
    artifacts: artifactRows.map((artifact) => {
      const record = asObject(artifact);
      return {
        id: asString(record.id),
        runId: asString(record.run_id),
        label: asString(record.label),
        kind: (asString(record.kind) as RunRecord["artifacts"][number]["kind"]) || "raw",
        path: asString(record.storage_path),
        signedUrl: asString(record.signed_url) || undefined,
        metadata: asObject(record.metadata)
      };
    }),
    analysesCount:
      typeof row.analyses_count === "number" ? row.analyses_count : 0
  };
}

export async function getWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return loadLegacyWorkspaceSnapshot();
  }

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    const legacy = await loadLegacyWorkspaceSnapshot();
    return {
      ...legacy,
      mode: "supabase",
      authRequired: true,
      viewer: {
        authenticated: false
      }
    };
  }

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("role, workspace:workspaces(*)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (!membership?.workspace) {
    const legacy = await loadLegacyWorkspaceSnapshot();
    return {
      ...legacy,
      mode: "supabase",
      authRequired: false,
      viewer: {
        id: user.id,
        email: user.email,
        authenticated: true
      },
      workspace: {
        ...legacy.workspace,
        id: "no-workspace",
        name: "No workspace yet",
        slug: "no-workspace",
        description:
          "You are signed in, but you have not joined a lab workspace yet. Accept an invite or ask an admin to create one.",
        activeExperiments: 0,
        activeRuns: 0,
        memberCount: 0
      },
      experiments: [],
      runs: [],
      analyses: [],
      connectors: [],
      onboardingSessions: []
    };
  }

  const workspace = asObject(
    Array.isArray(membership.workspace)
      ? membership.workspace[0]
      : membership.workspace
  );

  const [{ data: experiments }, { data: runs }, { data: analyses }, { data: connectors }, { data: onboardingSessions }, { count: memberCount }] =
    await Promise.all([
      supabase
        .from("experiments")
        .select("*")
        .eq("workspace_id", workspace.id)
        .order("updated_at", { ascending: false }),
      supabase
        .from("runs")
        .select("*, experiment:experiments(name), run_artifacts(*), analyses_count")
        .eq("workspace_id", workspace.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("analyses")
        .select("*")
        .eq("workspace_id", workspace.id)
        .order("created_at", { ascending: false })
        .limit(12),
      supabase
        .from("tool_connections")
        .select("*")
        .eq("workspace_id", workspace.id)
        .order("updated_at", { ascending: false }),
      supabase
        .from("onboarding_sessions")
        .select("*")
        .eq("workspace_id", workspace.id)
        .order("updated_at", { ascending: false })
        .limit(5),
      supabase
        .from("workspace_members")
        .select("*", { count: "exact", head: true })
        .eq("workspace_id", workspace.id)
    ]);

  const mappedExperiments = (experiments ?? []).map((row) =>
    mapExperiment(row as DatabaseRow)
  );
  const mappedRuns = (runs ?? []).map((row) => mapRun(row as DatabaseRow));
  const mappedAnalyses = (analyses ?? []).map((row) =>
    mapAnalysis(row as DatabaseRow)
  );
  const mappedConnectors = (connectors ?? []).map((row) =>
    mapConnector(row as DatabaseRow)
  );
  const mappedOnboarding = (onboardingSessions ?? []).map((row) =>
    mapOnboarding(row as DatabaseRow)
  );
  const latestOnboarding = mappedOnboarding[0];

  const templates: TemplateRecord[] = latestOnboarding
    ? latestOnboarding.suggestedTemplates.map((template, index) => ({
        id: `template-${index + 1}`,
        workspaceId: asString(workspace.id),
        name: template,
        source: index === 0 ? "lab" : "ai",
        description: `Generated from onboarding context for ${template}.`,
        experimentType: template,
        recommendedSections: [
          "Objective",
          "System / sample",
          "Controls",
          "Run history",
          "Results summary",
          "Next steps"
        ]
      }))
    : [];

  const sharedModes: AiModeRecord[] = [
    {
      id: "plan",
      label: "Plan Experiment",
      prompt:
        "Clarify the goal, stage, and constraints before proposing the experiment path.",
      outputs: ["Plan outline", "Checklist", "Risks"]
    },
    {
      id: "troubleshoot",
      label: "Troubleshoot",
      prompt:
        "Ask what failed, what changed, what controls were used, and rank likely causes.",
      outputs: ["Hypotheses", "Checks", "Next run changes"]
    },
    {
      id: "summarize",
      label: "Summarize Results",
      prompt: "Condense results, interpretation, and unresolved questions.",
      outputs: ["Summary", "Interpretation", "Open questions"]
    },
    {
      id: "protocol",
      label: "Draft Protocol",
      prompt: "Turn the project into an editable protocol draft.",
      outputs: ["Protocol", "Materials", "Controls"]
    },
    {
      id: "handoff",
      label: "Prepare Report/Handoff",
      prompt: "Prepare a PI-ready or teammate-ready project handoff.",
      outputs: ["Handoff", "Risks", "Next steps"]
    }
  ];

  const projects: ProjectRecord[] = mappedExperiments.map((experiment, index) => {
    const projectRuns = mappedRuns.filter((run) => run.experimentId === experiment.id);
    const latestRun = projectRuns[0];
    return {
      id: experiment.id,
      workspaceId: experiment.workspaceId,
      slug: experiment.slug,
      name: experiment.name,
      objective: experiment.description,
      experimentType: titleCase(experiment.experimentType || experiment.name),
      status: experiment.status,
      stage: latestRun ? `Latest run ${new Date(latestRun.createdAt).toLocaleDateString()}` : "Planning",
      source: index === 0 ? "ai-generated" : "lab-template",
      successDefinition:
        "Create a structured workspace that preserves context, logs work cleanly, and produces reusable outputs.",
      constraints: experiment.tags,
      priorAttempts: projectRuns.slice(0, 2).map((run) => run.notes).filter(Boolean),
      pinned: index < 2,
      archived: experiment.status === "archived",
      templateName: templates[index]?.name,
      aiModes: [...sharedModes],
      sections: [
        {
          id: `${experiment.id}-objective`,
          title: "Objective",
          summary: "Core experiment aim and definition of success.",
          items: [experiment.description]
        },
        {
          id: `${experiment.id}-protocol`,
          title: "Protocol / Context",
          summary: "Persisted setup from the experiment record.",
          items: [experiment.protocolSummary, ...experiment.tags]
        },
        {
          id: `${experiment.id}-history`,
          title: "Run History",
          summary: "Recent sessions and linked runs.",
          items: projectRuns.slice(0, 4).map((run) => run.title)
        }
      ],
      sessions: projectRuns.slice(0, 4).map((run, runIndex) => ({
        id: `session-${run.id}`,
        projectId: experiment.id,
        title: run.title,
        type: runIndex === 0 ? "analysis" : "run-log",
        status: run.status === "completed" ? "complete" : "active",
        updatedAt: run.createdAt,
        summary: run.notes || "No notes captured."
      })),
      nextSteps: [
        "Review the latest run and decide whether to regenerate the structure.",
        "Capture a concise summary for the next team update.",
        "Promote any stable structure into a reusable template."
      ],
      updatedAt: experiment.lastRunAt ?? new Date().toISOString()
    };
  });

  const billing: BillingSnapshot = {
    strategy: "Workspace-funded SaaS with usage caps",
    allowanceLabel: "Monthly allowance enabled",
    note:
      "Track usage by project, workspace, user, and feature before introducing more granular pricing.",
    plans: [
      {
        name: "Founder-funded pilot",
        audience: "Early labs",
        limit: "Low-friction access with strict internal guardrails"
      },
      {
        name: "Free trial with caps",
        audience: "New workspaces",
        limit: "Limited project generation, messages, and file analysis"
      },
      {
        name: "Paid workspace plan",
        audience: "Active labs",
        limit: "Shared allowance with admin visibility into usage"
      }
    ],
    usageByFeature: [
      { feature: "Project generation", usage: `${Math.max(projects.length, 1)} projects`, spendShare: "High" },
      { feature: "Troubleshooting", usage: `${mappedRuns.length} run-linked sessions`, spendShare: "Medium" },
      { feature: "Summaries", usage: `${mappedAnalyses.length} stored analyses`, spendShare: "Medium" }
    ]
  };

  return {
    mode: "supabase",
    authRequired: false,
    viewer: {
      id: user.id,
      email: user.email,
      name:
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : undefined,
      authenticated: true
    },
    workspace: {
      id: asString(workspace.id),
      name: asString(workspace.name),
      slug: asString(workspace.slug),
      domain: asString(workspace.domain, "Lab workspace"),
      description: asString(workspace.description),
      institution: asString(workspace.institution) || undefined,
      workspaceType:
        (asString(workspace.workspace_type) as "personal" | "lab") || "lab",
      memberCount: memberCount ?? 0,
      onboardingComplete: Boolean(workspace.onboarding_complete),
      activeExperiments: mappedExperiments.length,
      activeRuns: mappedRuns.length,
      alertsOpen: mappedConnectors.filter((item) => item.status !== "connected")
        .length
    },
    experiments: mappedExperiments,
    runs: mappedRuns,
    analyses: mappedAnalyses,
    connectors: mappedConnectors,
    onboardingSessions: mappedOnboarding,
    templates,
    projects,
    billing,
    journeyConfig: (await loadLegacyWorkspaceSnapshot()).journeyConfig
  };
}
