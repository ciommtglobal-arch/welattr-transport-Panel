import type { DeskAiInput, DeskItem, DeskSection } from "@workspace/api-client-react";

export const MANUAL_SOURCE_NOTE = "elle girilen etiket; yazarlık doğrulanmadı";

type DeskProvider = NonNullable<DeskItem["provider"]>;
export const providerName: Record<DeskProvider, string> = {
  openai: "ChatGPT (OpenAI)",
  gemini: "Gemini · Replit Model Farm",
  google_ai_studio_gemini: "Gemini · Google AI Studio",
  meta: "Meta Model API",
};
export const providerShortName: Record<DeskProvider, string> = {
  openai: "ChatGPT",
  gemini: "Gemini · Replit",
  google_ai_studio_gemini: "Gemini · AI Studio",
  meta: "Meta Model API",
};

export function reviewProviderFor(provider: DeskProvider): Exclude<DeskAiInput["selection"], "compare"> {
  return provider === "openai" ? "gemini" : "openai";
}

/** True when the server itself recorded this item as a real model call. */
export function isServerGenerated(item: DeskItem) {
  return item.provider === "openai" || item.provider === "gemini" ||
    item.provider === "google_ai_studio_gemini" || item.provider === "meta";
}

/** Failed/processing provider output can never be approved. */
export function providerOutputUsable(item: DeskItem) {
  if (!isServerGenerated(item)) return true;
  if (item.errorCode) return false;
  if (item.providerStatus !== "completed") return false;
  return item.body.trim().length > 0;
}

export type Conversation = { id: string; items: DeskItem[]; taskId?: number; lastAt: string; firstInstruction?: string };

/** Conversation view shows latest version per record; history still keeps all versions. */
export function groupConversations(sections: DeskSection[]): Conversation[] {
  const byId = new Map<string, DeskItem>();
  for (const s of sections) for (const i of s.items) if (i.conversationId) {
    const key = `${i.conversationId}:${i.correlationId ?? i.id}`;
    const existing = byId.get(key);
    if (!existing || (i.version ?? 0) > (existing.version ?? 0) ||
      ((i.version ?? 0) === (existing.version ?? 0) && i.at > existing.at)) byId.set(key, i);
  }
  const groups = new Map<string, DeskItem[]>();
  for (const i of byId.values()) {
    const k = i.conversationId as string;
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  return [...groups.entries()].map(([id, items]) => {
    const sorted = [...items].sort((a, b) => a.at.localeCompare(b.at));
    return {
      id,
      items: sorted,
      taskId: sorted.find((i) => typeof i.taskId === "number")?.taskId,
      lastAt: sorted[sorted.length - 1]?.at ?? "",
      firstInstruction: sorted.find((i) => i.instruction)?.instruction,
    };
  }).sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** Provider items use correlationId "requestId:provider"; the UUID prefix joins compare pairs. Manual correlation stays intact. */
export function turnKey(i: DeskItem) {
  if (isServerGenerated(i) && i.correlationId) return `req:${i.correlationId.split(":")[0]}`;
  return i.correlationId ? `manual:${i.correlationId}` : `item:${i.id}`;
}

/** Groups a conversation into turns: items sharing an instruction+correlation are one prompt with 1–2 answers. */
export function turnsOf(conv: Conversation) {
  const turns: { key: string; instruction?: string; items: DeskItem[] }[] = [];
  for (const i of conv.items) {
    const key = turnKey(i);
    const t = turns.find((x) => x.key === key);
    if (t) t.items.push(i); else turns.push({ key, instruction: i.instruction, items: [i] });
  }
  return turns;
}

export function payloadSignature(p: Omit<DeskAiInput, "requestId">) {
  return JSON.stringify([
    p.conversationId, p.selection, p.instruction, p.taskId ?? null,
    p.legacyGeminiTurnId ?? null,
    p.replyTo ? [p.replyTo.recordId, p.replyTo.version, p.replyTo.hash] : null,
  ]);
}

export function fmtTokens(item: DeskItem) {
  if (item.inputTokens === undefined && item.outputTokens === undefined && item.totalTokens === undefined) return "sunucu bildirmedi";
  return `giriş ${item.inputTokens ?? "?"} · çıkış ${item.outputTokens ?? "?"} · toplam ${item.totalTokens ?? "?"}`;
}
