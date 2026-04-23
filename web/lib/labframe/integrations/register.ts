import { registerIntegration } from "./index";
import { vercelSandboxIntegration } from "./vercel-sandbox";
import { modalIntegration } from "./modal";
import { env } from "@/lib/env";

let registered = false;

export function ensureIntegrationsRegistered() {
  if (registered) return;
  registerIntegration(vercelSandboxIntegration);
  if (env.modalSubmitUrl && env.modalPollUrl) {
    registerIntegration(modalIntegration);
  }
  registered = true;
}
