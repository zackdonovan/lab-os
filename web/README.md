# Labframe Web

Next.js product surface for Labframe.

## What lives here

- Marketing and invite entry pages
- Invite-only authentication flow using Supabase Auth
- Workspace app shell for Analyze, Run Trail, Connectors, Onboarding, and Settings
- Product API routes for onboarding, invites, runs, analysis, and Python-side ingest

## Local development

```bash
cd web
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

If Supabase is not configured, the app falls back to the legacy filesystem-backed workbench data that already exists in the repo.

## Environment variables

- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `LABFRAME_INTERNAL_SERVICE_SECRET`
- `LABFRAME_DEFAULT_WORKSPACE_ID`
- `LABFRAME_INTERNAL_INGEST_URL`
- `HUB_SERVICE_URL`
