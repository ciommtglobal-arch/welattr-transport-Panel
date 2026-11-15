import { beforeEach, describe, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({
  answers: [] as Array<unknown[] | (() => unknown[])>,
  saved: [] as any[], call: vi.fn(), execute: vi.fn(), transaction: vi.fn(),
}));
// Legacy orchestration unit fixtures bypass the new closed pilot release gate.
// The gate itself is separately tested; this is not evidence of pilot readiness.
vi.mock("./sharedWorkspace/pilotRepository", () => ({
  requireVerifiedPilot: vi.fn(), PILOT_BLOCKER: "Pilot not verified",
}));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const select = () => {
    const chain: any = {
      from: () => chain, where: () => chain, orderBy: () => chain, limit: () => chain,
      then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
        const next = fake.answers.shift();
        if (!next) return Promise.reject(new Error("Unexpected DB read in isolated test")).then(resolve, reject);
        return Promise.resolve(typeof next === "function" ? next() : next).then(resolve, reject);
      },
    };
    return chain;
  };
  return { ...schema, db: { select, transaction: fake.transaction.mockImplementation(async fn => fn({ select, execute: fake.execute })) } };
});
vi.mock("./memoryService", () => ({
  saveMemoryInTransaction: vi.fn(async (_tx, input) => {
    const row = { ...input, id: `00000000-0000-4000-8000-${String(fake.saved.length + 1).padStart(12, "0")}`,
      version: fake.saved.filter(r => r.topic === input.topic).length + 1, createdAt: new Date(), updatedAt: new Date() };
    fake.saved.push(row);
    return row;
  }),
}));
vi.mock("./deskAiProviders", () => ({
  DESK_AI_AGENT: "provider-records", callDeskProvider: fake.call, ensureDeskCredentials: vi.fn(),
  deskAiModels: () => ({ openai: "gpt-6.1-sol", gemini: "existing-gemini", maxOutputTokens: 2048 }),
}));
import { generateDeskAi, assertDeskRate, deskAiInput } from "./deskAi";
import { decideDeskRecord, deskRecordHash, memoryItem } from "./communicationDesk";
const ctx = { userId: "founder", owner: "founder", founder: true, teamAccess: true };
const input = { requestId: "11111111-1111-4111-8111-111111111111", conversationId: "22222222-2222-4222-8222-222222222222",
  selection: "openai" as const, instruction: "Ortak çalışma taslağı" };
