create table if not exists public.project_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.experiments(id) on delete cascade,
  title text not null default 'New session',
  session_type text not null default 'general',
  transcript jsonb not null default '[]'::jsonb,
  summary text not null default '',
  status text not null default 'active',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create trigger set_project_sessions_updated_at
before update on public.project_sessions
for each row execute function public.set_updated_at();

alter table public.project_sessions enable row level security;

create policy "workspace members can read sessions"
on public.project_sessions
for select
using (public.is_workspace_member(workspace_id));

create policy "workspace members can manage sessions"
on public.project_sessions
for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));
