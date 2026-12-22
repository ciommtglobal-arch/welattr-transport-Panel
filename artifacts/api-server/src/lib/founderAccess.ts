import { founderClerkUserIds, type FounderEnvironment } from "./founderIdentity";

export interface FounderCheckResult {
  isFounder: boolean;
  reason: "matched" | "missing_env" | "not_in_allowlist" | "missing_session";
  hasSessionUser: boolean;
}

export function evaluateFounderUserId(
  sessionUserId?: string | null,
  env: FounderEnvironment = process.env,
): FounderCheckResult {
  const normalizedUserId = sessionUserId?.trim();
  if (!normalizedUserId) {
    return { isFounder: false, reason: "missing_session", hasSessionUser: false };
  }

  const allowlist = founderClerkUserIds(env);
  if (allowlist.length === 0) {
    return { isFounder: false, reason: "missing_env", hasSessionUser: true };
  }

  const matched = allowlist.includes(normalizedUserId);
  return {
    isFounder: matched,
    reason: matched ? "matched" : "not_in_allowlist",
    hasSessionUser: true,
  };
}
