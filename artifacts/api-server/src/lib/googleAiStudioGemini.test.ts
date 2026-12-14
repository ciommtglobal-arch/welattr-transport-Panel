import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  construct: vi.fn(),
  generateContent: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent: mocks.generateContent };
    constructor(options: unknown) {
      mocks.construct(options);
    }
  },
}));

import {
  GOOGLE_AI_STUDIO_GEMINI_DEFAULT_MODEL,
  GoogleAiStudioGeminiError,
  pingGoogleAiStudioGemini,
} from "./googleAiStudioGemini";

describe("Google AI Studio Gemini health ping (mocked SDK)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("GEMINI_API_KEY", "");
    mocks.generateContent.mockResolvedValue({ text: "OK" });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("fails as unconfigured without constructing a client or making a request", async () => {
    await expect(pingGoogleAiStudioGemini()).rejects.toMatchObject<Partial<GoogleAiStudioGeminiError>>({
      status: 503,
    });
    expect(mocks.construct).not.toHaveBeenCalled();
    expect(mocks.generateContent).not.toHaveBeenCalled();
  });

  it("uses the server key, one bounded SDK request, and the requested model", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-only-google-key");
    mocks.generateContent.mockResolvedValueOnce({ text: "OK\n" });

    const result = await pingGoogleAiStudioGemini();

    expect(result).toEqual({ model: "gemini-2.5-flash", text: "OK" });
    expect(mocks.construct).toHaveBeenCalledWith({
      apiKey: "test-only-google-key",
      httpOptions: { timeout: 12_000, retryOptions: { attempts: 1 } },
    });
    expect(mocks.generateContent).toHaveBeenCalledTimes(1);
    expect(mocks.generateContent).toHaveBeenCalledWith({
      model: GOOGLE_AI_STUDIO_GEMINI_DEFAULT_MODEL,
      contents: "Reply with exactly: OK",
      config: {
        systemInstruction: "Return one short line only.",
        maxOutputTokens: 8,
        temperature: 0,
      },
    });
  });

  it("normalizes the result to one bounded line", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-only-google-key");
    mocks.generateContent.mockResolvedValueOnce({ text: "  Online\n  " + "x".repeat(100) });

    const result = await pingGoogleAiStudioGemini();

    expect(result.text).toBe("Online " + "x".repeat(73));
    expect(result.text).toHaveLength(80);
  });

  it("converts empty provider responses to a generic failure", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-only-google-key");
    mocks.generateContent.mockResolvedValueOnce({ text: " \n " });

    await expect(pingGoogleAiStudioGemini()).rejects.toMatchObject({ status: 502 });
  });
});
