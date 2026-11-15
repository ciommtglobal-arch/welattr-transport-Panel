import { createHash } from "node:crypto";
import { z } from "zod/v4";
import { CreateDeskRecordBody, CreateMetaHandoffBody, DecideDeskRecordBody } from "@workspace/api-zod";

export const DESK_SESSION = "communication-desk";
export const DESK_AGENT = "manual-records";
export const deskInput = CreateDeskRecordBody.strict().extend({
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(1).max(8000),
  evidence: z.string().trim().max(300).optional(),
});
export const deskDecision = DecideDeskRecordBody.strict().extend({
  note: z.string().trim().min(3).max(2000),
});
export const metaHandoffInput = CreateMetaHandoffBody.strict().extend({
  title: z.string().trim().min(2).max(160),
  text: z.string().trim().min(1).max(8000),
}).strict();
export type DeskInput = z.infer<typeof deskInput>;
export type DeskDecision = z.infer<typeof deskDecision>;
export type MetaHandoffInput = z.infer<typeof metaHandoffInput>;
export class DeskError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function deskEnabled(env: NodeJS.ProcessEnv = process.env) {
  return ["development", "test"].includes(env.NODE_ENV ?? "") && !env.REPLIT_DEPLOYMENT;
}
export function deskHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function assertDeskDecision(
  founder: boolean, current: { version: number; hash: string; status: string }, input: DeskDecision,
) {
  if (!founder) throw new DeskError(403, "CIO kararı yalnız mevcut kurucu kimliğiyle kaydedilebilir.");
  if (current.status !== "pending_review" || current.version !== input.version || current.hash !== input.hash) {
    throw new DeskError(409, "İncelenen kayıt değişti veya karara bağlandı. Güncel kaydı yeniden açın.");
  }
}
export function assertDeskRate(timestamps: Date[], additional: number, now: number) {
  if (timestamps.filter(t => t.getTime() > now - 60_000).length + additional > 3 || timestamps.length + additional > 20) {
    throw new DeskError(429, "Kullanıcı başına dakikada 3, saatte 20 sağlayıcı/aktarım eylemi sınırı.");
  }
}
export type DeskTransitionActor = "requester" | "provider" | "cio";
export function assertDeskTransition(from: string | null, to: string, actor: DeskTransitionActor) {
  const allowed =
    (from === null && actor === "requester" && ["recorded", "pending_review", "processing"].includes(to)) ||
    (from === null && actor === "requester" && to === "awaiting_provider_action") ||
    (from === "processing" && actor === "provider" && ["pending_review", "failed"].includes(to)) ||
    (from === "pending_review" && actor === "cio" && ["approved", "rejected", "revision_requested"].includes(to));
  if (!allowed) throw new DeskError(409, `İzin verilmeyen durum geçişi: ${from ?? "başlangıç"} → ${to}.`);
}
