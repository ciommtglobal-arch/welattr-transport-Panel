import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const gemini = vi.hoisted(() => vi.fn());
vi.mock("./geminiWorkspace", () => ({ GEMINI_WORKSPACE_MODEL: "existing-gemini", generateGeminiWorkspaceText: gemini }));
import { callDeskProvider, deskAiModels, ensureDeskCredentials, DESK_PROVIDER_TIMEOUT_MS, MAX_SAFE_PROVIDER_RETRIES } from "./deskAiProviders";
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
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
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
    const timeoutSignal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeoutSignal);
    const result = await callDeskProvider("openai", "Talimat", "gpt-6.1-sol");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(request.redirect).toBe("error");
    expect(DESK_PROVIDER_TIMEOUT_MS).toBe(45_000);
    expect(timeout).toHaveBeenCalledWith(45_000);
    expect(request.signal).toBe(timeoutSignal);
    expect(JSON.parse(request.body)).toMatchObject({ model: "gpt-6.1-sol", max_output_tokens: 2048, store: false, tools: [] });
    expect(result).toMatchObject({ text: "Taslak", status: "completed", usage: { inputTokens: 12, outputTokens: 20, totalTokens: 32 } });
    expect(JSON.stringify(result)).not.toContain("unit-test-credential");
  });
  it.each([401, 404, 500])("does not retry permanent HTTP %i failures or leak error bodies", async status => {
    fetchMock.mockResolvedValue({ ok: false, status, json: vi.fn(() => { throw new Error("must not read private body"); }) });
    const result = await callDeskProvider("openai", "prompt", "gpt-6.1-sol");
    expect(result.status).toBe("failed");
    expect(result.attemptCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("retries only explicit OpenAI 429 rejections with capped exponential backoff", async () => {
    let calls = 0;
    fetchMock.mockImplementation(async () => {
      calls += 1;
      if (calls <= 3) return { ok: false, status: 429, headers: { get: () => calls === 1 ? "30" : null } };
      return { ok: true, json: async () => ({ status: "completed", id: "resp_retry",
        output: [{ type: "message", content: [{ type: "output_text", text: "Taslak" }] }],
        usage: { total_tokens: 4 } }) };
    });
    const sleep = vi.fn(async (_ms: number) => undefined);
    const result = await callDeskProvider("openai", "prompt", "model", sleep);
    expect(MAX_SAFE_PROVIDER_RETRIES).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2000, 500, 1000]);
    expect(result).toMatchObject({ status: "completed", attemptCount: 4, retryCount: 3 });
    expect(result.retryHistory).toHaveLength(3);
    expect(result.retryHistory.every(retry => retry.statusCode === 429 && retry.at.endsWith("Z"))).toBe(true);
  });
  it("stops after three safe retries and never retries an ambiguous transport failure", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, headers: { get: () => null } });
    const sleep = vi.fn(async (_ms: number) => undefined);
    const rateLimited = await callDeskProvider("openai", "prompt", "model", sleep);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sleep).toHaveBeenCalledTimes(3);
    expect(rateLimited).toMatchObject({ status: "failed", errorCode: "provider_rate_limit", attemptCount: 4, retryCount: 3 });
    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new Error("ambiguous transport timeout"));
    const ambiguous = await callDeskProvider("openai", "prompt", "model", sleep);
    expect(ambiguous).toMatchObject({ status: "failed", errorCode: "delivery_unconfirmed", attemptCount: 1, retryCount: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledTimes(3);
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
  it("retries a Gemini HTTP 429 exactly once without invoking any other provider", async () => {
    gemini.mockRejectedValueOnce(Object.assign(new Error("rate limit"), { status: 429 }));
    gemini.mockResolvedValueOnce({ text: "Gemini taslağı", candidates: [{ finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 3, totalTokenCount: 5 } });
    const sleep = vi.fn(async (_ms: number) => undefined);
    const result = await callDeskProvider("gemini", "prompt", "existing-gemini", sleep);
    expect(gemini).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(250);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "completed", attemptCount: 2, retryCount: 1 });
  });
  it("marks uncertain delivery and incomplete output failed, never retries", async () => {
    fetchMock.mockRejectedValueOnce(new Error("private upstream URL"));
    expect((await callDeskProvider("openai", "prompt", "model"))).toMatchObject({
      errorCode: "delivery_unconfirmed", attemptCount: 1, retryCount: 0,
    });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({
      status: "incomplete", output: [], usage: { total_tokens: 2048 },
    }) });
    expect((await callDeskProvider("openai", "prompt", "model")).usage.totalTokens).toBe(2048);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
