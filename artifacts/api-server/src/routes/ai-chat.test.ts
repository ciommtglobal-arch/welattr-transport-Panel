import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  userId: "",
  callDraft: vi.fn(),
  models: vi.fn(),
}));
vi.mock("@clerk/express", () => ({
  getAuth: () => ({ userId: state.userId || null }),
}));
vi.mock("../lib/deskAiProviders", () => ({
  callDeskProviderDraft: state.callDraft,
  deskAiModels: state.models,
}));

import router from "./ai-chat";

function testApp() {
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  app.use("/api", router);
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.userId = "cio-test-subject";
  state.callDraft.mockResolvedValue({
    status: "completed",
    text: "Güvenli taslak",
    model: "unit-test-model",
    errorCode: undefined,
  });
  state.models.mockReturnValue({ openai: "unit-test-model" });
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("FOUNDER_CLERK_USER_IDS", "cio-test-subject");
});

afterEach(() => vi.unstubAllEnvs());

describe("POST /api/ai/chat", () => {
  it("requires a Clerk session and server-side CIO allowlist match", async () => {
    state.userId = "";
    expect((await request(testApp()).post("/api/ai/chat").send({ prompt: "draft" })).status).toBe(401);
    state.userId = "other-test-subject";
    expect((await request(testApp()).post("/api/ai/chat").send({ prompt: "draft" })).status).toBe(403);
    expect(state.callDraft).not.toHaveBeenCalled();
  });

  it("rejects invalid fields and oversized request bodies before provider use", async () => {
    const app = testApp();
    expect((await request(app).post("/api/ai/chat").send({ prompt: "draft", approved: true })).status).toBe(400);
    expect((await request(app).post("/api/ai/chat").send({ prompt: "x".repeat(9_000) })).status).toBe(413);
    expect(state.callDraft).not.toHaveBeenCalled();
  });

  it("returns only a pending CIO-review draft and does not accept client approval", async () => {
    const response = await request(testApp()).post("/api/ai/chat").send({ prompt: "Prepare a draft." });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "draft",
      approvalState: "pending_approval",
      requiresCioApproval: true,
      provider: "openai",
      text: "Güvenli taslak",
    });
    expect(state.callDraft).toHaveBeenCalledOnce();
  });

  it("limits each allowlisted user to five requests per minute", async () => {
    state.userId = "cio-rate-limit-test-subject";
    vi.stubEnv("FOUNDER_CLERK_USER_IDS", state.userId);
    const app = testApp();
    for (let i = 0; i < 5; i += 1) {
      expect((await request(app).post("/api/ai/chat").send({ prompt: `draft-${i}` })).status).toBe(200);
    }
    const limited = await request(app).post("/api/ai/chat").send({ prompt: "one more" });
    expect(limited.status).toBe(429);
    expect(state.callDraft).toHaveBeenCalledTimes(5);
  });

  it("returns a controlled error without exposing provider details", async () => {
    state.userId = "cio-provider-error-test-subject";
    vi.stubEnv("FOUNDER_CLERK_USER_IDS", state.userId);
    state.callDraft.mockRejectedValue(new Error("private provider credential"));
    const response = await request(testApp()).post("/api/ai/chat").send({ prompt: "draft" });
    expect(response.status).toBe(503);
    expect(response.text).not.toContain("private provider credential");
  });
});
