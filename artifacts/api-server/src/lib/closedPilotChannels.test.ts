import { describe, expect, it } from "vitest";
import { externalChannelDecision } from "./closedPilotChannels";

describe("closed pilot external channels", () => {
  it.each([
    ["whatsapp_business", "inbound_webhook"],
    ["whatsapp_business", "outbound_message"],
    ["corporate_email", "inbound_webhook"],
    ["corporate_email", "outbound_message"],
  ] as const)("keeps %s %s disabled until a CIO-approved action path exists", (channel, action) => {
    const result = externalChannelDecision(channel, action);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("CIO");
  });
});
