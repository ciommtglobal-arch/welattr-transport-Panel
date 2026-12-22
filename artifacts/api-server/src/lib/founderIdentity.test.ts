import { describe, expect, it } from "vitest";
import { founderClerkUserId, isExplicitReplitDevelopment, isFounderClerkUser } from "./founderIdentity";
import { evaluateFounderUserId } from "./founderAccess";

describe("central founder identity environment selection", () => {
  it("uses only the separate Development identity with explicit Replit Development markers", () => {
    const env = {
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.sisko.replit.dev",
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID: "shared-account",
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT: "development-account",
    };
    expect(isExplicitReplitDevelopment(env)).toBe(true);
    expect(founderClerkUserId(env)).toBe("development-account");
    expect(isFounderClerkUser("development-account", env)).toBe(true);
    expect(isFounderClerkUser("shared-account", env)).toBe(false);
  });

  it.each([
    [{ NODE_ENV: "development", MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT: "dev-account" }],
    [{ NODE_ENV: "development", REPLIT_DEV_DOMAIN: "not-replit.invalid", MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT: "dev-account" }],
    [{ NODE_ENV: "development", REPLIT_DEV_DOMAIN: "workspace.replit.dev", REPLIT_DEPLOYMENT: "1", MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT: "dev-account" }],
    [{ NODE_ENV: "development", REPLIT_DEV_DOMAIN: "workspace.replit.dev", REPLIT_DEPLOYMENT: "", MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT: "dev-account" }],
  ])("fails closed when the Replit Development runtime is not explicit: %o", (env) => {
    expect(isExplicitReplitDevelopment(env)).toBe(false);
    expect(founderClerkUserId(env)).toBeNull();
  });

  it.each([
    "workspace.replit.dev.evil.example",
    "workspace.evilreplit.dev",
    "-bad.replit.dev",
    "bad-.replit.dev",
    "bad..replit.dev",
    "bad_host.replit.dev",
    " bad.replit.dev",
    "bad.replit.dev ",
    `${"a".repeat(64)}.replit.dev`,
    `${["a".repeat(63), "b".repeat(63), "c".repeat(63), "d".repeat(63), "replit", "dev"].join(".")}`,
  ])("rejects invalid or deceptive Development hostname %s", (hostname) => {
    expect(isExplicitReplitDevelopment({
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: hostname,
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT: "dev-account",
    })).toBe(false);
  });

  it("requires an explicit test identity and never falls back to Shared", () => {
    const sharedOnly = {
      NODE_ENV: "test",
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID: "shared-account",
    };
    expect(founderClerkUserId(sharedOnly)).toBeNull();
    expect(isFounderClerkUser("shared-account", sharedOnly)).toBe(false);
    expect(founderClerkUserId({
      ...sharedOnly,
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST: "test-account",
    })).toBe("test-account");
    expect(founderClerkUserId({
      ...sharedOnly,
      REPLIT_DEPLOYMENT: "1",
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST: "test-account",
    })).toBeNull();
  });

  it("preserves the existing single Production identity and ignores the Development override", () => {
    const env = {
      NODE_ENV: "production",
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID: "existing-production-account",
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT: "development-account",
    };
    expect(founderClerkUserId(env)).toBe("existing-production-account");
    expect(isFounderClerkUser("development-account", env)).toBe(false);
  });

  it("does not authorize an unknown runtime", () => {
    expect(founderClerkUserId({
      NODE_ENV: "staging",
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID: "shared-account",
      MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT: "development-account",
    })).toBeNull();
  });

  it("evaluates a trimmed, comma-separated founder allowlist without exposing IDs", () => {
    const env = {
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.sisko.replit.dev",
      FOUNDER_CLERK_USER_IDS: " founder-one, founder-two ",
    };
    expect(evaluateFounderUserId(" founder-two ", env)).toEqual({
      isFounder: true,
      reason: "matched",
      hasSessionUser: true,
    });
    expect(evaluateFounderUserId("ordinary-user", env)).toEqual({
      isFounder: false,
      reason: "not_in_allowlist",
      hasSessionUser: true,
    });
  });

  it("accepts the singular founder environment variable", () => {
    expect(evaluateFounderUserId("single-founder", {
      NODE_ENV: "production",
      FOUNDER_CLERK_USER_ID: "single-founder",
    })).toEqual({
      isFounder: true,
      reason: "matched",
      hasSessionUser: true,
    });
  });

  it("reports missing session and missing allowlist without returning identity values", () => {
    expect(evaluateFounderUserId("   ", {
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.sisko.replit.dev",
      FOUNDER_CLERK_USER_ID: "private-id",
    })).toEqual({
      isFounder: false,
      reason: "missing_session",
      hasSessionUser: false,
    });
    expect(evaluateFounderUserId("signed-in-user", {
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.sisko.replit.dev",
    })).toEqual({
      isFounder: false,
      reason: "missing_env",
      hasSessionUser: true,
    });
  });

  it("does not accept the new allowlist in an ambiguous Development runtime", () => {
    expect(evaluateFounderUserId("founder-user", {
      NODE_ENV: "development",
      FOUNDER_CLERK_USER_ID: "founder-user",
    })).toEqual({
      isFounder: false,
      reason: "missing_env",
      hasSessionUser: true,
    });
  });
});
