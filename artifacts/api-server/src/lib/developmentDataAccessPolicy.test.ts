import { describe, expect, it } from "vitest";
import {
  isDevelopmentApiRequestAllowed,
  isDevelopmentDatabaseAccessEnabled,
  isDevelopmentDatabaseAccessLocked,
} from "./developmentDataAccessPolicy";

describe("Development database access policy", () => {
  it("keeps database access closed without an explicit owner confirmation", () => {
    const env = {
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.replit.dev",
    };
    expect(isDevelopmentDatabaseAccessEnabled(env)).toBe(false);
    expect(isDevelopmentDatabaseAccessLocked(env)).toBe(true);
  });

  it("keeps the Development database closed on published or ambiguous runtimes", () => {
    expect(isDevelopmentDatabaseAccessEnabled({
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.replit.dev",
      REPLIT_DEPLOYMENT: "1",
    })).toBe(false);
  });

  it("can open only when the application is explicitly given owner confirmation for Development", () => {
    const env = {
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.replit.dev",
    };
    expect(isDevelopmentDatabaseAccessEnabled(env, true)).toBe(true);
    expect(isDevelopmentDatabaseAccessEnabled(env)).toBe(false);
  });

  it("does not accept owner confirmation on an invalid development host", () => {
    expect(isDevelopmentDatabaseAccessEnabled({
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.replit.dev.evil.example",
    }, true)).toBe(false);
  });

  it("allows only explicit DB-free access checks and Gemini health ping while locked", () => {
    const env = { NODE_ENV: "development" };
    expect(isDevelopmentApiRequestAllowed("GET", "/api/staff/access/founder-check", env)).toBe(true);
    expect(isDevelopmentApiRequestAllowed("GET", "/api/staff/access", env)).toBe(true);
    expect(isDevelopmentApiRequestAllowed("POST", "/api/staff/ai/gemini-health", env)).toBe(true);
    expect(isDevelopmentApiRequestAllowed("GET", "/api/staff/ai/gemini-health", env)).toBe(false);
    expect(isDevelopmentApiRequestAllowed("POST", "/api/staff/ai/other", env)).toBe(false);
    expect(isDevelopmentApiRequestAllowed("POST", "/api/staff/access", env)).toBe(false);
    expect(isDevelopmentApiRequestAllowed("GET", "/api/healthz", env)).toBe(false);
    expect(isDevelopmentApiRequestAllowed("GET", "/kasa/api/requests", env)).toBe(false);
  });

  it("does not change Production, test, or non-API route behavior", () => {
    expect(isDevelopmentApiRequestAllowed("GET", "/api/healthz", { NODE_ENV: "production" })).toBe(true);
    expect(isDevelopmentApiRequestAllowed("POST", "/api/anything", { NODE_ENV: "test" })).toBe(true);
    expect(isDevelopmentApiRequestAllowed("GET", "/staff/yonetim-paneli", { NODE_ENV: "development" })).toBe(true);
  });
});
