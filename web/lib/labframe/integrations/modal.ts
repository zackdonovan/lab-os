import { env } from "@/lib/env";
import type { AsyncExecutionIntegration, ExecutionResult } from "./index";

export const modalIntegration: AsyncExecutionIntegration = {
  id: "modal",
  name: "Modal A100",
  isAsync: true,

  async execute(code: string, packages: string[] = []): Promise<ExecutionResult> {
    // Synchronous path: submit then poll until done (used for short tasks)
    const { jobId } = await this.submitJob(code, packages);
    for (let i = 0; i < 720; i++) {
      await new Promise(r => setTimeout(r, 5000));
      const result = await this.pollJob(jobId);
      if (result.status === "complete" && result.result) return result.result;
      if (result.status === "failed") {
        return { stdout: "", stderr: String((result as Record<string, unknown>).error ?? "Job failed"), exitCode: 1, success: false };
      }
    }
    return { stdout: "", stderr: "Timed out waiting for Modal job", exitCode: 124, success: false };
  },

  async submitJob(code: string, packages: string[] = [], _config: Record<string, unknown> = {}): Promise<{ jobId: string }> {
    const url = env.modalSubmitUrl;
    if (!url) throw new Error("MODAL_SUBMIT_URL not configured");
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, packages }),
    });
    if (!res.ok) throw new Error(`Modal submit failed: ${res.status}`);
    const data = await res.json() as { job_id: string };
    return { jobId: data.job_id };
  },

  async pollJob(jobId: string): Promise<{ status: string; result?: ExecutionResult }> {
    const url = env.modalPollUrl;
    if (!url) throw new Error("MODAL_POLL_URL not configured");
    const res = await fetch(`${url}?job_id=${encodeURIComponent(jobId)}`);
    if (!res.ok) return { status: "failed" };
    const data = await res.json() as { status: string; result?: { stdout: string; stderr: string; exit_code: number; success: boolean } };
    if (data.status === "complete" && data.result) {
      return {
        status: "complete",
        result: {
          stdout: data.result.stdout,
          stderr: data.result.stderr,
          exitCode: data.result.exit_code,
          success: data.result.success,
        },
      };
    }
    return { status: data.status };
  },

  async cancelJob(jobId: string): Promise<{ ok: boolean; error?: string }> {
    const url = env.modalCancelUrl;
    if (!url) return { ok: false, error: "MODAL_CANCEL_URL not configured" };
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ job_id: jobId }),
      });
      if (!res.ok) return { ok: false, error: `Modal cancel failed: ${res.status}` };
      const data = await res.json() as { ok: boolean; error?: string };
      return data;
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  },
};
