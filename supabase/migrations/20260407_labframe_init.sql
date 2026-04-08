create extension if not exists "pgcrypto";

create type member_role as enum ('owner', 'admin', 'member');
create type invite_status as enum ('pending', 'accepted', 'revoked', 'expired');
create type onboarding_status as enum ('draft', 'active', 'complete');
create type connector_status as enum ('connected', 'attention', 'offline');
create type run_source as enum ('upload', 'live', 'legacy');
create type run_status as enum ('queued', 'running', 'completed', 'failed');
create type analysis_status as enum ('queued', 'completed', 'failed');
create type artifact_kind as enum ('raw', 'derived', 'preview', 'report');

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do update
  set email = excluded.email;
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  domain text not null default 'Lab workspace',
  description text not null default '',
  onboarding_complete boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role member_role not null default 'member',
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (workspace_id, user_id)
);

create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  role member_role not null default 'member',
  token uuid not null default gen_random_uuid(),
  status invite_status not null default 'pending',
  invited_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  unique (workspace_id, email, status),
  unique (token)
);

create table if not exists public.onboarding_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  status onboarding_status not null default 'draft',
  transcript jsonb not null default '[]'::jsonb,
  playbook text[] not null default '{}',
  suggested_templates text[] not null default '{}',
  suggested_connectors text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.tool_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  slug text not null,
  connector_type text not null,
  status connector_status not null default 'offline',
  details text not null default '',
  config jsonb not null default '{}'::jsonb,
  linked_experiments text[] not null default '{}',
  last_synced_at timestamptz,
  last_error text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (workspace_id, slug)
);

create table if not exists public.experiment_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  slug text not null,
  experiment_type text not null,
  description text not null default '',
  param_schema jsonb not null default '{}'::jsonb,
  default_params jsonb not null default '{}'::jsonb,
  notes text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (workspace_id, slug)
);

create table if not exists public.experiments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  template_id uuid references public.experiment_templates(id) on delete set null,
  name text not null,
  slug text not null,
  experiment_type text not null,
  description text not null default '',
  status text not null default 'active',
  protocol_summary text not null default '',
  tags text[] not null default '{}',
  run_count integer not null default 0,
  last_run_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (workspace_id, slug)
);

create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  experiment_id uuid references public.experiments(id) on delete set null,
  experiment_type text not null,
  title text not null default 'Experiment run',
  source run_source not null default 'upload',
  status run_status not null default 'queued',
  notes text not null default '',
  params jsonb not null default '{}'::jsonb,
  results jsonb not null default '{}'::jsonb,
  tags text[] not null default '{}',
  instrument_name text,
  owner_name text,
  project_id text,
  parent_run_id text,
  comparison_group_id text,
  analyses_count integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.run_artifacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  run_id uuid not null references public.runs(id) on delete cascade,
  kind artifact_kind not null default 'raw',
  label text not null,
  storage_bucket text not null default 'labframe-artifacts',
  storage_path text not null,
  size_bytes bigint,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  experiment_id uuid references public.experiments(id) on delete set null,
  run_id uuid not null references public.runs(id) on delete cascade,
  summary text not null,
  recommendations text[] not null default '{}',
  model text,
  status analysis_status not null default 'queued',
  prompt text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.run_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  run_id uuid references public.runs(id) on delete cascade,
  connector_id uuid references public.tool_connections(id) on delete set null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create trigger set_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger set_workspaces_updated_at
before update on public.workspaces
for each row execute function public.set_updated_at();

create trigger set_onboarding_updated_at
before update on public.onboarding_sessions
for each row execute function public.set_updated_at();

create trigger set_tool_connections_updated_at
before update on public.tool_connections
for each row execute function public.set_updated_at();

create trigger set_experiment_templates_updated_at
before update on public.experiment_templates
for each row execute function public.set_updated_at();

create trigger set_experiments_updated_at
before update on public.experiments
for each row execute function public.set_updated_at();

create trigger set_runs_updated_at
before update on public.runs
for each row execute function public.set_updated_at();

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_workspace_member(workspace_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = workspace_uuid
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_admin(workspace_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = workspace_uuid
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  );
$$;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.onboarding_sessions enable row level security;
alter table public.tool_connections enable row level security;
alter table public.experiment_templates enable row level security;
alter table public.experiments enable row level security;
alter table public.runs enable row level security;
alter table public.run_artifacts enable row level security;
alter table public.analyses enable row level security;
alter table public.run_events enable row level security;

create policy "profiles are self-readable"
on public.profiles
for select
using (auth.uid() = id);

create policy "profiles are self-updatable"
on public.profiles
for update
using (auth.uid() = id);

create policy "workspace members can read workspaces"
on public.workspaces
for select
using (public.is_workspace_member(id));

create policy "workspace admins can update workspaces"
on public.workspaces
for update
using (public.is_workspace_admin(id));

create policy "workspace members can read memberships"
on public.workspace_members
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace admins can manage memberships"
on public.workspace_members
for all
using (public.is_workspace_admin(workspace_id))
with check (public.is_workspace_admin(workspace_id));

create policy "workspace members can read invites"
on public.workspace_invites
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace admins can manage invites"
on public.workspace_invites
for all
using (public.is_workspace_admin(workspace_id))
with check (public.is_workspace_admin(workspace_id));

create policy "workspace members can read onboarding"
on public.onboarding_sessions
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace members can write onboarding"
on public.onboarding_sessions
for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

create policy "workspace members can read connectors"
on public.tool_connections
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace members can update connectors"
on public.tool_connections
for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

create policy "workspace members can read templates"
on public.experiment_templates
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace members can manage templates"
on public.experiment_templates
for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

create policy "workspace members can read experiments"
on public.experiments
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace members can manage experiments"
on public.experiments
for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

create policy "workspace members can read runs"
on public.runs
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace members can manage runs"
on public.runs
for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

create policy "workspace members can read run artifacts"
on public.run_artifacts
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace members can manage run artifacts"
on public.run_artifacts
for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

create policy "workspace members can read analyses"
on public.analyses
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace members can manage analyses"
on public.analyses
for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

create policy "workspace members can read run events"
on public.run_events
for select
using (workspace_id is null or public.is_workspace_member(workspace_id));

create policy "workspace members can manage run events"
on public.run_events
for all
using (workspace_id is null or public.is_workspace_member(workspace_id))
with check (workspace_id is null or public.is_workspace_member(workspace_id));

insert into storage.buckets (id, name, public)
values ('labframe-artifacts', 'labframe-artifacts', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('labframe-marketing', 'labframe-marketing', true)
on conflict (id) do nothing;

create policy "workspace members can read private artifacts"
on storage.objects
for select
using (
  bucket_id = 'labframe-artifacts'
  and public.is_workspace_member((split_part(name, '/', 1))::uuid)
);

create policy "workspace members can upload private artifacts"
on storage.objects
for insert
with check (
  bucket_id = 'labframe-artifacts'
  and public.is_workspace_member((split_part(name, '/', 1))::uuid)
);

create policy "workspace members can update private artifacts"
on storage.objects
for update
using (
  bucket_id = 'labframe-artifacts'
  and public.is_workspace_member((split_part(name, '/', 1))::uuid)
);

create policy "workspace members can delete private artifacts"
on storage.objects
for delete
using (
  bucket_id = 'labframe-artifacts'
  and public.is_workspace_member((split_part(name, '/', 1))::uuid)
);

create policy "public can read marketing assets"
on storage.objects
for select
using (bucket_id = 'labframe-marketing');
