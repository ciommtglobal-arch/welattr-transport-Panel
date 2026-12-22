export const CLERK_PROXY_PATH = "/api/__clerk";

export type ClerkProxyConfigResult =
  | { proxyUrl?: string; error?: never }
  | { proxyUrl?: never; error: "missing" | "invalid" | "unexpected-development-value" };

/**
 * Keep the managed Clerk proxy on the page's own public HTTPS origin.
 * Development intentionally has no proxy URL and talks to its test instance
 * directly; production must receive the managed proxy URL at build time.
 */
export function resolveClerkProxyConfig(
  configuredUrl: string | undefined,
  publicOrigin: string,
  isProduction: boolean,
): ClerkProxyConfigResult {
  const candidate = configuredUrl?.trim();

  if (!isProduction) {
    return candidate
      ? { error: "unexpected-development-value" }
      : {};
  }

  if (!candidate) return { error: "missing" };

  try {
    const page = new URL(publicOrigin);
    const proxy = new URL(candidate, page.origin);
    if (
      page.protocol !== "https:" ||
      proxy.protocol !== "https:" ||
      proxy.origin !== page.origin ||
      proxy.pathname !== CLERK_PROXY_PATH ||
      proxy.username ||
      proxy.password ||
      proxy.search ||
      proxy.hash
    ) {
      return { error: "invalid" };
    }
    return { proxyUrl: proxy.href };
  } catch {
    return { error: "invalid" };
  }
}
