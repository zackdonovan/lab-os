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
  playbook: string[];
  suggestedTemplates: string[];
  suggestedConnectors: string[];
  updatedAt: string;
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
};
