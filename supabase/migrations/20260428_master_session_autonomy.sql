-- Phase 1 UX: master session model + autonomy dial + section proposals.

-- Every project has one long-lived "master" agent session that is the
-- canonical chat surface for the project. Sub-sessions branch off it
-- (parent_session_id) for autonomous / scoped work.
alter table public.agent_sessions
  add column if not exists is_master boolean not null default false,
  add column if not exists parent_session_id uuid references public.agent_sessions(id) on delete set null;

create unique index if not exists agent_sessions_one_master_per_project
  on public.agent_sessions (project_id)
  where is_master = true;

create index if not exists agent_sessions_parent_idx
  on public.agent_sessions (parent_session_id)
  where parent_session_id is not null;

-- Section proposals: the agent can propose a new section via its tools.
-- A section stays "proposed" until the user approves it; approval moves it
-- into experiments.metadata.sections[].
create table if not exists public.section_proposals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.experiments(id) on delete cascade,
  session_id uuid references public.agent_sessions(id) on delete set null,
  title text not null,
  summary text not null default '',
  section_type text not null default 'notes',
  items text[] not null default '{}',
  integration_slug text,
  status text not null default 'pending',
  -- pending | approved | rejected
  proposed_by_step_id uuid references public.agent_steps(id) on delete set null,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists section_proposals_project_status_idx
  on public.section_proposals (project_id, status, created_at desc);

alter table public.section_proposals enable row level security;

drop policy if exists "project members manage section proposals" on public.section_proposals;
create policy "project members manage section proposals"
  on public.section_proposals for all
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));
