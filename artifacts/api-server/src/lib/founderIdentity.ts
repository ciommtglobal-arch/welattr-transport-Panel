/**
 * Resolve trusted founder identities for the current server runtime.
 *
 * Development uses a separate server-side setting and requires a syntactically
 * valid Replit development-domain marker plus no published-deployment marker.
 * The marker's syntax does not prove that Replit assigned the hostname.
 * Production deliberately keeps the existing shared setting unchanged when
 * the newer FOUNDER_CLERK_* configuration is not provided.
 */
export type FounderEnvironment = Partial<Pick<
  NodeJS.ProcessEnv,
  | "NODE_ENV"
  | "REPLIT_DEV_DOMAIN"
  | "REPLIT_DEPLOYMENT"
  | "FOUNDER_CLERK_USER_IDS"
  | "FOUNDER_CLERK_USER_ID"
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

function configuredFounderAllowlist(env: FounderEnvironment): string | undefined {
  const explicitAllowlist = env.FOUNDER_CLERK_USER_IDS ?? env.FOUNDER_CLERK_USER_ID;
  if (explicitAllowlist !== undefined) return explicitAllowlist;

  if (env.NODE_ENV === "development") {
    if (!isExplicitReplitDevelopment(env)) return undefined;
    return env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT;
  }

  if (env.NODE_ENV === "production") {
    return env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID;
  }

  // Tests must provide their own explicit mock identity. Never fall back to
  // the shared Production allowlist in the test or an unknown runtime.
  if (env.NODE_ENV === "test" && env.REPLIT_DEPLOYMENT === undefined) {
    return env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST;
  }

  return undefined;
}

export function founderClerkUserIds(env: FounderEnvironment = process.env): string[] {
  if (env.NODE_ENV === "development" && !isExplicitReplitDevelopment(env)) return [];
  if (
    env.NODE_ENV !== "development" &&
    env.NODE_ENV !== "production" &&
    !(env.NODE_ENV === "test" && env.REPLIT_DEPLOYMENT === undefined)
  ) return [];

  return (configuredFounderAllowlist(env) ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

export function founderClerkUserId(env: FounderEnvironment = process.env): string | null {
  return founderClerkUserIds(env)[0] ?? null;
}

export function isFounderClerkUser(userId: string, env: FounderEnvironment = process.env): boolean {
  const normalizedUserId = clean(userId);
  return Boolean(normalizedUserId && founderClerkUserIds(env).includes(normalizedUserId));
}
