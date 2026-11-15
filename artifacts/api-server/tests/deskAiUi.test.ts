import { describe, expect, it } from "vitest";
import {
  groupConversations, turnsOf, providerOutputUsable, payloadSignature, fmtTokens,
  providerName, reviewProviderFor, isServerGenerated,
} from "../../mmt-global-website/src/components/communication-desk/desk-ai-helpers";
type DeskItem = Parameters<typeof providerOutputUsable>[0];
type DeskSection = Parameters<typeof groupConversations>[0][number];
const item: DeskItem = { id: "v2", conversationId: "conversation", correlationId: "request:openai",
  provider: "openai", providerStatus: "completed", model: "gpt-6.1-sol",
  title: "Talimat", body: "Yanıt", source: "ChatGPT", status: "pending_review", version: 2, at: "2026-11-14T12:00:00Z" };
describe("shared conversation presentation", () => {
  it("collapses versions but retains the two different comparison answers", () => {
    const sections: DeskSection[] = [
      { key: "ai", state: "ready", message: "", limited: false, items: [item, { ...item, id: "gem", provider: "gemini", correlationId: "request:gemini" }] },
      { key: "history", state: "ready", message: "", limited: false, items: [item, { ...item, id: "v1", version: 1, providerStatus: "processing" }] },
    ];
    const conversations = groupConversations(sections);
    expect(conversations).toHaveLength(1);
    expect(conversations[0].items).toHaveLength(2);
    expect(turnsOf(conversations[0])).toHaveLength(1);
    expect(turnsOf(conversations[0])[0].items).toHaveLength(2);
  });
  it("rejects unknown, failed and incomplete provider status for approval", () => {
    expect(providerOutputUsable(item)).toBe(true);
    for (const providerStatus of [undefined, "delivery_unconfirmed", "failed", "processing", "incomplete"]) {
      expect(providerOutputUsable({ ...item, providerStatus })).toBe(false);
    }
    expect(providerOutputUsable({ ...item, errorCode: "provider_error" })).toBe(false);
  });
  it("request signatures bind provider, task, prompt and conversation", () => {
    const input = { selection: "openai" as const, conversationId: "a", instruction: "b" };
    expect(payloadSignature(input)).toBe(payloadSignature({ ...input }));
    for (const change of [
      { selection: "gemini" as const },
      { selection: "google_ai_studio_gemini" as const },
      { taskId: 5 }, { conversationId: "other" }, { instruction: "changed" },
    ]) {
      expect(payloadSignature({ ...input, ...change })).not.toBe(payloadSignature(input));
    }
  });
  it("keeps Google AI Studio and Replit Model Farm Gemini identities distinct", () => {
    const studio = { ...item, provider: "google_ai_studio_gemini" as const };
    expect(providerName.gemini).toContain("Replit Model Farm");
    expect(providerName.google_ai_studio_gemini).toContain("Google AI Studio");
    expect(reviewProviderFor("google_ai_studio_gemini")).toBe("openai");
    expect(isServerGenerated(studio)).toBe(true);
  });
  it("unknown token usage is not presented as free or zero", () => {
    expect(fmtTokens(item)).toBe("sunucu bildirmedi");
    expect(fmtTokens({ ...item, totalTokens: 0 })).toContain("toplam 0");
  });
});
