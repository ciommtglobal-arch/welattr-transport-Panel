import { afterEach, describe, expect, it, vi } from "vitest";
import { requireVerifiedPilot } from "./pilotRepository";

function configure(overrides: Record<string, string | undefined> = {}) {
  vi.stubEnv("NODE_ENV", overrides.NODE_ENV ?? "development");
  vi.stubEnv("PILOT_MODE", overrides.PILOT_MODE ?? "true");
  vi.stubEnv("VERIFIED_PILOT", overrides.VERIFIED_PILOT ?? "true");
  delete process.env.REPLIT_DEPLOYMENT;
  if (overrides.REPLIT_DEPLOYMENT !== undefined) vi.stubEnv("REPLIT_DEPLOYMENT", overrides.REPLIT_DEPLOYMENT);
}

describe("verified pilot guard", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(["development", "test"])("allows exact dual opt-in only in %s without deployment", (runtime) => {
    configure({ NODE_ENV: runtime });
    expect(() => requireVerifiedPilot()).not.toThrow();
  });

  it.each([
    { PILOT_MODE: "" },
    { VERIFIED_PILOT: "" },
    { PILOT_MODE: "false" },
    { PILOT_MODE: "TRUE" },
    { VERIFIED_PILOT: "false" },
    { VERIFIED_PILOT: "1" },
    { NODE_ENV: "production" },
    { NODE_ENV: "Production" },
    { REPLIT_DEPLOYMENT: "production-deployment" },
    { REPLIT_DEPLOYMENT: "" },
  ])("fails closed for incomplete, malformed or unsafe opt-in %#", (overrides) => {
    configure(overrides);
    expect(() => requireVerifiedPilot()).toThrow();
  });
});
