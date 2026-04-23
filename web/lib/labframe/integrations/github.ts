import { Octokit } from "@octokit/rest";
import * as crypto from "crypto";

import { env } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// ── Encryption helpers for PATs at rest ──────────────────────────────────────

function getKey(): Buffer {
  const raw = env.encryptionKey;
  if (!raw) {
    // Dev fallback — NOT secure. In production set LABFRAME_ENCRYPTION_KEY to 32+ bytes of base64.
    return crypto.createHash("sha256").update("labframe-dev-key").digest();
  }
  // Accept base64 or raw; always derive 32-byte key
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptToken(plain: string): string {
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString("base64");
}

export function decryptToken(blob: string): string {
  const key = getKey();
  const buf = Buffer.from(blob, "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const enc = buf.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}

// ── Integration record ───────────────────────────────────────────────────────

export type GithubIntegrationConfig = {
  owner: string;
  repo: string;
  branch: string;
  encrypted_pat?: string;
  installation_id?: number;
};

export async function loadGithubIntegration(projectId: string): Promise<{
  id: string;
  config: GithubIntegrationConfig;
} | null> {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from("project_integrations")
    .select("id, config")
    .eq("project_id", projectId)
    .eq("type", "github")
    .eq("status", "connected")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string; config: GithubIntegrationConfig }>();
  return data;
}

export function createGithubClient(cfg: GithubIntegrationConfig): Octokit {
  if (cfg.encrypted_pat) {
    return new Octokit({ auth: decryptToken(cfg.encrypted_pat) });
  }
  // Future: GitHub App installation token flow
  throw new Error("No GitHub auth configured (need encrypted_pat or installation_id)");
}

// ── Read helpers ─────────────────────────────────────────────────────────────

export async function listRepoTree(
  octokit: Octokit,
  cfg: GithubIntegrationConfig,
  path = ""
): Promise<Array<{ path: string; type: "file" | "dir"; size?: number }>> {
  const res = await octokit.repos.getContent({
    owner: cfg.owner,
    repo: cfg.repo,
    path,
    ref: cfg.branch || undefined,
  });
  const data = res.data;
  if (!Array.isArray(data)) {
    return [{ path: data.path, type: "file", size: (data as { size?: number }).size }];
  }
  return data.map(d => ({
    path: d.path,
    type: (d.type as string) === "dir" ? "dir" : "file",
    size: (d as { size?: number }).size,
  }));
}

export async function readRepoFile(
  octokit: Octokit,
  cfg: GithubIntegrationConfig,
  path: string,
  maxBytes = 50_000
): Promise<{ content: string; truncated: boolean }> {
  const res = await octokit.repos.getContent({
    owner: cfg.owner,
    repo: cfg.repo,
    path,
    ref: cfg.branch || undefined,
  });
  const data = res.data;
  if (Array.isArray(data) || data.type !== "file" || !("content" in data)) {
    throw new Error(`Not a file: ${path}`);
  }
  const full = Buffer.from(data.content, "base64").toString("utf8");
  if (full.length > maxBytes) {
    return { content: full.slice(0, maxBytes), truncated: true };
  }
  return { content: full, truncated: false };
}

export async function searchCode(
  octokit: Octokit,
  cfg: GithubIntegrationConfig,
  query: string,
  limit = 10
): Promise<Array<{ path: string; snippet: string }>> {
  const res = await octokit.search.code({
    q: `${query} repo:${cfg.owner}/${cfg.repo}`,
    per_page: limit,
  });
  return (res.data.items ?? []).map(item => ({
    path: item.path,
    snippet: item.name,
  }));
}
