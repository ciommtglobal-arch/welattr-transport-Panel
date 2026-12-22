export const CLERK_PROXY_PATH = "/api/__clerk";

export type ClerkProxyConfigResult =
  | { proxyUrl?: string; error?: never }
  | { proxyUrl?: never; error: "missing" | "invalid" | "unexpected-development-value" };

export function resolveClerkProxyUrl(
  configuredUrl?: string,
  publicOrigin = typeof window === "undefined" ? "" : window.location.origin,
  isDevelopment = Boolean(import.meta.env?.DEV),
): string | undefined {
  if (isDevelopment) return undefined;
  const candidate = configuredUrl?.trim();
  if (!candidate) return undefined;

  try {
    const page = new URL(publicOrigin);
    const proxy = new URL(candidate, page.origin);
    const underClerkPath = proxy.pathname === CLERK_PROXY_PATH ||
      proxy.pathname.startsWith(`${CLERK_PROXY_PATH}/`);
    if (
      page.protocol !== "https:" ||
      proxy.protocol !== "https:" ||
      proxy.origin !== page.origin ||
      !underClerkPath ||
      proxy.username ||
      proxy.password ||
      proxy.search ||
      proxy.hash
    ) {
      throw new Error("invalid-proxy-url");
    }
    return proxy.toString();
  } catch {
    throw new Error(
      "Geçersiz VITE_CLERK_PROXY_URL: Production için aynı origin HTTPS /api/__clerk gerekli.",
    );
  }
}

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
    const proxyUrl = resolveClerkProxyUrl(candidate, publicOrigin, false);
    return proxyUrl ? { proxyUrl } : { error: "missing" };
  } catch {
    return { error: "invalid" };
  }
}
