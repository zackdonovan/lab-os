alter table public.experiment_runs
  add column if not exists section_id text,
  add column if not exists integration_slug text;

create index if not exists experiment_runs_project_section_idx
  on public.experiment_runs (project_id, section_id, created_at desc);

create index if not exists experiment_runs_project_integration_idx
  on public.experiment_runs (project_id, integration_slug, created_at desc);

alter table public.run_files
  add column if not exists section_id text,
  add column if not exists integration_slug text;

create index if not exists run_files_run_section_idx
  on public.run_files (run_id, section_id, created_at asc);
