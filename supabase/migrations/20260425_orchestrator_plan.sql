alter table public.orchestrator_sessions
  add column if not exists plan_md text;
