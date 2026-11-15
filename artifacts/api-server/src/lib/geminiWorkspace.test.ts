import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rows: [] as any[],
  dbReads: 0,
  sdkCalls: 0,
  sdkOptions: null as unknown,
  generationInput: null as unknown,
}));

vi.mock("@workspace/db", () => ({
  geminiWorkspaceTurnsTable: { ownerClerkUserId: "owner", createdAt: "created", id: "id" },
  db: {
    select: () => {
      mocks.dbReads += 1;
      const chain: any = {
        from: () => chain,
        where: () => chain,
        orderBy: () => chain,
        limit: async () => mocks.rows,
      };
      return chain;
    },
  },
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    constructor(options: unknown) { mocks.sdkOptions = options; }
    models = { generateContent: async (input: unknown) => {
      mocks.sdkCalls += 1;
      mocks.generationInput = input;
      return { text: "Mock Gemini taslağı" };
    } };
  },
}));

import { generateGeminiWorkspaceText, getGeminiWorkspace, sendGeminiInstruction } from "./geminiWorkspace";

const id = "11111111-1111-4111-8111-111111111111";
const oldTurn = {
  id, ownerClerkUserId: "TEST_OWNER", instruction: "Eski talimat",
  reply: "Eski yanıt", status: "answered", failureMessage: null,
  createdAt: new Date(), updatedAt: new Date(),
};

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "test");
  delete process.env.REPLIT_DEPLOYMENT;
  vi.stubEnv("AI_INTEGRATIONS_GEMINI_API_KEY", "MOCK_ONLY");
  vi.stubEnv("AI_INTEGRATIONS_GEMINI_BASE_URL", "https://mock.invalid");
  mocks.rows = [];
  mocks.dbReads = 0;
  mocks.sdkCalls = 0;
  mocks.sdkOptions = null;
  mocks.generationInput = null;
});
afterEach(() => vi.unstubAllEnvs());

describe("Gemini's shared-workspace boundary", () => {
  it("keeps historical turns readable without invoking a model", async () => {
    mocks.rows = [oldTurn];
    const result = await getGeminiWorkspace("TEST_OWNER");
    expect(result.turns[0]?.reply).toBe("Eski yanıt");
    expect(mocks.dbReads).toBe(1);
    expect(mocks.sdkCalls).toBe(0);
  });

  it("blocks the retired standalone send path before DB or model access", async () => {
    await expect(sendGeminiInstruction("TEST_OWNER", { requestId: id, instruction: "Yeni talimat" }))
      .rejects.toMatchObject({ status: 410 });
    expect(mocks.dbReads).toBe(0);
    expect(mocks.sdkCalls).toBe(0);
  });

  it("blocks legacy history in production before querying the database", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(getGeminiWorkspace("TEST_OWNER")).rejects.toMatchObject({ status: 404 });
    expect(mocks.dbReads).toBe(0);
    expect(mocks.sdkCalls).toBe(0);
  });

  it("retains the existing GoogleGenAI transport as a mockable common provider", async () => {
    const result = await generateGeminiWorkspaceText({
      contents: [{ role: "user", parts: [{ text: "Unit-test prompt" }] }],
      systemInstruction: "Shared desk instructions",
      maxOutputTokens: 2048,
    });
    expect(result.text).toBe("Mock Gemini taslağı");
    expect(mocks.sdkCalls).toBe(1);
    expect(mocks.sdkOptions).toMatchObject({
      apiKey: "MOCK_ONLY",
      httpOptions: { baseUrl: "https://mock.invalid", timeout: 45_000, retryOptions: { attempts: 1 } },
    });
    expect(mocks.generationInput).toMatchObject({
      model: "gemini-3.8-flash",
      config: { systemInstruction: "Shared desk instructions", maxOutputTokens: 2048 },
    });
  });

  it("does not call the SDK when provider configuration is missing", async () => {
    vi.stubEnv("AI_INTEGRATIONS_GEMINI_API_KEY", "");
    await expect(generateGeminiWorkspaceText({
      contents: [{ role: "user", parts: [{ text: "Unit-test prompt" }] }],
      systemInstruction: "Shared desk instructions", maxOutputTokens: 100,
    })).rejects.toMatchObject({ status: 503 });
    expect(mocks.sdkCalls).toBe(0);
  });
});
