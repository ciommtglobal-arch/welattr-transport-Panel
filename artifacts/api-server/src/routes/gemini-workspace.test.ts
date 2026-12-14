import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  actor: "TEST_FOUNDER" as string | null,
  get: vi.fn(),
  ping: vi.fn(),
}));
vi.mock("../lib/logisticsWorkflowAuth", () => ({
  requireLogisticsFounder: (_req: unknown, res: any) => {
    if (!mocks.actor) { res.status(403).json({ error: "Kurucu yetkisi yok." }); return null; }
    return { userId: mocks.actor, isFounder: true };
  },
}));
vi.mock("../lib/geminiWorkspace", async importOriginal => {
  const original = await importOriginal<typeof import("../lib/geminiWorkspace")>();
  return { ...original, getGeminiWorkspace: mocks.get };
});
vi.mock("../lib/googleAiStudioGemini", () => ({
  pingGoogleAiStudioGemini: mocks.ping,
}));
import router from "./gemini-workspace";
const app = express();
app.use(express.json({ limit: "32kb" }), router);
const turn = {
  id: "11111111-1111-4111-8111-111111111111", instruction: "TEST: görev paylaşımını özetle.",
  reply: "Bu bir öneridir; dış işlem yapılmadı.", status: "answered",
  failureMessage: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
};
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("REPLIT_DEPLOYMENT", "");
  vi.stubEnv("GEMINI_API_KEY", "");
  mocks.actor = "TEST_FOUNDER";
  mocks.get.mockReset().mockResolvedValue({ mode: "preview_drafts_only", model: "gemini-3.8-flash", turns: [turn] });
  mocks.ping.mockReset().mockResolvedValue({ model: "gemini-2.5-flash", text: "OK" });
});
afterEach(() => vi.unstubAllEnvs());
describe("Founder Gemini preview API", () => {
  it("returns founder-scoped history and no-store", async () => {
    const res = await request(app).get("/gemini/workspace");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(mocks.get).toHaveBeenCalledWith("TEST_FOUNDER");
    expect(res.body.turns[0].reply).toBe(turn.reply);
  });
  it.each(["production", "staging", ""])("blocks non-preview environment %s", async env => {
    vi.stubEnv("NODE_ENV", env);
    expect((await request(app).post("/gemini/workspace").send({})).status).toBe(404);
  });
  it("blocks a deployment even if NODE_ENV is development", async () => {
    vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("REPLIT_DEPLOYMENT", "1");
    expect((await request(app).get("/gemini/workspace")).status).toBe(404);
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("rejects non-founders before history or model access", async () => {
    mocks.actor = null;
    expect((await request(app).get("/gemini/workspace")).status).toBe(403);
    expect((await request(app).post("/gemini/workspace").send({ requestId: turn.id, instruction: turn.instruction })).status).toBe(403);
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("preserves old history but directs new Gemini work to the shared desk", async () => {
    const res = await request(app).post("/gemini/workspace").send({ requestId: turn.id, instruction: turn.instruction });
    expect(res.status).toBe(410);
    expect(res.body.communicationDesk).toBe("/staff/iletisim-masasi");
    expect(res.body.selection).toBe("gemini");
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("rejects oversized body before service access", async () => {
    expect((await request(app).post("/gemini/workspace").send({ instruction: "x".repeat(18_000) })).status).toBe(413);
  });

  it("reports an absent key without exposing details or calling the provider", async () => {
    const result = await request(app).post("/staff/ai/gemini-health").send({ ping: true });
    expect(result.status).toBe(503);
    expect(result.body).toMatchObject({ configured: false });
    expect(result.text).not.toContain("GEMINI_API_KEY=");
    expect(mocks.ping).not.toHaveBeenCalled();
  });

  it("does not call Gemini unless the body is exactly { ping: true }", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-only-key");
    for (const body of [{}, { ping: false }, { ping: "true" }, { ping: true, model: "forged" }]) {
      const result = await request(app).post("/staff/ai/gemini-health").send(body);
      expect(result.status).toBe(200);
      expect(result.body).toMatchObject({ configured: true, pinged: false });
    }
    expect(mocks.ping).not.toHaveBeenCalled();
  });

  it("requires the existing founder session before revealing configuration or pinging", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-only-key");
    mocks.actor = null;
    const result = await request(app).post("/staff/ai/gemini-health").send({ ping: true });
    expect(result.status).toBe(403);
    expect(result.text).not.toContain("configured");
    expect(mocks.ping).not.toHaveBeenCalled();
  });

  it("performs one mocked ping for the exact founder request and returns one bounded line", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-only-key");
    const result = await request(app).post("/staff/ai/gemini-health").send({ ping: true });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      configured: true,
      pinged: true,
      model: "gemini-2.5-flash",
      text: "OK",
    });
    expect(mocks.ping).toHaveBeenCalledTimes(1);
  });

  it("does not expose provider failures or credentials", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-only-key");
    mocks.ping.mockRejectedValueOnce(new Error("private provider credentials"));
    const result = await request(app).post("/staff/ai/gemini-health").send({ ping: true });
    expect(result.status).toBe(502);
    expect(result.text).not.toContain("private provider credentials");
    expect(result.text).not.toContain("test-only-key");
  });
});