const success = (provider: string) => ({ provider, model: "selected-model", status: "completed", text: `${provider} taslak`, usage: { totalTokens: 8 } });
describe("desk orchestration against isolated fake repository, no actual DB", () => {
  beforeEach(() => { fake.answers.length = 0; fake.saved.length = 0; fake.call.mockReset(); fake.execute.mockClear(); });
  it("rejects non-founder without querying or calling AI", async () => {
    await expect(generateDeskAi({ ...ctx, founder: false }, input)).rejects.toThrow("yalnız kurucunun");
    expect(fake.saved).toHaveLength(0); expect(fake.call).not.toHaveBeenCalled();
  });
  it("requires explicit selection and rejects forged actor/model/status fields", () => {
    expect(deskAiInput.safeParse(input).success).toBe(true);
    for (const extra of [{ actor: "CIO" }, { model: "other" }, { status: "approved" }, { selection: undefined }]) {
      expect(deskAiInput.safeParse({ ...input, ...extra }).success).toBe(false);
    }
  });
  it("reserves before calling, saves pending review, and replays without another call", async () => {
    fake.answers.push([], [], [], [], () => [fake.saved[0]]);
    fake.call.mockImplementation(async provider => {
      expect(fake.saved[0].stateData.status).toBe("processing");
      return success(provider);
    });
    const result = await generateDeskAi(ctx, input);
    expect(result.items[0]).toMatchObject({ status: "pending_review", provider: "openai", conversationId: input.conversationId });
    expect(fake.saved[1].stateData.event.previousId).toBe(fake.saved[0].id);
    fake.answers.push(() => [...fake.saved].reverse());
    const replay = await generateDeskAi(ctx, input);
    expect(replay.reused).toBe(true); expect(fake.call).toHaveBeenCalledTimes(1);
    fake.answers.push(() => [...fake.saved].reverse());
    await expect(generateDeskAi(ctx, { ...input, instruction: "değişti" })).rejects.toThrow("farklı içerikle");
    expect(fake.call).toHaveBeenCalledTimes(1);
  });
  it("sends an explicitly selected Gemini response into the same pending-review record flow", async () => {
    fake.answers.push([], [], [], [], () => [fake.saved[0]]);
    fake.call.mockImplementation(async provider => success(provider));
    const result = await generateDeskAi(ctx, { ...input, selection: "gemini" });
    expect(fake.call).toHaveBeenCalledTimes(1);
    expect(fake.call.mock.calls[0][0]).toBe("gemini");
    expect(result.items[0]).toMatchObject({
      status: "pending_review",
      provider: "gemini",
      conversationId: input.conversationId,
    });
    expect(fake.saved.at(-1)?.stateData.status).toBe("pending_review");
  });
  it("comparison reserves two; independent identical prompts; partial failure is visible", async () => {
    fake.answers.push([], [], [], [], () => [fake.saved[0]], () => [fake.saved[1]]);
    fake.call.mockImplementation(async provider => {
      expect(fake.saved.length).toBeGreaterThanOrEqual(2);
      return provider === "openai" ? success(provider) : { ...success(provider), text: "", status: "failed", errorCode: "provider_error" };
    });
    const result = await generateDeskAi(ctx, { ...input, selection: "compare" });
    expect(fake.call).toHaveBeenCalledTimes(2);
    expect(fake.call.mock.calls[0][1]).toBe(fake.call.mock.calls[1][1]);
    expect(result.items.map(i => i.status)).toEqual(["pending_review", "failed"]);
  });
  it("schema read failure stops before any provider", async () => {
    await expect(generateDeskAi(ctx, input)).rejects.toThrow();
    expect(fake.call).not.toHaveBeenCalled(); expect(fake.saved).toHaveLength(0);
  });
  it("rate limiter counts compare as two and blocks before reserving", async () => {
    fake.answers.push([], [], [{ at: new Date() }, { at: new Date() }]);
    await expect(generateDeskAi(ctx, { ...input, selection: "compare" })).rejects.toThrow("dakikada");
    expect(fake.call).not.toHaveBeenCalled(); expect(fake.saved).toHaveLength(0);
    expect(() => assertDeskRate(Array.from({ length: 20 }, () => new Date(Date.now() - 120_000)), 1, Date.now())).toThrow();
  });
  it("only an exact CIO decision creates a new version, without model execution", async () => {
    fake.answers.push([], [], [], [], () => [fake.saved[0]]);
    fake.call.mockResolvedValue(success("openai"));
    const { items: [item] } = await generateDeskAi(ctx, input);
    const generated = fake.saved[1];
    const decision = { decision: "approved" as const, version: item.version!, hash: item.hash!, note: "İncelendi" };
    fake.answers.push([generated], [generated]);
    const approved = await decideDeskRecord(ctx, item.id, decision);
    expect(approved.status).toBe("approved"); expect(approved.version).toBe(3);
    expect(fake.call).toHaveBeenCalledTimes(1);
    const changed = { ...generated, stateData: { ...generated.stateData, ai: { ...generated.stateData.ai, model: "forged" } } };
    fake.answers.push([changed], [changed]);
    await expect(decideDeskRecord(ctx, item.id, decision)).rejects.toThrow("İçerik bütünlüğü");
    expect(deskRecordHash(changed.stateData)).not.toBe(item.hash);
  });
  it("a stranded reservation is shown as unconfirmed, never auto-retried", async () => {
    fake.answers.push([], [], [], [], () => [fake.saved[0]]);
    fake.call.mockResolvedValue(success("openai"));
    await generateDeskAi(ctx, input);
    const claim = fake.saved[0];
    const item = memoryItem({ ...claim, createdAt: new Date(Date.now() - 180_000) }, claim.stateData);
    expect(item.status).toBe("delivery_unconfirmed");
    fake.answers.push([claim]);
    await generateDeskAi(ctx, input);
    expect(fake.call).toHaveBeenCalledTimes(1);
  });
});
