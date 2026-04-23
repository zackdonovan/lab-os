export type Viewer = {
  id?: string;
  email?: string;
  name?: string;
  authenticated: boolean;
};

export type ProjectMemberRole = "owner" | "admin" | "member";

export type ProjectMemberRecord = {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectMemberRole;
  email?: string;
  fullName?: string;
  createdAt: string;
};

export type ProjectInviteRecord = {
  id: string;
  projectId: string;
  email: string;
  role: ProjectMemberRole;
  status: "pending" | "accepted" | "revoked" | "expired";
  token: string;
  createdAt: string;
  expiresAt?: string;
};

export type ProjectSummary = {
  id: string;
  name: string;
  slug: string;
  experimentType: string;
  status: "draft" | "active" | "archived";
  description: string;
  ownerUserId: string;
  memberCount: number;
  lastActivityAt: string;
  createdAt: string;
  metadata: Record<string, unknown>;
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
  projectId: string;
  title: string;
  description: string;
  status: "draft" | "complete" | "failed";
  createdAt: string;
  updatedAt: string;
  sectionId?: string | null;
  integrationSlug?: string | null;
  metrics: Record<string, unknown>;
  protocolSnapshot: Record<string, unknown>;
  aiAnalysis?: string | null;
  aiAnalysisStatus: "none" | "pending" | "complete" | "failed";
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
  | "literature"
  | "integration";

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
  integrationSlug?: string;
  integrationCategory?: string;
  config?: Record<string, unknown>;
};

export type AiModeRecord = {
  id: string;
  label: string;
  prompt: string;
  outputs: string[];
};

export type ProjectRecord = {
  id: string;
  slug: string;
  name: string;
  ownerUserId: string;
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
  labTag?: string;
  aiModes: AiModeRecord[];
  sections: ProjectSectionRecord[];
  nextSteps: string[];
  members: ProjectMemberRecord[];
  updatedAt: string;
};

export type AgentStepType =
  | "think"
  | "propose_experiment"
  | "write_code"
  | "run_code"
  | "submit_job"
  | "analyze"
  | "propose_iteration"
  | "propose_section"
  | "conclude"
  | "user_message";

export type ProjectAutonomy = "advise" | "suggest" | "do";

export type SectionProposalRecord = {
  id: string;
  projectId: string;
  sessionId: string | null;
  title: string;
  summary: string;
  sectionType: SectionType;
  items: string[];
  integrationSlug?: string | null;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
};

export type AgentSessionStatus =
  | "idle"
  | "running"
  | "running_async"
  | "awaiting_approval"
  | "complete"
  | "stopped"
  | "error";

export type AgentStepRecord = {
  id: string;
  sessionId: string;
  stepNumber: number;
  type: AgentStepType;
  title: string | null;
  content: string | null;
  toolInput: Record<string, unknown> | null;
  runId: string | null;
  sandboxResult: {
    stdout: string;
    stderr: string;
    exitCode: number;
    success: boolean;
  } | null;
  approvalStatus: "auto" | "pending" | "approved" | "edited" | "skipped";
  approvedContent: string | null;
  approvedAt: string | null;
  status: "pending" | "running" | "complete" | "failed";
  createdAt: string;
};

export type AgentSessionRecord = {
  id: string;
  projectId: string;
  title: string;
  goal: string;
  status: AgentSessionStatus;
  integration: string;
  contextRunIds: string[];
  config: Record<string, unknown>;
  iterationCount: number;
  maxIterations: number;
  createdAt: string;
  updatedAt: string;
  steps: AgentStepRecord[];
};

// ── Memory layer ─────────────────────────────────────────────────────────────

export type MemoryType =
  | "experiment_result"
  | "error_fix"
  | "code_snippet"
  | "finding"
  | "model_checkpoint"
  | "dataset_info";

export type MemoryRecord = {
  id: string;
  projectId: string;
  sessionId: string | null;
  type: MemoryType;
  title: string;
  content: string;
  data: Record<string, unknown>;
  tags: string[];
  importance: number;
  createdAt: string;
};

// ── Orchestrator ──────────────────────────────────────────────────────────────

export type OrchestratorStatus =
  | "planning"
  | "awaiting_decomposition_approval"
  | "awaiting_spawn_approval"
  | "running"
  | "paused"
  | "complete"
  | "error";

export type ResearchQuestion = {
  id: string;
  question: string;
  status: "pending" | "running" | "complete" | "skipped";
  dependsOn?: string[];
  role?: "data_prep" | "training" | "eval" | "analysis";
  integration?: "vercel-sandbox" | "modal";
  sessionId?: string;
  summary?: string;
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
};

export type OrchestratorSessionRecord = {
  id: string;
  projectId: string;
  title: string;
  researchAgenda: string;
  status: OrchestratorStatus;
  researchQuestions: ResearchQuestion[];
  synthesis: string;
  config: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

// ── Async GPU jobs ────────────────────────────────────────────────────────────

export type AgentJobStatus =
  | "pending"
  | "submitted"
  | "running"
  | "complete"
  | "failed"
  | "cancelled";

export type AgentJobRecord = {
  id: string;
  sessionId: string;
  stepId: string;
  integration: string;
  externalJobId: string | null;
  status: AgentJobStatus;
  code: string;
  packages: string[];
  config: Record<string, unknown>;
  stdout: string | null;
  stderr: string | null;
  exitCode: number | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

// ── User credentials ──────────────────────────────────────────────────────────

export type UserCredentialRecord = {
  id: string;
  userId: string;
  provider: string;
  label: string;
  config: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};
