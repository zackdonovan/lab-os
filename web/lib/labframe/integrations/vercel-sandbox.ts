import { Sandbox } from "@vercel/sandbox";
import type { ExecutionIntegration } from "./index";

function credentials() {
  if (
    process.env.VERCEL_TOKEN &&
    process.env.VERCEL_TEAM_ID &&
    process.env.VERCEL_PROJECT_ID
  ) {
    return {
      token: process.env.VERCEL_TOKEN,
      teamId: process.env.VERCEL_TEAM_ID,
      projectId: process.env.VERCEL_PROJECT_ID,
    };
  }
  return {};
}

export const vercelSandboxIntegration: ExecutionIntegration = {
  id: "vercel-sandbox",
  name: "Vercel Sandbox",

  async execute(code: string, packages: string[] = []) {
    const sandbox = await Sandbox.create({
      ...credentials(),
      runtime: "node24",
      timeout: 120_000,
    });

    try {
      if (packages.length > 0) {
        await sandbox.runCommand("pip3", ["install", ...packages, "-q"]);
      }

      // Write code to a temp file to avoid shell escaping issues
      await sandbox.runCommand("sh", [
        "-c",
        `printf '%s' ${JSON.stringify(code)} > /tmp/exp.py`,
      ]);

      const result = await sandbox.runCommand("python3", ["/tmp/exp.py"]);
      const stdout = await result.stdout();

      return {
        stdout: stdout ?? "",
        stderr: "",
        exitCode: 0,
        success: true,
      };
    } catch (err) {
      return {
        stdout: "",
        stderr: err instanceof Error ? err.message : String(err),
        exitCode: 1,
        success: false,
      };
    } finally {
      await sandbox.stop();
    }
  },
};
