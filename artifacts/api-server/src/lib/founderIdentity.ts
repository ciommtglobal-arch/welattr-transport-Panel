/**
 * Resolve the single trusted founder identity for the current server runtime.
 *
 * Development uses a separate server-side setting and requires a syntactically
 * valid Replit development-domain marker plus no published-deployment marker.
 * The marker's syntax does not prove that Replit assigned the hostname.
 * Production deliberately keeps the existing shared setting unchanged.
 */
type FounderEnvironment = Partial<Pick<
  NodeJS.ProcessEnv,
  | "NODE_ENV"
  | "REPLIT_DEV_DOMAIN"
  | "REPLIT_DEPLOYMENT"
  | "MMT_FOUNDER_REVIEWER_CLERK_USER_ID"
  | "MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT"
  | "MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST"
>>;

const clean = (value: string | undefined): string | null => {
  const normalized = value?.trim();
  return normalized || null;
};

export function isExplicitReplitDevelopment(env: FounderEnvironment = process.env): boolean {
  const domain = env.REPLIT_DEV_DOMAIN?.toLowerCase();
  return env.NODE_ENV === "development" &&
    env.REPLIT_DEPLOYMENT === undefined &&
    Boolean(domain && domain.length <= 253 &&
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+replit\.dev$/.test(domain));
}

export function founderClerkUserId(env: FounderEnvironment = process.env): string | null {
  if (env.NODE_ENV === "development") {
    if (!isExplicitReplitDevelopment(env)) return null;
    return clean(env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT);
  }

  if (env.NODE_ENV === "production") {
    return clean(env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID);
  }

  // Tests must provide their own explicit mock identity. Never fall back to
  // the shared Production allowlist in the test or an unknown runtime.
  if (env.NODE_ENV === "test" && env.REPLIT_DEPLOYMENT === undefined) {
    return clean(env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST);
  }

  return null;
}

export function isFounderClerkUser(userId: string, env: FounderEnvironment = process.env): boolean {
  const trustedFounderId = founderClerkUserId(env);
  return Boolean(trustedFounderId && userId === trustedFounderId);
}
