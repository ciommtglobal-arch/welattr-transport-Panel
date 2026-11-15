import { describe, expect, it } from "vitest";
import { assertDeskDecision, assertDeskTransition, deskDecision, deskEnabled, deskHash, deskInput, metaHandoffInput } from "./communicationDeskPolicy";
import { getTableConfig } from "drizzle-orm/pg-core";
import { memoryStore, memoryCounters, nonceStore, memoryArchive, memoryImportBatches } from "@workspace/db/schema";

describe("preview desk boundary", () => {
  it("never opens in production or unknown environments", () => {
    for (const env of [{}, { NODE_ENV: "production" }, { NODE_ENV: "development", REPLIT_DEPLOYMENT: "1" }]) {
      expect(deskEnabled(env)).toBe(false);
    }
    expect(deskEnabled({ NODE_ENV: "development" })).toBe(true);
  });
  it("rejects server-owned fields and whitespace records", () => {
    const input = { requestId: "12345678-1234-4123-8123-123456789012", kind: "ai_output", source: "ChatGPT", title: "Rapor", body: "Elle eklenen çıktı" };
    expect(deskInput.safeParse(input).success).toBe(true);
    for (const patch of [{ actor: "founder" }, { approved: true }, { body: " " }, { taskId: -1 }, { source: "system" }]) {
      expect(deskInput.safeParse({ ...input, ...patch }).success).toBe(false);
    }
  });
  it("requires explicit decision and note, never approval by default", () => {
    expect(deskDecision.safeParse({ version: 1, hash: "a".repeat(64) }).success).toBe(false);
    expect(deskDecision.safeParse({ version: 1, hash: "a".repeat(64), decision: "approved", note: "  " }).success).toBe(false);
  });
  it("accepts only bounded manual handoff text and rejects empty/forged control fields", () => {
    const handoff = {
      requestId: "12345678-1234-4123-8123-123456789012",
      conversationId: "12345678-1234-4123-8123-123456789013",
      targetProvider: "gemini",
      title: "Meta text review",
      text: "Quoted untrusted content",
    };
    expect(metaHandoffInput.safeParse(handoff).success).toBe(true);
    expect(metaHandoffInput.safeParse({ ...handoff, text: "   " }).success).toBe(false);
    expect(metaHandoffInput.safeParse({ ...handoff, targetProvider: "meta_ai" }).success).toBe(false);
    expect(metaHandoffInput.safeParse({ ...handoff, source: "Meta AI", approved: true }).success).toBe(false);
    expect(metaHandoffInput.safeParse({ ...handoff, text: "x".repeat(8001) }).success).toBe(false);
  });
  it("binds the founder decision to pending status, version and content", () => {
    const current = { version: 1, hash: deskHash("record"), status: "pending_review" };
    const decision = { ...current, decision: "approved" as const, note: "İncelendi" };
    expect(() => assertDeskDecision(true, current, decision)).not.toThrow();
    expect(() => assertDeskDecision(false, current, decision)).toThrow();
    expect(() => assertDeskDecision(true, { ...current, version: 2 }, decision)).toThrow();
    expect(() => assertDeskDecision(true, { ...current, hash: deskHash("changed") }, decision)).toThrow();
    for (const status of ["approved", "recorded", "rejected", "revision_requested", "awaiting_provider_action"]) {
      expect(() => assertDeskDecision(true, { ...current, status }, decision)).toThrow();
    }
  });
  it("allows only requester, provider, and CIO state-machine transitions", () => {
    expect(() => assertDeskTransition(null, "processing", "requester")).not.toThrow();
    expect(() => assertDeskTransition("processing", "pending_review", "provider")).not.toThrow();
    expect(() => assertDeskTransition("processing", "failed", "provider")).not.toThrow();
    expect(() => assertDeskTransition("pending_review", "revision_requested", "cio")).not.toThrow();
    const invalidTransitions: Array<[string | null, string, "requester" | "provider" | "cio"]> = [
      ["pending_review", "approved", "provider"],
      ["failed", "pending_review", "provider"],
      ["approved", "pending_review", "cio"],
      [null, "approved", "requester"],
    ];
    invalidTransitions.forEach(([from, to, actor]) =>
      expect(() => assertDeskTransition(from, to, actor)).toThrow("İzin verilmeyen durum geçişi"));
    expect(() => assertDeskTransition("awaiting_provider_action", "pending_review", "provider"))
      .toThrow("İzin verilmeyen durum geçişi");
    expect(() => assertDeskTransition("awaiting_provider_action", "approved", "cio"))
      .toThrow("İzin verilmeyen durum geçişi");
  });
});

describe("existing memory schema extracted without changing table contracts", () => {
  it("retains five original tables, keys, indexes and constraints", () => {
    const store = getTableConfig(memoryStore);
    expect(store.name).toBe("memory_store");
    expect(store.columns.map(c => c.name)).toEqual([
      "id", "owner_clerk_user_id", "session_key", "agent_name", "topic", "version", "state_data",
      "source_origin", "original_created_at", "imported_at", "agent_identity", "verification_status", "created_at", "updated_at",
    ]);
    expect(store.columns.find(c => c.name === "id")?.getSQLType()).toBe("uuid");
    expect(store.columns.find(c => c.name === "verification_status")?.default).toBe("raw_import");
    expect(store.columns.find(c => c.name === "source_origin")?.default).toBe("mmt_internal");
    expect(store.indexes.map(i => i.config.name)).toEqual(["memory_store_version_unique", "memory_store_topic_idx"]);
    expect(store.checks.map(c => c.name)).toEqual(["memory_store_version_positive", "memory_store_verification_status_check"]);
    expect(getTableConfig(memoryCounters).primaryKeys[0].columns.map(c => c.name)).toEqual(["owner_clerk_user_id", "session_key", "agent_name", "topic"]);
    expect(getTableConfig(nonceStore).name).toBe("nonce_store");
    expect(getTableConfig(memoryArchive).indexes.map(i => i.config.name)).toContain("memory_archive_source_record_unique");
    expect(getTableConfig(memoryImportBatches).checks.map(c => c.name)).toEqual(["memory_import_status_check", "memory_import_counts_nonnegative"]);
  });
});
