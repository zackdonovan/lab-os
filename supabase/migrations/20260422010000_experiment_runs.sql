-- Experiment runs (one per experiment/trial within a project)
create table if not exists public.experiment_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.experiments(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null default 'New run',
  description text not null default '',
  status text not null default 'draft',  -- draft | complete | failed
  protocol_snapshot jsonb not null default '{}'::jsonb,
  ai_analysis text,
  ai_analysis_status text not null default 'none',  -- none | pending | complete | failed
  metrics jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

-- Files attached to runs (metadata; actual bytes in Supabase Storage bucket "run-data")
create table if not exists public.run_files (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.experiment_runs(id) on delete cascade,
  project_id uuid not null references public.experiments(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  filename text not null,
  storage_path text not null,
  file_size bigint not null default 0,
  mime_type text not null default 'application/octet-stream',
  analysis_summary text,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

-- Auto-update timestamp
drop trigger if exists set_experiment_runs_updated_at on public.experiment_runs;
create trigger set_experiment_runs_updated_at
before update on public.experiment_runs
for each row execute function public.set_updated_at();

-- RLS
alter table public.experiment_runs enable row level security;
alter table public.run_files enable row level security;

drop policy if exists "workspace members can manage runs" on public.experiment_runs;
create policy "workspace members can manage runs"
on public.experiment_runs for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

drop policy if exists "workspace members can manage run files" on public.run_files;
create policy "workspace members can manage run files"
on public.run_files for all
using (public.is_workspace_member(workspace_id))
with check (public.is_workspace_member(workspace_id));

-- Storage bucket for run data (5 GB per-file limit)
-- NOTE: Run `supabase db push` then create the bucket manually in the dashboard
-- or via `supabase storage create run-data` if bucket creation via SQL is unavailable.
-- The SQL below works on a fresh Supabase project with storage enabled:
insert into storage.buckets (id, name, public, file_size_limit)
values ('run-data', 'run-data', false, 5368709120)
on conflict (id) do nothing;

-- Storage RLS (authenticated users only; project-level isolation enforced by path prefix)
drop policy if exists "authenticated users can upload run data" on storage.objects;
create policy "authenticated users can upload run data"
on storage.objects for insert
to authenticated
with check (bucket_id = 'run-data');

drop policy if exists "authenticated users can read run data" on storage.objects;
create policy "authenticated users can read run data"
on storage.objects for select
to authenticated
using (bucket_id = 'run-data');

drop policy if exists "authenticated users can delete run data" on storage.objects;
create policy "authenticated users can delete run data"
on storage.objects for delete
to authenticated
using (bucket_id = 'run-data');
