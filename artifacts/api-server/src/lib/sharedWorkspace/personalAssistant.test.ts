import { describe, expect, it, vi } from "vitest";
vi.mock("@workspace/db", () => ({ db: {} }));
import { personalPlanInput, preparePersonalPlan, personalAssistantStatus } from "./personalAssistant";
import { requireVerifiedPilot, PilotRepository } from "./pilotRepository";
import { PILOT_AGENT_REGISTRY } from "../agentRegistry";
describe("source-only personal assistant preparation", () => {
  it("cannot treat a signature or claimed identity as user input", () => {
    expect(personalPlanInput.safeParse({ domain: "bank", instruction: "Hazırlık yap", signature: "fake", ownerId: "someone" }).success).toBe(false);
  });
  it("never reports execution, persistence, approval or verified connectors", () => {
    for (const domain of ["bank", "legal", "finance", "mmt"] as const) {
      const result = preparePersonalPlan("actor", { domain, instruction: "Hazırlık yap" });
      expect(result).toMatchObject({
        mode: "personal", assistantId: "welattr", persisted: false, executed: false,
        approval: "PENDING", signatureRequired: true, canApprove: false, canSendExternal: false,
      });
    }
    expect(personalAssistantStatus().assistantId).toBe("welattr");
    expect(personalAssistantStatus().capabilities.every(c => !c.executable)).toBe(true);
  });
  it("binds plan hashes to the authenticated actor", () => {
    const input = { domain: "daily" as const, instruction: "Günlük hazırlık" };
    expect(preparePersonalPlan("a", input).hash).not.toBe(preparePersonalPlan("b", input).hash);
  });
  it("keeps the four agent identities distinct and denies approval/external actions", () => {
    expect(PILOT_AGENT_REGISTRY.chatgpt.status).toBe("user_selected_provider");
    expect(PILOT_AGENT_REGISTRY.gemini.status).toBe("user_selected_provider");
    expect(PILOT_AGENT_REGISTRY.meta_ai.status).toBe("not_integrated");
    expect(PILOT_AGENT_REGISTRY.welattr.status).toBe("rule_based_draft_only");
    for (const agent of Object.values(PILOT_AGENT_REGISTRY)) {
      expect(agent.canApprove).toBe(false);
      expect(agent.canSendExternal).toBe(false);
    }
  });
  it("blocks pilot access before querying even with a forged scope", () => {
    expect(requireVerifiedPilot).toThrow();
    const execute = vi.fn();
    expect(() => new PilotRepository({ execute } as never, { actorId: "a", ownerId: "b", mode: "personal" })).toThrow();
    expect(() => new PilotRepository({ execute } as never, { actorId: "a", ownerId: "a", mode: "personal" })).toThrow();
    expect(execute).not.toHaveBeenCalled();
  });
});
