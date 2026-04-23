-- Original schema (idempotent for re-application — new project-scoped RLS
-- is created in 20260427_project_first.sql once project_members exists).
CREATE TABLE IF NOT EXISTS agent_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  title text NOT NULL,
  goal text NOT NULL,
  status text NOT NULL DEFAULT 'idle',
  integration text NOT NULL DEFAULT 'vercel-sandbox',
  context_run_ids uuid[] NOT NULL DEFAULT '{}',
  config jsonb NOT NULL DEFAULT '{}',
  iteration_count int NOT NULL DEFAULT 0,
  max_iterations int NOT NULL DEFAULT 5,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  step_number int NOT NULL,
  type text NOT NULL,
  title text,
  content text,
  tool_input jsonb,
  run_id uuid REFERENCES experiment_runs(id),
  sandbox_result jsonb,
  approval_status text NOT NULL DEFAULT 'auto',
  approved_content text,
  approved_at timestamptz,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE agent_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_steps ENABLE ROW LEVEL SECURITY;

-- Drop any legacy workspace-scoped policies. The project-scoped replacements
-- are created later in 20260427 once project_members exists.
DROP POLICY IF EXISTS "workspace members can manage agent sessions" ON agent_sessions;
DROP POLICY IF EXISTS "workspace members can manage agent steps" ON agent_steps;
