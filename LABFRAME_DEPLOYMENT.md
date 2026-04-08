# Labframe Deployment

## 1. Supabase

1. Create a Supabase project.
2. Run the SQL in [supabase/migrations/20260407_labframe_init.sql](/Users/benjifranc/lab-os-1/supabase/migrations/20260407_labframe_init.sql).
3. Copy:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
4. Set a `LABFRAME_DEFAULT_WORKSPACE_ID` UUID for Python-side mirrored ingest.

## 2. Web app on Vercel

1. Create a Vercel project pointing at `/Users/benjifranc/lab-os-1/web`.
2. Add the environment variables from `web/.env.example`.
3. Set `NEXT_PUBLIC_SITE_URL` to the deployed Vercel domain.
4. Deploy previews and production from the `web/` root directory.

## 3. Python service

1. Deploy the existing FastAPI service from the repo root to Railway or Render.
2. Add:
   - `LABFRAME_INTERNAL_INGEST_URL=https://<your-web-domain>/api/internal/ingest`
   - `LABFRAME_INTERNAL_SERVICE_SECRET=<shared-secret>`
   - `LABFRAME_DEFAULT_WORKSPACE_ID=<workspace-uuid>`
3. Keep the current MQTT / sidecar pipeline on the Python deployment.

## 4. Legacy import

After Supabase is ready, backfill the old workbench data:

```bash
python3 scripts/import_workbench_to_supabase.py
```

## 5. Smoke checks

1. Open `/sign-in` and verify auth emails send.
2. Accept an invite token through `/accept-invite?token=...`.
3. Create a run from `/analyze`.
4. Run AI analysis and verify an `analyses` row is written.
5. Trigger a connector sync and verify a `run_events` row appears.
