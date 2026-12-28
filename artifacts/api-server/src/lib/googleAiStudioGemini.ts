import { guardedExternalFetch, requireLiveExternalSend } from "./liveExternalSend";
import { GoogleGenAI } from "@google/genai";

export const GOOGLE_AI_STUDIO_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";
// Verify this configurable fallback against current Google model availability before any live call.
export const GOOGLE_AI_STUDIO_GEMINI_DEFAULT_MODEL = "gemini-2.5-flash";
export const GOOGLE_AI_STUDIO_GEMINI_ENABLE_ENV = "GOOGLE_AI_STUDIO_GEMINI_ENABLED";
export const GOOGLE_AI_STUDIO_GEMINI_MODEL_ENV = "GOOGLE_AI_STUDIO_GEMINI_MODEL";

export type GoogleAiStudioGeminiResponse = {
  text: string;
  finishReason?: string;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  responseId?: unknown;
};

export class GoogleAiStudioGeminiError extends Error {
  constructor(
    public status: number,
    public headers?: Headers,
  ) {
    super("Google AI Studio Gemini request failed.");
  }
}

export function googleAiStudioGeminiEnabled() {
  return process.env[GOOGLE_AI_STUDIO_GEMINI_ENABLE_ENV] === "true";
}

export function googleAiStudioGeminiModel() {
  return process.env[GOOGLE_AI_STUDIO_GEMINI_MODEL_ENV]?.trim() || GOOGLE_AI_STUDIO_GEMINI_DEFAULT_MODEL;
}

/**
 * One explicit, minimal health ping. The API key is read only by the server,
 * is never returned or logged, and no provider call happens until requested.
 */
export async function pingGoogleAiStudioGemini(): Promise<{ model: string; text: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new GoogleAiStudioGeminiError(503);

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 12_000, retryOptions: { attempts: 1 } },
  });
  requireLiveExternalSend();
  const response = await ai.models.generateContent({
    model: GOOGLE_AI_STUDIO_GEMINI_DEFAULT_MODEL,
    contents: "Reply with exactly: OK",
    config: {
      systemInstruction: "Return one short line only.",
      maxOutputTokens: 8,
      temperature: 0,
    },
  });
  const text = (response.text ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!text) throw new GoogleAiStudioGeminiError(502);

  return { model: GOOGLE_AI_STUDIO_GEMINI_DEFAULT_MODEL, text };
}

export async function generateGoogleAiStudioGeminiText(options: {
  prompt: string;
  systemInstruction: string;
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
}): Promise<GoogleAiStudioGeminiResponse> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new GoogleAiStudioGeminiError(503);

  const url = `${GOOGLE_AI_STUDIO_GEMINI_BASE_URL}/v1beta/models/${encodeURIComponent(options.model)}:generateContent`;
  const response = await guardedExternalFetch(fetch, url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(options.timeoutMs),
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: options.systemInstruction }] },
      contents: [{ role: "user", parts: [{ text: options.prompt }] }],
      generationConfig: { maxOutputTokens: options.maxOutputTokens },
    }),
  });

  if (!response.ok) throw new GoogleAiStudioGeminiError(response.status, response.headers);

  const payload = await response.json() as {
    responseId?: unknown;
    candidates?: Array<{
      finishReason?: unknown;
      content?: { parts?: Array<{ text?: unknown }> };
    }>;
    usageMetadata?: {
      promptTokenCount?: unknown;
      candidatesTokenCount?: unknown;
      totalTokenCount?: unknown;
    };
  };
  const candidate = payload.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .map((part) => typeof part.text === "string" ? part.text : "")
    .filter(Boolean)
    .join("\n")
    .trim();
  const usageMetadata = payload.usageMetadata;

  return {
    text,
    finishReason: typeof candidate?.finishReason === "string" ? candidate.finishReason : undefined,
    responseId: payload.responseId,
    usageMetadata: {
      promptTokenCount: typeof usageMetadata?.promptTokenCount === "number" ? usageMetadata.promptTokenCount : undefined,
      candidatesTokenCount: typeof usageMetadata?.candidatesTokenCount === "number" ? usageMetadata.candidatesTokenCount : undefined,
      totalTokenCount: typeof usageMetadata?.totalTokenCount === "number" ? usageMetadata.totalTokenCount : undefined,
    },
  };
}
