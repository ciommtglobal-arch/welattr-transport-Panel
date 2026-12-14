import { isExplicitReplitDevelopment } from "./founderIdentity";

type DevelopmentDataEnvironment = Partial<Pick<
  NodeJS.ProcessEnv,
  | "NODE_ENV"
  | "REPLIT_DEV_DOMAIN"
  | "REPLIT_DEPLOYMENT"
>>;

const NO_DATABASE_GET_ROUTES = new Set([
  "/api/staff/access",
  "/api/staff/access/founder-check",
]);
const NO_DATABASE_POST_ROUTES = new Set([
  "/api/staff/ai/gemini-health",
]);

function isApiRoute(path: string): boolean {
  return path === "/api" ||
    path.startsWith("/api/") ||
    path === "/kasa/api" ||
    path.startsWith("/kasa/api/");
}

/**
 * Development database APIs stay closed until the project owner verifies the
 * Development DB target and a later reviewed code change explicitly opens the
 * gate. The current app passes no confirmation and never reads DATABASE_URL.
 */
export function isDevelopmentDatabaseAccessEnabled(
  env: DevelopmentDataEnvironment = process.env,
  ownerConfirmedDevelopmentTarget = false,
): boolean {
  if (env.NODE_ENV !== "development") return true;
  return ownerConfirmedDevelopmentTarget && isExplicitReplitDevelopment(env);
}

export function isDevelopmentApiRequestAllowed(
  method: string,
  path: string,
  env: DevelopmentDataEnvironment = process.env,
  ownerConfirmedDevelopmentTarget = false,
): boolean {
  if (!isApiRoute(path) || isDevelopmentDatabaseAccessEnabled(env, ownerConfirmedDevelopmentTarget)) return true;
  const normalizedMethod = method.toUpperCase();
  return (normalizedMethod === "GET" && NO_DATABASE_GET_ROUTES.has(path)) ||
    (normalizedMethod === "POST" && NO_DATABASE_POST_ROUTES.has(path));
}

export function isDevelopmentDatabaseAccessLocked(
  env: DevelopmentDataEnvironment = process.env,
): boolean {
  return env.NODE_ENV === "development" && !isDevelopmentDatabaseAccessEnabled(env);
}
