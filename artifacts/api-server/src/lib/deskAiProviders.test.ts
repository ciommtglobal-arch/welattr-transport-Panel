import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const gemini = vi.hoisted(() => vi.fn());
vi.mock("./geminiWorkspace", () => ({ GEMINI_WORKSPACE_MODEL: "existing-gemini", generateGeminiWorkspaceText: gemini }));
import { callDeskProvider, deskAiModels, ensureDeskCredentials } from "./deskAiProviders";
const fetchMock = vi.fn();
describe("one-shot desk provider transports (no real HTTP)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("OPENAI_API_KEY", "unit-test-credential");
    vi.stubEnv("AI_INTEGRATIONS_GEMINI_API_KEY", "unit-test-gemini");
    vi.stubEnv("AI_INTEGRATIONS_GEMINI_BASE_URL", "https://unused.invalid");
    vi.stubEnv("MMT_DESK_OPENAI_MODEL", "");
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  it("uses the requested default and does not upgrade/fallback", () => {
    expect(deskAiModels().openai).toBe("gpt-6.1-sol");
    vi.stubEnv("MMT_DESK_OPENAI_MODEL", "explicit-admin-model");
    expect(deskAiModels().openai).toBe("explicit-admin-model");
  });
  it("uses official Responses, bounded output, no tools, and records usage", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ status: "completed", id: "resp_test",
      output: [{ type: "reasoning", content: [{ type: "summary_text", text: "hidden" }] },
        { type: "message", content: [{ type: "output_text", text: "Taslak" }] }],
      usage: { input_tokens: 12, output_tokens: 20, total_tokens: 32 } }) });
    const result = await callDeskProvider("openai", "Talimat", "gpt-6.1-sol");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(request.redirect).toBe("error");
    expect(JSON.parse(request.body)).toMatchObject({ model: "gpt-6.1-sol", max_output_tokens: 2048, store: false, tools: [] });
    expect(result).toMatchObject({ text: "Taslak", status: "completed", usage: { inputTokens: 12, outputTokens: 20, totalTokens: 32 } });
    expect(JSON.stringify(result)).not.toContain("unit-test-credential");
  });
  it.each([401, 404, 429, 500])("does not retry HTTP %i or leak error bodies", async status => {
    fetchMock.mockResolvedValue({ ok: false, status, json: vi.fn(() => { throw new Error("must not read private body"); }) });
    expect((await callDeskProvider("openai", "prompt", "gpt-6.1-sol")).status).toBe("failed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("fails closed before HTTP if the credential is missing", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    expect(() => ensureDeskCredentials(["openai"])).toThrow();
    expect((await callDeskProvider("openai", "prompt", "model")).status).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("uses existing Gemini transport and bounded output without other provider", async () => {
    gemini.mockResolvedValue({ text: "Gemini taslağı", candidates: [{ finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 7, totalTokenCount: 12 } });
    const result = await callDeskProvider("gemini", "prompt", "existing-gemini");
    expect(gemini).toHaveBeenCalledWith(expect.objectContaining({ model: "existing-gemini", maxOutputTokens: 2048 }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "completed", provider: "gemini", usage: { totalTokens: 12 } });
  });
  it("marks uncertain delivery and incomplete output failed, never retries", async () => {
    fetchMock.mockRejectedValueOnce(new Error("private upstream URL"));
    expect((await callDeskProvider("openai", "prompt", "model")).errorCode).toBe("delivery_unconfirmed");
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({
      status: "incomplete", output: [], usage: { total_tokens: 2048 },
    }) });
    expect((await callDeskProvider("openai", "prompt", "model")).usage.totalTokens).toBe(2048);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
