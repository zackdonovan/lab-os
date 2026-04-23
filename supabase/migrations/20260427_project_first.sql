-- Project-first refactor: remove the workspace layer entirely.
-- Projects become the top-level unit, owned by a user and optionally shared via project_members.
-- This migration drops legacy workspace tables + the legacy runs/analyses/templates layer,
-- then re-points every surviving table to project-based ownership and RLS.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Tear down everything that was workspace-scoped.
-- ─────────────────────────────────────────────────────────────────────────────

-- Drop RLS policies we know about up-front so column drops don't trip on them.
do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and (
        policyname ilike '%workspace%'
        or policyname = 'members can read integrations'
        or policyname = 'members can write integrations'
        or policyname = 'members can read repo cards'
        or policyname = 'members can write repo cards'
      )
  loop
    execute format('drop policy if exists %I on %I.%I',
                   pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

-- Storage policies (private artifacts bucket was workspace-keyed)
drop policy if exists "workspace members can read private artifacts" on storage.objects;
drop policy if exists "workspace members can upload private artifacts" on storage.objects;
drop policy if exists "workspace members can update private artifacts" on storage.objects;
drop policy if exists "workspace members can delete private artifacts" on storage.objects;

-- Legacy tables (pre-project-first product iteration).
drop table if exists public.run_events cascade;
drop table if exists public.analyses cascade;
drop table if exists public.run_artifacts cascade;
drop table if exists public.runs cascade;
drop table if exists public.experiment_templates cascade;
drop table if exists public.tool_connections cascade;
drop table if exists public.project_sessions cascade;
drop table if exists public.onboarding_sessions cascade;

-- Workspace membership layer.
drop table if exists public.workspace_invites cascade;
drop table if exists public.workspace_members cascade;

-- Legacy helper functions — replaced below with project-scoped versions.
drop function if exists public.is_workspace_member(uuid) cascade;
drop function if exists public.is_workspace_admin(uuid) cascade;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Re-point surviving tables off workspace_id.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.experiments
  add column if not exists owner_user_id uuid references public.profiles(id) on delete cascade;

-- Backfill owner from created_by (we are authorised to discard non-backfillable rows).
update public.experiments set owner_user_id = created_by where owner_user_id is null;
delete from public.experiments where owner_user_id is null;

alter table public.experiments alter column owner_user_id set not null;
alter table public.experiments drop column if exists workspace_id;
-- The old unique constraint was (workspace_id, slug); drop it if it lingers.
alter table public.experiments drop constraint if exists experiments_workspace_id_slug_key;
create unique index if not exists experiments_owner_slug_idx
  on public.experiments (owner_user_id, slug);

alter table public.experiment_runs          drop column if exists workspace_id;
alter table public.run_files                drop column if exists workspace_id;
alter table public.agent_sessions           drop column if exists workspace_id;
alter table public.agent_jobs               drop column if exists workspace_id;
alter table public.agent_memories           drop column if exists workspace_id;
alter table public.orchestrator_sessions    drop column if exists workspace_id;
alter table public.project_integrations     drop column if exists workspace_id;

-- Finally, the workspaces table itself.
drop table if exists public.workspaces cascade;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Project membership + invite tables.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.experiments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role member_role not null default 'member',
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (project_id, user_id)
);

create index if not exists project_members_user_idx on public.project_members(user_id);

create table if not exists public.project_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.experiments(id) on delete cascade,
  email text not null,
  role member_role not null default 'member',
  token uuid not null default gen_random_uuid(),
  status invite_status not null default 'pending',
  invited_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (project_id, email, status),
  unique (token)
);

