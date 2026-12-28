import { requireLiveExternalSend } from "./liveExternalSend";
import { GoogleGenAI, type Content } from "@google/genai";
import { desc, eq } from "drizzle-orm";
import { db, geminiWorkspaceTurnsTable as turns, type GeminiWorkspaceTurn } from "@workspace/db";

export const GEMINI_WORKSPACE_MODEL = "gemini-3.8-flash";
export class GeminiWorkspaceError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function geminiWorkspaceEnabled(): boolean {
  return ["development", "test"].includes(process.env.NODE_ENV ?? "") && !process.env.REPLIT_DEPLOYMENT;
}
const INTERRUPTED = "Yanıt süresi doldu veya süreç kesildi. Talimat korundu; yeni talimat verebilirsiniz.";
const STALE_MS = 90_000;

/** Shared existing GoogleGenAI transport. No tools or automatic retries. */
export async function generateGeminiWorkspaceText(options: {
  contents: Content[]; systemInstruction: string; maxOutputTokens: number; model?: string;
}) {
  const apiKey = process.env.AI_INTEGRATIONS_GEMINI_API_KEY;
  const baseUrl = process.env.AI_INTEGRATIONS_GEMINI_BASE_URL;
  if (!apiKey || !baseUrl) throw new GeminiWorkspaceError(503, "Gemini bağlantısı yapılandırılmamış.");
  const ai = new GoogleGenAI({ apiKey, httpOptions: {
    baseUrl, apiVersion: "", timeout: 45_000, retryOptions: { attempts: 1 },
  } });
  requireLiveExternalSend();
  return ai.models.generateContent({
    model: options.model ?? GEMINI_WORKSPACE_MODEL, contents: options.contents,
    config: { systemInstruction: options.systemInstruction, maxOutputTokens: options.maxOutputTokens },
  });
}

function present(turn: GeminiWorkspaceTurn) {
  const stale = turn.status === "pending" && turn.createdAt.getTime() < Date.now() - STALE_MS;
  return {
    id: turn.id, instruction: turn.instruction, reply: turn.reply,
    status: stale ? "failed" as const : turn.status,
    failureMessage: stale ? INTERRUPTED : turn.failureMessage,
    createdAt: turn.createdAt.toISOString(), updatedAt: turn.updatedAt.toISOString(),
  };
}

export async function getGeminiWorkspace(owner: string) {
  if (!geminiWorkspaceEnabled()) throw new GeminiWorkspaceError(404, "Gemini çalışma alanı bu ortamda kapalı.");
  const rows = await db.select().from(turns).where(eq(turns.ownerClerkUserId, owner))
    .orderBy(desc(turns.createdAt), desc(turns.id)).limit(40);
  return { mode: "preview_drafts_only" as const, model: GEMINI_WORKSPACE_MODEL, turns: rows.reverse().map(present) };
}

/**
 * Gemini generation now belongs to the shared Communication Desk provider path.
 * Keep this legacy export for callers that need a clear migration error, but
 * never create another standalone turn or invoke the provider from here.
 */
export async function sendGeminiInstruction(_owner: string, _input: { requestId: string; instruction: string }): Promise<never> {
  if (!geminiWorkspaceEnabled()) throw new GeminiWorkspaceError(404, "Gemini çalışma alanı bu ortamda kapalı.");
  throw new GeminiWorkspaceError(410, "Yeni Gemini talimatları ortak İletişim Masası üzerinden gönderilmelidir.");
}
