import type {
  AnalysisRecord,
  ConnectorRecord,
  ExperimentRecord,
  OnboardingSessionRecord,
  RunRecord,
  WorkspaceRecord,
  WorkspaceSnapshot
} from "@/lib/labframe/types";

export async function loadLegacyWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
  const workspace: WorkspaceRecord = {
    id: "legacy-workspace",
    name: "Labframe Demo Workspace",
    slug: "labframe-demo-workspace",
    domain: "Legacy workbench seeded workspace",
    description:
      "A polished static fallback used until Supabase is connected. It mirrors the current workbench ideas without reading files outside the Vercel project root.",
    memberCount: 1,
    onboardingComplete: true,
    activeExperiments: 2,
    activeRuns: 3,
    alertsOpen: 1
  };

  const experiments: ExperimentRecord[] = [
    {
      id: "legacy-exp-iv-curve",
      workspaceId: workspace.id,
      name: "IV Curve Sweep",
      slug: "iv-curve-sweep",
      description:
        "Baseline current/voltage sweep used to validate device behavior and capture context-rich run history.",
      experimentType: "iv_curve",
      status: "active",
      protocolSummary:
        "Sweep voltage while capturing current, notes, and any related artifact uploads.",
      tags: ["baseline", "electrochemistry"],
      runCount: 2,
      lastRunAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString()
    },
    {
      id: "legacy-exp-voltage-test",
      workspaceId: workspace.id,
      name: "Voltage Stability Check",
      slug: "voltage-stability-check",
      description:
        "Simple stability test for instrument health, drift monitoring, and quick onboarding demos.",
      experimentType: "voltage_test",
      status: "active",
      protocolSummary:
        "Capture stable voltage readings and annotate any anomalies or drift sources.",
      tags: ["health-check", "demo"],
      runCount: 1,
      lastRunAt: new Date(Date.now() - 1000 * 60 * 60 * 22).toISOString()
    }
  ];

  const runs: RunRecord[] = [
    {
      id: "legacy-run-001",
      workspaceId: workspace.id,
      experimentId: experiments[0].id,
      experimentName: experiments[0].name,
      experimentType: experiments[0].experimentType,
      status: "completed",
      source: "legacy",
      title: "IV curve baseline A",
      createdAt: new Date(Date.now() - 1000 * 60 * 65).toISOString(),
      instrumentName: "scope1",
      ownerName: "Legacy import",
      notes: "Baseline sweep with clean signal and no observed anomalies.",
      tags: ["baseline", "clean"],
      params: { voltage_start: 0, voltage_stop: 5, step: 0.5 },
      results: { resistance_ohms: 96.2, summary: "Stable sweep" },
      parentRunId: null,
      comparisonGroupId: "grp-iv-curve",
      projectId: "proj-iv-curve",
      artifacts: [
        {
          id: "legacy-artifact-001",
          runId: "legacy-run-001",
          label: "test_data.json",
          kind: "raw",
          path: "legacy-workbench/iv_curve/test_data.json"
        }
      ],
      analysesCount: 1
    },
    {
      id: "legacy-run-002",
      workspaceId: workspace.id,
      experimentId: experiments[0].id,
      experimentName: experiments[0].name,
      experimentType: experiments[0].experimentType,
      status: "completed",
      source: "legacy",
      title: "IV curve baseline B",
      createdAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
      instrumentName: "scope1",
      ownerName: "Legacy import",
      notes: "Second sweep with slightly noisier readings for comparison.",
      tags: ["baseline", "comparison"],
      params: { voltage_start: 0, voltage_stop: 5, step: 0.5 },
      results: { resistance_ohms: 98.7, summary: "Minor drift" },
      parentRunId: "legacy-run-001",
      comparisonGroupId: "grp-iv-curve",
      projectId: "proj-iv-curve",
      artifacts: [],
      analysesCount: 1
    },
    {
      id: "legacy-run-003",
      workspaceId: workspace.id,
      experimentId: experiments[1].id,
      experimentName: experiments[1].name,
      experimentType: experiments[1].experimentType,
      status: "running",
      source: "live",
      title: "Voltage stability monitor",
      createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
      instrumentName: "demo-mqtt-bridge",
      ownerName: "Demo operator",
      notes: "Live connector snapshot seeded into the product shell.",
      tags: ["live", "monitoring"],
      params: { target_voltage: 3.3, tolerance: 0.05 },
      results: {},
      parentRunId: null,
      comparisonGroupId: null,
      projectId: "proj-voltage-test",
      artifacts: [],
      analysesCount: 0
    }
  ];

  const analyses: AnalysisRecord[] = [
    {
      id: "legacy-analysis-001",
      runId: "legacy-run-001",
      summary:
        "Stable baseline run with a predictable resistance estimate and no sign of control-loop instability.",
      recommendations: [
        "Compare against the next sweep to catch drift early.",
        "Preserve the instrument setup as a reusable template.",
        "Upload the raw capture alongside the summary for future replay."
      ],
      createdAt: runs[0].createdAt,
      model: "legacy-results",
      status: "completed"
    },
    {
      id: "legacy-analysis-002",
      runId: "legacy-run-002",
      summary:
        "The comparison run shows a small upward resistance shift that could be instrumentation noise or a real trend.",
      recommendations: [
        "Run a third sweep under the same conditions.",
        "Watch for correlation with temperature or supply variation.",
        "Mark the deviation in the run trail for the team."
      ],
      createdAt: runs[1].createdAt,
      model: "legacy-results",
      status: "completed"
    }
  ];

  const connectors: ConnectorRecord[] = [
    {
      id: "legacy-connector-mqtt",
      workspaceId: workspace.id,
      name: "MQTT Telemetry Bridge",
      slug: "mqtt-telemetry-bridge",
      connectorType: "stream",
      status: "connected",
      lastSyncedAt: runs[2].createdAt,
      linkedExperiments: [experiments[0].name, experiments[1].name],
      details:
        "Represents the existing Python-side telemetry pipeline that keeps live lab context flowing into the product."
    },
    {
      id: "legacy-connector-import",
      workspaceId: workspace.id,
      name: "Legacy File Import",
      slug: "legacy-file-import",
      connectorType: "upload",
      status: "attention",
      lastSyncedAt: runs[0].createdAt,
      linkedExperiments: [experiments[0].name],
      details:
        "Represents old filesystem-backed workbench data that can be migrated into Supabase."
    }
  ];

  const onboardingSessions: OnboardingSessionRecord[] = [
    {
      id: "legacy-onboarding",
      workspaceId: workspace.id,
      status: "complete",
      transcript: [
        {
          role: "assistant",
          content:
            "Welcome to Labframe. I can see your lab uses both historical run files and a live telemetry bridge."
        },
        {
          role: "user",
          content:
            "Show me where to analyze, how to review history, and how to connect tools without losing experiment context."
        }
      ],
      playbook: [
        "Use Analyze to upload or attach live run context.",
        "Use Run Trail to compare repeated sweeps and inspect lineage.",
        "Use Connectors to keep live telemetry healthy and visible."
      ],
      suggestedTemplates: [experiments[0].name, experiments[1].name],
      suggestedConnectors: connectors.map((item) => item.name),
      updatedAt: runs[2].createdAt
    }
  ];

  return {
    mode: "legacy",
    authRequired: false,
    viewer: {
      authenticated: false,
      name: "Demo Viewer"
    },
    workspace,
    experiments,
    runs,
    analyses,
    connectors,
    onboardingSessions
  };
}
