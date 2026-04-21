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
      "A polished lab workspace fallback used until Supabase is connected. It now mirrors a biology-first product flow instead of a generic experiment console.",
    institution: "Lopez Institute for Translational Immunology",
    workspaceType: "lab",
    memberCount: 4,
    onboardingComplete: true,
    activeExperiments: 3,
    activeRuns: 7,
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
            "Welcome to Labframe. I’ll turn your lab context into reusable project scaffolds, troubleshooting flows, and reporting defaults."
        },
        {
          role: "user",
          content:
            "We study immune cell activation, run flow cytometry and cytokine assays, and want concise checklists plus experiment logs."
        }
      ],
      answers: {
        researchArea: "Immune cell activation and assay development",
        experimentTypes: ["Flow cytometry", "Cytokine assay", "qPCR"],
        teamRoles: ["PI", "Postdoc", "Grad student", "Research technician"],
        institutionName: "Lopez Lab",
        preferredOutputStyle: "Concise checklists plus experiment logs",
        safetyNotes: "BSL-2 mammalian cell handling and donor sample traceability",
        instruments: ["CytoFLEX", "qPCR thermocycler", "CO2 incubator"]
      },
      playbook: [
        "Create one reusable project template for each recurring assay family.",
        "Keep each experiment as a separate project so troubleshooting history stays clean.",
        "Use session threads for run logs, PI updates, and troubleshooting instead of one endless chat."
      ],
      suggestedTemplates: [
        "qPCR assay optimization",
        "Flow cytometry activation panel",
        "Cell differentiation timeline"
      ],
      suggestedConnectors: ["CSV / FCS upload", "Protocol notes", "Instrument metadata sync"],
      updatedAt: runs[2].createdAt
    }
  ];

  const templates: TemplateRecord[] = [
    {
      id: "template-qpcr-opt",
      workspaceId: workspace.id,
      name: "qPCR assay optimization",
      source: "lab",
      description:
        "Template for primer iteration, controls, run history, and next-step suggestions.",
      experimentType: "qPCR",
      recommendedSections: [
        "Project objective",
        "Target genes",
        "Primer details",
        "Controls",
        "Troubleshooting log",
        "Run history"
      ]
    },
    {
      id: "template-flow-activation",
      workspaceId: workspace.id,
      name: "Flow cytometry activation panel",
      source: "ai",
      description:
        "Structured workspace for donor metadata, treatment groups, gating notes, and signal interpretation.",
      experimentType: "Flow cytometry",
      recommendedSections: [
        "Biological objective",
        "Donor/sample info",
        "Treatment conditions",
        "Controls",
        "Readouts",
        "Interpretation notes"
      ]
    },
    {
      id: "template-differentiation",
      workspaceId: workspace.id,
      name: "Cell differentiation timeline",
      source: "saved-project",
      description:
        "Daily schedule, checkpoint logging, deviation tracking, and handoff notes for longer culture workflows.",
      experimentType: "Cell culture",
      recommendedSections: [
        "Cell source",
        "Seeding conditions",
        "Media schedule",
        "Timeline checkpoints",
        "Observed deviations",
        "Analysis plan"
      ]
    }
  ];

  const sharedModes: AiModeRecord[] = [
    {
      id: "plan",
      label: "Plan Experiment",
      prompt:
        "Clarify goal, system, stage, and constraints before proposing an experiment structure.",
      outputs: ["Plan outline", "Checklist", "Risk notes"]
    },
    {
      id: "troubleshoot",
      label: "Troubleshoot",
      prompt:
        "Ask what failed, what changed, which controls were included, and rank likely causes.",
      outputs: ["Ranked hypotheses", "Recommended checks", "Next run changes"]
    },
    {
      id: "summarize",
      label: "Summarize Results",
      prompt: "Condense runs into findings, unresolved questions, and decisions.",
      outputs: ["Summary", "Interpretation", "Open questions"]
    },
    {
      id: "protocol",
      label: "Draft Protocol",
      prompt: "Turn project context into a concise, editable protocol draft.",
      outputs: ["Protocol steps", "Materials list", "Control checklist"]
    },
    {
      id: "handoff",
      label: "Prepare Report/Handoff",
      prompt: "Package the latest state for a PI meeting or teammate handoff.",
      outputs: ["Handoff notes", "Status update", "Next actions"]
    }
  ];

  const projects: ProjectRecord[] = [
    {
      id: "project-tcell-activation",
      workspaceId: workspace.id,
      slug: "t-cell-activation-condition-b",
      name: "T-cell activation condition B comparison",
      objective:
        "Test whether stimulation condition B improves T-cell activation compared with condition A across three donors.",
      experimentType: "Flow cytometry",
      status: "active",
      stage: "Week 2 comparison",
      source: "ai-generated",
      successDefinition:
        "Clear donor-level comparison with interpretable controls and a decision on whether condition B advances.",
      constraints: ["Three donor samples", "48-hour turnaround", "Limited repeat volume"],
      priorAttempts: ["Week 1 baseline run showed noisy controls", "Donor 2 had lower than expected signal"],
      pinned: true,
      archived: false,
      templateName: "Flow cytometry activation panel",
      aiModes: [...sharedModes],
      sections: [
        {
          id: "objective",
          title: "Objective",
          summary: "Define the activation comparison and what counts as a useful readout.",
          items: [
            "Compare condition A vs B across three donors",
            "Prioritize CD69 and cytokine readouts",
            "Prepare concise PI-ready summary"
          ]
        },
        {
          id: "samples",
          title: "Donor / Sample Info",
          summary: "Track donor metadata and handling notes.",
          items: ["Donors 1-3 logged", "PBMC thaw timing standardized", "Donor 2 flagged for lower viability"]
        },
        {
          id: "conditions",
          title: "Treatment Conditions",
          summary: "Keep conditions, controls, and timing visible.",
          items: ["Condition A reference", "Condition B candidate", "Unstimulated control", "Compensation controls"]
        },
        {
          id: "history",
          title: "Run History",
          summary: "Separate what happened in each run from the long-lived project memory.",
          items: ["Initial setup session", "Failed amplification follow-up", "Week 2 Ct comparison", "PI prep session"]
        }
      ],
      sessions: [
        {
          id: "session-activation-setup",
          projectId: "project-tcell-activation",
          title: "Initial setup",
          type: "setup",
          status: "complete",
          updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 28).toISOString(),
          summary: "Defined donors, controls, and expected activation readouts."
        },
        {
          id: "session-activation-troubleshoot",
          projectId: "project-tcell-activation",
          title: "Run 1 noisy controls",
          type: "run-log",
          status: "complete",
          updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 14).toISOString(),
          summary: "Captured low signal in donor 2 and proposed compensation checks."
        },
        {
          id: "session-activation-pi",
          projectId: "project-tcell-activation",
          title: "Prepare summary for PI meeting",
          type: "handoff",
          status: "active",
          updatedAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
          summary: "Need final donor comparison and next-step recommendation."
        }
      ],
      nextSteps: [
        "Re-run donor 2 with fresh compensation controls",
        "Summarize donor-level differences for the PI meeting",
        "Save final structure as a reusable activation template"
      ],
      updatedAt: new Date(Date.now() - 1000 * 60 * 90).toISOString()
    },
    {
      id: "project-qpcr-primer",
      workspaceId: workspace.id,
      slug: "qpcr-primer-optimization",
      name: "qPCR primer optimization",
      objective:
        "Optimize primer pairs and controls for stable amplification across control and stimulated samples.",
      experimentType: "qPCR",
      status: "active",
      stage: "Assay refinement",
      source: "lab-template",
      successDefinition:
        "Consistent amplification curves, acceptable control behavior, and a locked protocol version.",
      constraints: ["Current primer stock only", "One thermocycler available this week"],
      priorAttempts: ["Primer set B produced inconsistent Ct spread"],
      pinned: true,
      archived: false,
      templateName: "qPCR assay optimization",
      aiModes: [...sharedModes],
      sections: [
        {
          id: "targets",
          title: "Target Genes",
          summary: "Track genes, primer candidates, and expected behavior.",
          items: ["IFNG", "TNF", "GAPDH reference", "Primer set A vs B"]
        },
        {
          id: "controls",
          title: "Controls",
          summary: "Explicitly list positive, negative, and no-template controls.",
          items: ["No-template control", "Reference RNA", "Stimulated sample control"]
        },
        {
          id: "troubleshooting",
          title: "Troubleshooting Log",
          summary: "Capture recurring failure modes without losing context.",
          items: ["Inconsistent Ct spread in primer set B", "Melt curve drift in plate 3"]
        }
      ],
      sessions: [
        {
          id: "session-qpcr-setup",
          projectId: "project-qpcr-primer",
          title: "Initial assay setup",
          type: "setup",
          status: "complete",
          updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 46).toISOString(),
          summary: "Seeded target genes, primer sets, and control checklist."
        },
        {
          id: "session-qpcr-failed",
          projectId: "project-qpcr-primer",
          title: "Run 1 failed amplification",
          type: "analysis",
          status: "active",
          updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 7).toISOString(),
          summary: "Investigating primer mismatch vs reagent degradation."
        }
      ],
      nextSteps: [
        "Check primer concentration prep",
        "Compare amplification curves against the last successful plate",
        "Draft locked protocol once primer set is selected"
      ],
      updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 7).toISOString()
    },
    {
      id: "project-elisa-archive",
      workspaceId: workspace.id,
      slug: "elisa-optimization-archive",
      name: "ELISA optimization archive",
      objective: "Completed optimization workspace kept for future reuse.",
      experimentType: "ELISA",
      status: "archived",
      stage: "Complete",
      source: "prior-project",
      successDefinition: "Archived as a reusable template and historical reference.",
      constraints: [],
      priorAttempts: [],
      pinned: false,
      archived: true,
      templateName: "Saved ELISA optimization template",
      aiModes: [...sharedModes],
      sections: [
        {
          id: "archive-summary",
          title: "Results Summary",
          summary: "Final optimized conditions and known caveats.",
          items: ["Final wash conditions captured", "Archived for future assay setup"]
        }
      ],
      sessions: [
        {
          id: "session-elisa-closeout",
          projectId: "project-elisa-archive",
          title: "Final handoff",
          type: "handoff",
          status: "complete",
          updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 12).toISOString(),
          summary: "Shared final protocol and archived the project."
        }
      ],
      nextSteps: ["Reuse as template for future cytokine ELISA work"],
      updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 12).toISOString()
    }
  ];

  const billing: BillingSnapshot = {
    strategy: "Founder-funded pilot with workspace allowance",
    allowanceLabel: "1,200 AI actions / month for this workspace",
    note:
      "Labframe runs AI through the product backend, meters usage by workspace, user, project, and feature, and avoids bring-your-own-key in v1.",
    plans: [
      {
        name: "Solo researcher",
        audience: "Independent users validating one or two workflows",
        limit: "Monthly cap on project generation, messages, and file analysis"
      },
      {
        name: "Small lab team",
        audience: "PI plus students or technicians sharing templates and projects",
        limit: "Shared workspace allowance with member-level guardrails"
      },
      {
        name: "Enterprise / institution",
        audience: "Large labs or departments needing governance controls",
        limit: "Higher allowance, reporting, and optional BYO key later"
      }
    ],
    usageByFeature: [
      { feature: "Project generation", usage: "18 drafts this month", spendShare: "34% of spend" },
      { feature: "Troubleshooting", usage: "62 guided sessions", spendShare: "29% of spend" },
      { feature: "Summaries and handoffs", usage: "41 outputs", spendShare: "21% of spend" },
      { feature: "File analysis", usage: "14 uploads", spendShare: "16% of spend" }
    ]
  };

  const journeyConfig: JourneyConfig = {
    id: "legacy-journey",
    workspaceId: workspace.id,
    updatedAt: new Date().toISOString(),
    stages: [
      {
        id: "stage-entry",
        key: "workspace-entry",
        label: "Workspace Entry",
        description: "How new members join the workspace.",
        steps: [
          {
            id: "entry-personal",
            key: "personal-workspace",
            label: "Create personal workspace",
            description: "Start solo, graduate to a shared lab workspace later.",
            enabled: true
          },
          {
            id: "entry-lab",
            key: "lab-workspace",
            label: "Create lab workspace",
            description: "PI creates the workspace, then invites students and techs.",
            enabled: true
          },
          {
            id: "entry-invite",
            key: "join-by-invite",
            label: "Join by invite",
            description: "New members land in existing lab context via invite link.",
            enabled: false
          }
        ]
      },
      {
        id: "stage-orientation",
        key: "lab-orientation",
        label: "Lab Orientation",
        description: "Questions asked once to ground the AI in your lab context.",
        steps: [
          {
            id: "orient-area",
            key: "research-area",
            label: "Research area",
            description: "Primary domain, e.g. immune cell activation, CRISPR screening.",
            enabled: true,
            required: true
          },
          {
            id: "orient-types",
            key: "experiment-types",
            label: "Typical experiment types",
            description: "e.g. qPCR, flow cytometry, mammalian cell culture.",
            enabled: true,
            required: true
          },
          {
            id: "orient-roles",
            key: "team-roles",
            label: "Team roles",
            description: "PI, postdoc, grad students, technicians.",
            enabled: true
          },
          {
            id: "orient-institution",
            key: "institution-name",
            label: "Institution / lab name",
            description: "Used to personalize AI outputs.",
            enabled: true
          },
          {
            id: "orient-output",
            key: "output-style",
            label: "Preferred output style",
            description: "e.g. concise checklists, detailed protocols, bullet summaries.",
            enabled: true
          },
          {
            id: "orient-safety",
            key: "safety-notes",
            label: "Safety or compliance notes",
            description: "BSL level, IRB constraints, donor traceability requirements.",
            enabled: true
          },
          {
            id: "orient-instruments",
            key: "instruments",
            label: "Common instruments / platforms",
            description: "CytoFLEX, qPCR thermocycler, plate reader, etc.",
            enabled: true
          }
        ]
      },
      {
        id: "stage-intake",
        key: "experiment-intake",
        label: "New Experiment Intake",
        description: "Questions asked when starting a new AI-generated experiment.",
        steps: [
          {
            id: "intake-goal",
            key: "goal",
            label: "What are you trying to do?",
            description: "Freeform goal description to anchor the AI scaffold.",
            enabled: true,
            required: true
          },
          {
            id: "intake-system",
            key: "system-sample",
            label: "What system or sample are you working with?",
            description: "Cell type, organism, assay system, instrument.",
            enabled: true,
            required: true
          },
          {
            id: "intake-stage",
            key: "stage",
            label: "What stage are you in?",
            description: "Initial setup, optimization, troubleshooting, etc.",
            enabled: true
          },
          {
            id: "intake-constraints",
            key: "constraints",
            label: "What constraints do you have?",
            description: "Sample limits, time windows, instrument availability.",
            enabled: true
          },
          {
            id: "intake-prior",
            key: "prior-attempts",
            label: "What has already been tried?",
            description: "Prior runs, known failures, things to avoid repeating.",
            enabled: true
          },
          {
            id: "intake-success",
            key: "success-definition",
            label: "What does success look like?",
            description: "Defines the endpoint so the AI can tailor next steps.",
            enabled: true
          }
        ]
      },
      {
        id: "stage-sections",
        key: "experiment-sections",
        label: "Default Experiment Sections",
        description: "Sections scaffolded into every new experiment workspace.",
        steps: [
          {
            id: "section-objective",
            key: "objective",
            label: "Objective",
            description: "What the experiment is designed to answer.",
            enabled: true,
            required: true
          },
          {
            id: "section-samples",
            key: "samples",
            label: "Sample / System Info",
            description: "Sample metadata, donor notes, cell line details.",
            enabled: true
          },
          {
            id: "section-conditions",
            key: "conditions",
            label: "Conditions & Controls",
            description: "Treatment arms, control groups, and timing.",
            enabled: true,
            required: true
          },
          {
            id: "section-protocol",
            key: "protocol",
            label: "Protocol",
            description: "Step-by-step procedure and materials.",
            enabled: true
          },
          {
            id: "section-history",
            key: "experiment-log",
            label: "Experiment Log",
            description: "Running log of what happened in each work session.",
            enabled: true
          },
          {
            id: "section-results",
            key: "results",
            label: "Results Summary",
            description: "Interpreted findings with links to raw data.",
            enabled: true
          },
          {
            id: "section-troubleshooting",
            key: "troubleshooting",
            label: "Troubleshooting Log",
            description: "Failures, hypotheses, and resolved issues.",
            enabled: true
          },
          {
            id: "section-handoff",
            key: "handoff",
            label: "Handoff / Report",
            description: "PI-ready summary and next-step recommendations.",
            enabled: true
          }
        ]
      },
      {
        id: "stage-ai-modes",
        key: "ai-modes",
        label: "AI Modes",
        description: "Intentional AI behaviors available inside each experiment.",
        steps: [
          {
            id: "mode-plan",
            key: "plan",
            label: "Plan Experiment",
            description: "Clarify goal, system, stage, and constraints before proposing structure.",
            enabled: true,
            required: true
          },
          {
            id: "mode-troubleshoot",
            key: "troubleshoot",
            label: "Troubleshoot",
            description: "Ask what failed, what changed, rank likely causes.",
            enabled: true
          },
          {
            id: "mode-summarize",
            key: "summarize",
            label: "Summarize Results",
            description: "Condense sessions into findings and open questions.",
            enabled: true
          },
          {
            id: "mode-protocol",
            key: "protocol",
            label: "Draft Protocol",
            description: "Turn project context into a concise, editable protocol.",
            enabled: true
          },
          {
            id: "mode-handoff",
            key: "handoff",
            label: "Prepare Report / Handoff",
            description: "Package the latest state for a PI meeting or teammate.",
            enabled: true
          }
        ]
      },
      {
        id: "stage-sessions",
        key: "session-types",
        label: "Session Types",
        description: "Types of focused work threads that live inside an experiment.",
        steps: [
          {
            id: "session-setup",
            key: "setup",
            label: "Initial Setup",
            description: "First session to define goals, samples, and controls.",
            enabled: true
          },
          {
            id: "session-run-log",
            key: "run-log",
            label: "Experiment Log",
            description: "Document what happened during a work session.",
            enabled: true,
            required: true
          },
          {
            id: "session-analysis",
            key: "analysis",
            label: "Analysis",
            description: "Interpret results and compare across sessions.",
            enabled: true
          },
          {
            id: "session-handoff",
            key: "handoff",
            label: "Handoff / PI Prep",
            description: "Prepare a summary for a meeting or teammate transition.",
            enabled: true
          }
        ]
      }
    ]
  };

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
    onboardingSessions,
    templates,
    projects,
    billing,
    journeyConfig
  };
}
