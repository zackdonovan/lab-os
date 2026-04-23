-- Allow cancelling running Modal jobs
alter table public.agent_jobs
  add column if not exists cancel_requested boolean not null default false;

-- Project integrations (GitHub, etc.)
create table if not exists public.project_integrations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.experiments(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  type text not null,                              -- 'github', future: 'gitlab', 'huggingface'
  config jsonb not null default '{}'::jsonb,       -- {owner, repo, branch, encrypted_pat, installation_id}
  status text not null default 'connected',        -- 'connected' | 'disconnected' | 'error'
  onboarding_session_id uuid references public.agent_sessions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_integrations_project on public.project_integrations(project_id);
create index if not exists idx_project_integrations_type on public.project_integrations(type);

alter table public.project_integrations enable row level security;

create policy "members can read integrations" on public.project_integrations
  for select using (workspace_id in (select workspace_id from public.workspace_members where user_id = auth.uid()));

create policy "members can write integrations" on public.project_integrations
  for all using (workspace_id in (select workspace_id from public.workspace_members where user_id = auth.uid()))
  with check (workspace_id in (select workspace_id from public.workspace_members where user_id = auth.uid()));

-- Repo context cards produced by the onboarding agent
create table if not exists public.repo_context_cards (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.experiments(id) on delete cascade,
  integration_id uuid not null references public.project_integrations(id) on delete cascade,
  markdown text not null default '',
  inventory jsonb not null default '{}'::jsonb,    -- file tree with summaries
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_repo_context_cards_project on public.repo_context_cards(project_id);

alter table public.repo_context_cards enable row level security;

create policy "members can read repo cards" on public.repo_context_cards
  for select using (project_id in (
    select id from public.experiments e
    where e.workspace_id in (select workspace_id from public.workspace_members where user_id = auth.uid())
  ));

create policy "members can write repo cards" on public.repo_context_cards
  for all using (project_id in (
    select id from public.experiments e
    where e.workspace_id in (select workspace_id from public.workspace_members where user_id = auth.uid())
  ))
  with check (project_id in (
    select id from public.experiments e
    where e.workspace_id in (select workspace_id from public.workspace_members where user_id = auth.uid())
  ));

-- Clarification requests from subagents back to the orchestrator / user
create table if not exists public.agent_clarifications (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.agent_sessions(id) on delete cascade,
  question text not null,
  answer text,
  answered_by text,                                -- 'user' | 'orchestrator'
  created_at timestamptz not null default now(),
  answered_at timestamptz
);

create index if not exists idx_agent_clarifications_session on public.agent_clarifications(session_id);
