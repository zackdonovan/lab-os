export interface ExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  success: boolean;
}

export interface ExecutionIntegration {
  id: string;
  name: string;
  execute(code: string, packages?: string[]): Promise<ExecutionResult>;
}

export interface AsyncExecutionIntegration extends ExecutionIntegration {
  isAsync: true;
  submitJob(
    code: string,
    packages?: string[],
    config?: Record<string, unknown>
  ): Promise<{ jobId: string }>;
  pollJob(jobId: string): Promise<{ status: string; result?: ExecutionResult }>;
  cancelJob?(jobId: string): Promise<{ ok: boolean; error?: string }>;
}

export function isAsyncIntegration(
  i: ExecutionIntegration
): i is AsyncExecutionIntegration {
  return (i as AsyncExecutionIntegration).isAsync === true;
}

const registry = new Map<string, ExecutionIntegration>();

export function registerIntegration(integration: ExecutionIntegration) {
  registry.set(integration.id, integration);
}

export function getIntegration(id: string): ExecutionIntegration {
  const integration = registry.get(id);
  if (!integration) throw new Error(`Unknown integration: ${id}`);
  return integration;
}

export function listIntegrations(): ExecutionIntegration[] {
  return Array.from(registry.values());
}
