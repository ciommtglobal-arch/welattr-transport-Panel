/** Global opt-in for communication/provider egress. Never normalize values. */
export function liveExternalSendAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ALLOW_LIVE_EXTERNAL_SEND === "true";
}

export function requireLiveExternalSend(env: NodeJS.ProcessEnv = process.env): void {
  if (!liveExternalSendAllowed(env)) {
    throw new Error("External sending disabled (ALLOW_LIVE_EXTERNAL_SEND).");
  }
}

/** Check immediately before the effect, not just when a job is queued. */
export async function guardedExternalFetch(
  send: typeof fetch,
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
  env: NodeJS.ProcessEnv = process.env,
): Promise<Response> {
  requireLiveExternalSend(env);
  return send(input, init);
}
