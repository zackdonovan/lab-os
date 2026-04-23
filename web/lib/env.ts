const values = {
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  openAiKey: process.env.OPENAI_API_KEY ?? "",
  openAiModel: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
  internalServiceSecret: process.env.LABFRAME_INTERNAL_SERVICE_SECRET ?? "",
  defaultWorkspaceId: process.env.LABFRAME_DEFAULT_WORKSPACE_ID ?? "",
  internalIngestUrl: process.env.LABFRAME_INTERNAL_INGEST_URL ?? "",
  marketingContactEmail:
    process.env.LABFRAME_MARKETING_CONTACT_EMAIL ?? "founders@labframe.ai",
  hubServiceUrl: process.env.HUB_SERVICE_URL ?? "http://127.0.0.1:8002",
  allowSelfServeWorkspace:
    (process.env.LABFRAME_ALLOW_SELF_SERVE_WORKSPACE ?? "true").toLowerCase() !==
    "false",
  modalSubmitUrl: process.env.MODAL_SUBMIT_URL ?? "",
  modalPollUrl: process.env.MODAL_POLL_URL ?? "",
  modalCancelUrl: process.env.MODAL_CANCEL_URL ?? "",
  cronSecret: process.env.CRON_SECRET ?? "",
  githubAppId: process.env.GITHUB_APP_ID ?? "",
  githubClientId: process.env.GITHUB_CLIENT_ID ?? "",
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
  githubAppPrivateKey: process.env.GITHUB_APP_PRIVATE_KEY ?? "",
  encryptionKey: process.env.LABFRAME_ENCRYPTION_KEY ?? "",
};

export const env = values;

export function hasSupabaseConfig() {
  return Boolean(values.supabaseUrl && values.supabaseAnonKey);
}

export function hasSupabaseAdminConfig() {
  return Boolean(
    values.supabaseUrl && values.supabaseServiceRoleKey && values.supabaseAnonKey
  );
}

export function hasOpenAiConfig() {
  return Boolean(values.openAiKey);
}
