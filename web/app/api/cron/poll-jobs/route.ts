import { after } from "next/server";
import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ensureIntegrationsRegistered } from "@/lib/labframe/integrations/register";
import { getIntegration, isAsyncIntegration } from "@/lib/labframe/integrations/index";
import { runAgentTick } from "@/lib/labframe/agent";

ensureIntegrationsRegistered();

export async function GET(request: Request) {
  // Validate cron secret
  const auth = request.headers.get("authorization") ?? "";
  if (env.cronSecret && auth !== `Bearer ${env.cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  // Find all active async jobs
  const { data: jobs, error } = await admin
    .from("agent_jobs")
    .select("id, session_id, step_id, integration, external_job_id, status, cancel_requested")
    .in("status", ["submitted", "running"]);

  if (error) {
    console.error("[poll-jobs] fetch error:", error.message);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }

  const pending = jobs ?? [];
  let completed = 0;

  await Promise.all(
    pending.map(async (job) => {
      if (!job.external_job_id) return;

      let integration;
      try {
        integration = getIntegration(job.integration as string);
      } catch {
        return;
      }
      if (!isAsyncIntegration(integration)) return;

      // Honor cancellation before polling
      if (job.cancel_requested) {
        if (integration.cancelJob) {
          try { await integration.cancelJob(job.external_job_id as string); } catch { /* best effort */ }
        }
        const now = new Date().toISOString();
        await admin.from("agent_jobs").update({
          status: "cancelled",
          stderr: "Cancelled by researcher.",
          exit_code: 130,
          completed_at: now,
          updated_at: now,
        }).eq("id", job.id);
        await admin.from("agent_steps").update({
          sandbox_result: { stdout: "", stderr: "Cancelled by researcher.", exit_code: 130, success: false },
          status: "cancelled",
        }).eq("id", job.step_id);
        completed++;
        return;
      }

      const poll = await integration.pollJob(job.external_job_id as string);

      if (poll.status === "running" || poll.status === "submitted") {
        // Update status to 'running' if it was 'submitted'
        if (job.status === "submitted") {
          await admin.from("agent_jobs").update({ status: "running", started_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", job.id);
        }
        return;
      }

      // Job finished (complete or failed)
      const result = poll.result;
      const now = new Date().toISOString();

      await admin.from("agent_jobs").update({
        status: poll.status === "complete" ? "complete" : "failed",
        stdout: result?.stdout ?? null,
        stderr: result?.stderr ?? (poll as Record<string, unknown>).error as string ?? null,
        exit_code: result?.exitCode ?? (poll.status === "complete" ? 0 : 1),
        completed_at: now,
        updated_at: now,
      }).eq("id", job.id);

      // Update the agent step with sandbox result
      if (result) {
        await admin.from("agent_steps").update({
          sandbox_result: {
            stdout: result.stdout,
            stderr: result.stderr,
            exit_code: result.exitCode,
            success: result.success,
          },
          status: result.success ? "complete" : "failed",
        }).eq("id", job.step_id);
      }

      // Resume the agent loop
      const sessionId = job.session_id as string;
      after(async () => {
        try {
          await runAgentTick(sessionId);
        } catch (err) {
          console.error("[poll-jobs] runAgentTick failed:", err);
          const bg = createSupabaseAdminClient();
          if (bg) {
            await bg.from("agent_sessions").update({ status: "error" }).eq("id", sessionId);
          }
        }
      });

      completed++;
    })
  );

  return NextResponse.json({ polled: pending.length, completed });
}
