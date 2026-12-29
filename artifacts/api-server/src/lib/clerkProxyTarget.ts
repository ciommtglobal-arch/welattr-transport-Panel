// Only the official Clerk Frontend API endpoint can receive the configured secret.
export function resolveClerkProxyTarget(env: NodeJS.ProcessEnv = process.env): string {
  const target = env.CLERK_PROXY_TARGET;
  if (target !== "https://frontend-api.clerk.dev") {
    throw new Error("Approved Clerk proxy target required.");
  }
  return target;
}
