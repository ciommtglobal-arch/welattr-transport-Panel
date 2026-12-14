type StartupEnvironment = Partial<Pick<NodeJS.ProcessEnv, "NODE_ENV">>;

/**
 * Development API previews must not start background work just because an
 * optional provider or cleanup flag happens to be present in the environment.
 * Production keeps the existing startup path; every other runtime fails closed.
 */
export function shouldStartApiBackgroundWorkers(
  env: StartupEnvironment = process.env,
): boolean {
  return env.NODE_ENV === "production";
}