-- Auto-seed the creator as an owner member when a project is inserted.
create or replace function public.seed_project_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.project_members (project_id, user_id, role)
  values (new.id, new.owner_user_id, 'owner')
  on conflict (project_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists seed_project_owner_trigger on public.experiments;
create trigger seed_project_owner_trigger
after insert on public.experiments
for each row execute function public.seed_project_owner();

-- Backfill memberships for any pre-existing experiments.
insert into public.project_members (project_id, user_id, role)
select id, owner_user_id, 'owner' from public.experiments
on conflict (project_id, user_id) do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Per-user credential vault (shared across that user's projects).
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.user_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null,             -- 'github' | 'modal' | 'huggingface' | ...
  label text not null default '',
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (user_id, provider, label)
);

drop trigger if exists set_user_credentials_updated_at on public.user_credentials;
create trigger set_user_credentials_updated_at
before update on public.user_credentials
for each row execute function public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. RLS helpers + policies (all project-scoped).
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.is_project_member(project_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.project_members
    where project_id = project_uuid and user_id = auth.uid()
  );
$$;

create or replace function public.is_project_admin(project_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.project_members
    where project_id = project_uuid
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  );
$$;

alter table public.experiments               enable row level security;
alter table public.experiment_runs            enable row level security;
alter table public.run_files                  enable row level security;
alter table public.agent_sessions             enable row level security;
alter table public.agent_steps                enable row level security;
alter table public.agent_jobs                 enable row level security;
alter table public.agent_memories             enable row level security;
alter table public.orchestrator_sessions      enable row level security;
alter table public.project_integrations       enable row level security;
alter table public.repo_context_cards         enable row level security;
alter table public.project_members            enable row level security;
alter table public.project_invites            enable row level security;
alter table public.user_credentials           enable row level security;

create policy "project members can read project"
  on public.experiments for select
  using (public.is_project_member(id));

create policy "project admins can update project"
  on public.experiments for update
  using (public.is_project_admin(id));

create policy "authenticated users can create projects"
  on public.experiments for insert
  with check (auth.uid() = owner_user_id);

create policy "project owners can delete project"
  on public.experiments for delete
  using (
    exists (
      select 1 from public.project_members
      where project_id = experiments.id
        and user_id = auth.uid()
        and role = 'owner'
    )
  );

create policy "project members read memberships"
  on public.project_members for select
  using (public.is_project_member(project_id));

create policy "project admins manage memberships"
  on public.project_members for all
  using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));

create policy "project admins manage invites"
  on public.project_invites for all
  using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));

create policy "project members manage runs"
  on public.experiment_runs for all
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

create policy "project members manage run files"
  on public.run_files for all
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

create policy "project members manage agent sessions"
  on public.agent_sessions for all
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

create policy "project members manage agent steps"
  on public.agent_steps for all
  using (
    session_id in (
      select id from public.agent_sessions
      where public.is_project_member(project_id)
    )
  );

create policy "project members manage agent jobs"
  on public.agent_jobs for all
  using (
    session_id in (
      select id from public.agent_sessions
      where public.is_project_member(project_id)
    )
  );

create policy "project members manage memories"
  on public.agent_memories for all
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

create policy "project members manage orchestrator sessions"
  on public.orchestrator_sessions for all
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

create policy "project members manage integrations"
  on public.project_integrations for all
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

create policy "project members manage repo cards"
  on public.repo_context_cards for all
  using (public.is_project_member(project_id))
  with check (public.is_project_member(project_id));

create policy "owners manage their credentials"
  on public.user_credentials for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Storage policies — project-scoped.
-- Path convention for both buckets: {project_id}/{...}
-- ─────────────────────────────────────────────────────────────────────────────

create policy "project members read labframe-artifacts"
  on storage.objects for select
  using (
    bucket_id = 'labframe-artifacts'
    and public.is_project_member((split_part(name, '/', 1))::uuid)
  );

create policy "project members write labframe-artifacts"
  on storage.objects for insert
  with check (
    bucket_id = 'labframe-artifacts'
    and public.is_project_member((split_part(name, '/', 1))::uuid)
  );

create policy "project members update labframe-artifacts"
  on storage.objects for update
  using (
    bucket_id = 'labframe-artifacts'
    and public.is_project_member((split_part(name, '/', 1))::uuid)
  );

create policy "project members delete labframe-artifacts"
  on storage.objects for delete
  using (
    bucket_id = 'labframe-artifacts'
    and public.is_project_member((split_part(name, '/', 1))::uuid)
  );

-- The run-data bucket already has permissive authenticated-user policies from
-- 20260422_experiment_runs.sql — leave those in place; path-prefix isolation is
-- enforced at the app layer since run_files.project_id is FKed + RLS-guarded.
