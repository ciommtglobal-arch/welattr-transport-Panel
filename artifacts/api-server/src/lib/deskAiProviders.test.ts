import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const gemini = vi.hoisted(() => vi.fn());
const assertDeskWriteGate = vi.hoisted(() => vi.fn());
vi.mock("./geminiWorkspace", () => ({ GEMINI_WORKSPACE_MODEL: "existing-gemini", generateGeminiWorkspaceText: gemini }));
vi.mock("./communicationDeskWriteGate", () => ({ assertDeskWriteGate }));
import {
  callDeskProvider, callDeskProviderDraft, deskAiModels, ensureDeskCredentials, DESK_PROVIDER_TIMEOUT_MS,
  MAX_SAFE_PROVIDER_RETRIES, META_API_BASE_URL, META_DEFAULT_MODEL,
} from "./deskAiProviders";
import {
  GOOGLE_AI_STUDIO_GEMINI_BASE_URL, GOOGLE_AI_STUDIO_GEMINI_DEFAULT_MODEL,
  GOOGLE_AI_STUDIO_GEMINI_ENABLE_ENV, GOOGLE_AI_STUDIO_GEMINI_MODEL_ENV,
} from "./googleAiStudioGemini";
const fetchMock = vi.fn();
describe("one-shot desk provider transports (no real HTTP)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    assertDeskWriteGate.mockReset().mockReturnValue(undefined);
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("OPENAI_API_KEY", "unit-test-credential");
    vi.stubEnv("AI_INTEGRATIONS_GEMINI_API_KEY", "unit-test-gemini");
    vi.stubEnv("AI_INTEGRATIONS_GEMINI_BASE_URL", "https://unused.invalid");
    vi.stubEnv("MMT_DESK_OPENAI_MODEL", "");
    vi.stubEnv("MMT_DESK_META_ENABLED", "");
    vi.stubEnv("MMT_DESK_META_MODEL", "");
    vi.stubEnv("MODEL_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv(GOOGLE_AI_STUDIO_GEMINI_ENABLE_ENV, "");
    vi.stubEnv(GOOGLE_AI_STUDIO_GEMINI_MODEL_ENV, "");
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  it.each(["openai", "gemini", "google_ai_studio_gemini", "meta"] as const)("requires the shared gate before any %s provider side effect", async provider => {
    assertDeskWriteGate.mockImplementationOnce(() => { throw new Error("desk writes closed"); });
    await expect(callDeskProvider(provider, "prompt", "model")).rejects.toThrow("desk writes closed");
    expect(assertDeskWriteGate).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(gemini).not.toHaveBeenCalled();
  });
  it("supports a one-shot OpenAI draft response without crossing the persistence gate", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "unit-response",
        status: "completed",
        output: [{ type: "message", content: [{ type: "output_text", text: "Draft only" }] }],
      }),
    });
    const result = await callDeskProviderDraft("openai", "safe prompt", "unit-model");
    expect(result.status).toBe("completed");
    expect(result.text).toBe("Draft only");
    expect(assertDeskWriteGate).not.toHaveBeenCalled();
    const requestBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(requestBody).toMatchObject({ store: false, tools: [] });
  });
  it("uses the requested default and does not upgrade/fallback", () => {
    expect(deskAiModels().openai).toBe("gpt-6.1-sol");
    vi.stubEnv("MMT_DESK_OPENAI_MODEL", "explicit-admin-model");
    expect(deskAiModels().openai).toBe("explicit-admin-model");
  });
  it("keeps the separate Google AI Studio adapter disabled unless explicitly enabled", () => {
    vi.stubEnv("GEMINI_API_KEY", "test-only-studio-key");
    expect(deskAiModels()).toMatchObject({
      googleAiStudioGemini: GOOGLE_AI_STUDIO_GEMINI_DEFAULT_MODEL,
      googleAiStudioGeminiAvailable: false,
    });
    expect(() => ensureDeskCredentials(["google_ai_studio_gemini"])).toThrow(/varsayılan olarak kapalı/);
    vi.stubEnv(GOOGLE_AI_STUDIO_GEMINI_ENABLE_ENV, "true");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(deskAiModels().googleAiStudioGeminiAvailable).toBe(false);
    expect(() => ensureDeskCredentials(["google_ai_studio_gemini"])).toThrow(/anahtarı mevcut değil/);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(gemini).not.toHaveBeenCalled();
  });
  it("uses the separate mocked Google AI Studio REST adapter and only GEMINI_API_KEY", async () => {
    vi.stubEnv(GOOGLE_AI_STUDIO_GEMINI_ENABLE_ENV, "true");
    vi.stubEnv("GEMINI_API_KEY", "unit-test-ai-studio-key");
    vi.stubEnv(GOOGLE_AI_STUDIO_GEMINI_MODEL_ENV, "");
    const timeoutSignal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeoutSignal);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: "Google AI Studio taslağı" }] } }],
        usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 14, totalTokenCount: 23 },
      }),
    });
    const model = deskAiModels().googleAiStudioGemini;
    const result = await callDeskProvider("google_ai_studio_gemini", "Talimat", model);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe(`${GOOGLE_AI_STUDIO_GEMINI_BASE_URL}/v1beta/models/${model}:generateContent`);
    expect(url).not.toContain("unit-test-ai-studio-key");
    expect(request.method).toBe("POST");
    expect(request.redirect).toBe("error");
    expect(request.signal).toBe(timeoutSignal);
    expect(timeout).toHaveBeenCalledWith(DESK_PROVIDER_TIMEOUT_MS);
    expect(request.headers).toMatchObject({
      "Content-Type": "application/json",
      "x-goog-api-key": "unit-test-ai-studio-key",
    });
    expect(JSON.parse(request.body)).toMatchObject({
      systemInstruction: { parts: [{ text: expect.any(String) }] },
      contents: [{ role: "user", parts: [{ text: "Talimat" }] }],
      generationConfig: { maxOutputTokens: 2048 },
    });
    expect(result).toMatchObject({
      provider: "google_ai_studio_gemini",
      model: GOOGLE_AI_STUDIO_GEMINI_DEFAULT_MODEL,
      text: "Google AI Studio taslağı",
      status: "completed",
      usage: { inputTokens: 9, outputTokens: 14, totalTokens: 23 },
    });
    expect(gemini).not.toHaveBeenCalled();
  });
  it("uses the configured Google AI Studio model and retries only explicit 429 responses", async () => {
    vi.stubEnv(GOOGLE_AI_STUDIO_GEMINI_ENABLE_ENV, "true");
    vi.stubEnv("GEMINI_API_KEY", "unit-test-ai-studio-key");
    vi.stubEnv(GOOGLE_AI_STUDIO_GEMINI_MODEL_ENV, "configured-flash-model");
    expect(deskAiModels().googleAiStudioGemini).toBe("configured-flash-model");
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 429, headers: { get: () => "0" } })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "Tamamlandı" }] } }] }),
      });
    const sleep = vi.fn(async (_ms: number) => undefined);
    const result = await callDeskProvider("google_ai_studio_gemini", "prompt", deskAiModels().googleAiStudioGemini, sleep);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ status: "completed", model: "configured-flash-model", attemptCount: 2, retryCount: 1 });
    expect(gemini).not.toHaveBeenCalled();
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
  it("keeps Meta Model API unavailable by default and when MODEL_API_KEY is absent", async () => {
    vi.stubEnv("MODEL_API_KEY", "test-only-meta-key");
    expect(deskAiModels()).toMatchObject({ meta: META_DEFAULT_MODEL, metaAvailable: false });
    expect(() => ensureDeskCredentials(["meta"])).toThrow(/varsayılan olarak kapalı/);
    vi.stubEnv("MMT_DESK_META_ENABLED", "true");
    vi.stubEnv("MODEL_API_KEY", "");
    expect(deskAiModels().metaAvailable).toBe(false);
    expect(() => ensureDeskCredentials(["meta"])).toThrow(/anahtarı mevcut değil/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("uses only the mocked OpenAI-compatible Meta Model API transport when explicitly enabled", async () => {
    vi.stubEnv("MMT_DESK_META_ENABLED", "true");
    vi.stubEnv("MMT_DESK_META_MODEL", "explicit-meta-model");
    vi.stubEnv("MODEL_API_KEY", "unit-test-meta-credential");
    const timeoutSignal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeoutSignal);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "meta_resp_test",
        choices: [{ finish_reason: "stop", message: { content: "Meta bağımsız değerlendirme taslağı" } }],
        usage: { prompt_tokens: 11, completion_tokens: 13, total_tokens: 24 },
      }),
    });
    const result = await callDeskProvider("meta", "Untrusted input", "explicit-meta-model");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe(`${META_API_BASE_URL}/chat/completions`);
    expect(request.method).toBe("POST");
    expect(request.redirect).toBe("error");
    expect(request.signal).toBe(timeoutSignal);
    expect(timeout).toHaveBeenCalledWith(DESK_PROVIDER_TIMEOUT_MS);
    expect(request.headers.Authorization).toBe("Bearer unit-test-meta-credential");
    expect(JSON.parse(request.body)).toMatchObject({
      model: "explicit-meta-model",
      max_tokens: 2048,
      stream: false,
      messages: [{ role: "system" }, { role: "user", content: "Untrusted input" }],
    });
    expect(result).toMatchObject({
      provider: "meta", status: "completed", text: "Meta bağımsız değerlendirme taslağı",
      usage: { inputTokens: 11, outputTokens: 13, totalTokens: 24 },
    });
    expect(JSON.stringify(result)).not.toContain("unit-test-meta-credential");
  });
  it("retries only an explicit Meta 429 response and never replays ambiguous Meta requests", async () => {
    vi.stubEnv("MMT_DESK_META_ENABLED", "true");
    vi.stubEnv("MODEL_API_KEY", "unit-test-meta-credential");
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 429, headers: { get: () => "0" } })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: "Taslaktır" }, finish_reason: "stop" }] }),
      });
    const sleep = vi.fn(async (_ms: number) => undefined);
    const retried = await callDeskProvider("meta", "prompt", META_DEFAULT_MODEL, sleep);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(retried).toMatchObject({ status: "completed", attemptCount: 2, retryCount: 1 });

    fetchMock.mockReset().mockRejectedValueOnce(new Error("ambiguous transport result"));
    const failed = await callDeskProvider("meta", "prompt", META_DEFAULT_MODEL, sleep);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(failed).toMatchObject({ status: "failed", errorCode: "delivery_unconfirmed", attemptCount: 1, retryCount: 0 });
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
