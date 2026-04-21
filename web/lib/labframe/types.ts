export type Viewer = {
  id?: string;
  email?: string;
  name?: string;
  authenticated: boolean;
};

export type WorkspaceRecord = {
  id: string;
  name: string;
  slug: string;
  domain: string;
  description: string;
  institution?: string;
  workspaceType?: "personal" | "lab";
  memberCount: number;
  onboardingComplete: boolean;
  activeExperiments: number;
  activeRuns: number;
  alertsOpen: number;
};

export type ExperimentRecord = {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  description: string;
  experimentType: string;
  status: "draft" | "active" | "archived";
  protocolSummary: string;
  tags: string[];
  runCount: number;
  lastRunAt?: string;
};

export type RunArtifact = {
  id: string;
  runId: string;
  label: string;
  kind: "raw" | "derived" | "preview" | "report";
  path: string;
  sizeBytes?: number;
  signedUrl?: string;
  metadata?: Record<string, unknown>;
};

export type RunRecord = {
  id: string;
  workspaceId: string;
  experimentId: string;
  experimentName: string;
  experimentType: string;
  status: "queued" | "running" | "completed" | "failed";
  source: "upload" | "live" | "legacy";
  title: string;
  createdAt: string;
  instrumentName?: string;
  ownerName?: string;
  notes: string;
  tags: string[];
  params: Record<string, unknown>;
  results: Record<string, unknown>;
  parentRunId?: string | null;
  comparisonGroupId?: string | null;
  projectId?: string | null;
  artifacts: RunArtifact[];
  analysesCount: number;
};

export type AnalysisRecord = {
  id: string;
  runId: string;
  summary: string;
  recommendations: string[];
  createdAt: string;
  model?: string;
  status: "completed" | "failed" | "queued";
};

export type ConnectorRecord = {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  connectorType: string;
  status: "connected" | "attention" | "offline";
  lastSyncedAt?: string;
  lastError?: string;
  linkedExperiments: string[];
  details: string;
};

export type OnboardingSessionRecord = {
  id: string;
  workspaceId: string;
  status: "draft" | "active" | "complete";
  transcript: Array<{ role: "assistant" | "user"; content: string }>;
  answers?: {
    researchArea?: string;
    experimentTypes?: string[];
    teamRoles?: string[];
    institutionName?: string;
    preferredOutputStyle?: string;
    safetyNotes?: string;
    instruments?: string[];
  };
  playbook: string[];
  suggestedTemplates: string[];
  suggestedConnectors: string[];
  updatedAt: string;
};

export type TemplateRecord = {
  id: string;
  workspaceId: string;
  name: string;
  source: "lab" | "ai" | "saved-project";
  description: string;
  experimentType: string;
  recommendedSections: string[];
};

export type SectionType =
  | "objective"
  | "data-log"
  | "analysis"
  | "protocol"
  | "corpus"
  | "results"
  | "notes"
  | "timeline"
  | "literature";

export type DataEntry = {
  id: string;
  ts: string;
  text: string;
  tags?: string[];
};

export type ProjectSectionRecord = {
  id: string;
  title: string;
  sectionType?: SectionType;
  summary: string;
  items: string[];
  entries?: DataEntry[];
};

export type ProjectSessionRecord = {
  id: string;
  projectId: string;
  title: string;
  type: "setup" | "run-log" | "analysis" | "handoff";
  status: "active" | "complete";
  updatedAt: string;
  summary: string;
};

export type AiModeRecord = {
  id: string;
  label: string;
  prompt: string;
  outputs: string[];
};

export type ProjectRecord = {
  id: string;
  workspaceId: string;
  slug: string;
  name: string;
  objective: string;
  experimentType: string;
  status: "draft" | "active" | "archived";
  stage: string;
  source: "blank" | "ai-generated" | "prior-project" | "lab-template";
  successDefinition: string;
  constraints: string[];
  priorAttempts: string[];
  pinned: boolean;
  archived: boolean;
  templateName?: string;
  aiModes: AiModeRecord[];
  sections: ProjectSectionRecord[];
  sessions: ProjectSessionRecord[];
  nextSteps: string[];
  updatedAt: string;
};

export type JourneyStep = {
  id: string;
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  required?: boolean;
  customLabel?: string;
};

export type JourneyStage = {
  id: string;
  key: string;
  label: string;
  description: string;
  steps: JourneyStep[];
};

export type JourneyConfig = {
  id: string;
  workspaceId: string;
  stages: JourneyStage[];
  updatedAt: string;
};

export type BillingSnapshot = {
  strategy: string;
  allowanceLabel: string;
  note: string;
  plans: Array<{
    name: string;
    audience: string;
    limit: string;
  }>;
  usageByFeature: Array<{
    feature: string;
    usage: string;
    spendShare: string;
  }>;
};

export type WorkspaceSnapshot = {
  mode: "legacy" | "supabase";
  authRequired: boolean;
  viewer: Viewer;
  workspace: WorkspaceRecord;
  experiments: ExperimentRecord[];
  runs: RunRecord[];
  analyses: AnalysisRecord[];
  connectors: ConnectorRecord[];
  onboardingSessions: OnboardingSessionRecord[];
  templates: TemplateRecord[];
  projects: ProjectRecord[];
  billing: BillingSnapshot;
  journeyConfig: JourneyConfig;
};
