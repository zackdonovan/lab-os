-- Agent memory layer
CREATE TABLE agent_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  session_id uuid REFERENCES agent_sessions(id) ON DELETE SET NULL,
  type text NOT NULL,
  -- experiment_result | error_fix | code_snippet | finding | model_checkpoint | dataset_info
  title text NOT NULL,
  content text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}',
  tags text[] NOT NULL DEFAULT '{}',
  importance int NOT NULL DEFAULT 3,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX agent_memories_project_type_idx ON agent_memories (project_id, type);
CREATE INDEX agent_memories_tags_idx ON agent_memories USING GIN (tags);
CREATE INDEX agent_memories_created_idx ON agent_memories (project_id, created_at DESC);

ALTER TABLE agent_memories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace members can manage memories"
  ON agent_memories FOR ALL
  USING (
    workspace_id IN (
      SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
    )
  );

-- Orchestrator sessions (meta-agent that manages a research agenda)
CREATE TABLE orchestrator_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title text NOT NULL,
  research_agenda text NOT NULL,
  status text NOT NULL DEFAULT 'planning',
  -- planning | awaiting_decomposition_approval | awaiting_spawn_approval
  -- | running | paused | complete | error
  research_questions jsonb NOT NULL DEFAULT '[]',
  -- [{id, question, status: pending|running|complete|skipped, session_id?, summary?}]
  synthesis text NOT NULL DEFAULT '',
  config jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE orchestrator_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace members can manage orchestrator sessions"
  ON orchestrator_sessions FOR ALL
  USING (
    workspace_id IN (
      SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
    )
  );

-- Async GPU job tracking
CREATE TABLE agent_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  step_id uuid NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  integration text NOT NULL DEFAULT 'modal',
  external_job_id text,
  status text NOT NULL DEFAULT 'pending',
  -- pending | submitted | running | complete | failed | cancelled
  code text NOT NULL,
  packages text[] NOT NULL DEFAULT '{}',
  config jsonb NOT NULL DEFAULT '{}',
  stdout text,
  stderr text,
  exit_code int,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX agent_jobs_active_idx ON agent_jobs (status) WHERE status IN ('submitted', 'running');

ALTER TABLE agent_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace members can manage agent jobs"
  ON agent_jobs FOR ALL
  USING (
    workspace_id IN (
      SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
    )
  );
