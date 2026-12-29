type StartupEnvironment = Partial<Pick<NodeJS.ProcessEnv, "NODE_ENV" | "ALLOW_LIVE_EXTERNAL_SEND">>;

/** Disable scheduled work unless production and explicitly opted in. */
export function shouldStartApiBackgroundWorkers(
  env: StartupEnvironment = process.env,
): boolean {
  return env.NODE_ENV === "production" && env.ALLOW_LIVE_EXTERNAL_SEND === "true";
}
