import { beforeEach, describe, expect, it, vi } from "vitest";

const fakes = vi.hoisted(() => ({
  deskEnabled: vi.fn(),
  requireVerifiedPilot: vi.fn(),
}));

vi.mock("./communicationDeskPolicy", () => ({
  DeskError: class DeskError extends Error {
    constructor(public status: number, message: string) { super(message); }
  },
  deskEnabled: fakes.deskEnabled,
}));
vi.mock("./sharedWorkspace/pilotRepository", () => ({
  PILOT_BLOCKER: "Pilot doğrulanmadı.",
  requireVerifiedPilot: fakes.requireVerifiedPilot,
}));

import { assertDeskWriteGate, getDeskWriteGate } from "./communicationDeskWriteGate";

describe("Communication Desk shared write gate", () => {
  beforeEach(() => {
    fakes.deskEnabled.mockReset().mockReturnValue(true);
    fakes.requireVerifiedPilot.mockReset().mockReturnValue(undefined);
  });

  it("keeps writes closed even when the development and verified-pilot checks pass", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("PILOT_MODE", "true");
    vi.stubEnv("VERIFIED_PILOT", "true");
    vi.stubEnv("REPLIT_DEPLOYMENT", "");

    expect(getDeskWriteGate()).toEqual({ available: false, reason: "Pilot doğrulanmadı." });
    expect(fakes.requireVerifiedPilot).toHaveBeenCalledOnce();
    try {
      assertDeskWriteGate();
      throw new Error("closed gate unexpectedly passed");
    } catch (error) {
      expect(error).toMatchObject({ status: 503 });
    }
  });

  it("does not invoke pilot verification when the desk itself is disabled", () => {
    fakes.deskEnabled.mockReturnValue(false);
    expect(getDeskWriteGate()).toMatchObject({ available: false });
    expect(fakes.requireVerifiedPilot).not.toHaveBeenCalled();
  });

  it("fails closed when the verified-pilot check throws", () => {
    fakes.requireVerifiedPilot.mockImplementation(() => { throw new Error("private environment detail"); });
    const result = getDeskWriteGate();
    expect(result.available).toBe(false);
    expect(result.reason).toBe("Pilot doğrulanmadı.");
    expect(result.reason).not.toContain("private");
  });
});
