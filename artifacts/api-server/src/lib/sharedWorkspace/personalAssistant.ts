import { createHash } from "node:crypto";
import { z } from "zod/v4";
import { getPilotAgent } from "../agentRegistry";
import { PILOT_BLOCKER } from "./pilotRepository";

export const personalPlanInput = z.object({
  instruction: z.string().trim().min(3).max(3000),
  domain: z.enum(["daily", "phone", "message", "email", "calendar", "bank", "legal", "finance", "mmt"]),
}).strict();

/**
 * Deterministic local preparation, NOT an AI model or an executing agent.
 * No context from the company desk, no credentials, no provider calls.
 */
export function preparePersonalPlan(actorId: string, input: z.infer<typeof personalPlanInput>) {
  const assistant = getPilotAgent("welattr");
  const binding = ["bank", "legal", "finance", "mmt"].includes(input.domain);
  const plan = {
    mode: "personal" as const, assistantId: assistant.id, domain: input.domain, instruction: input.instruction,
    allowedActions: ["prepare_draft"] as const, canApprove: false, canSendExternal: false,
    status: "draft_only" as const, persisted: false, executed: false,
    steps: [
      { title: "Talimat ve kapsam", status: "prepared", detail: input.instruction },
      { title: "Yetkili bağlantı ve belge kontrolü", status: "blocked", detail: "Bu kişisel işlem için çalışma zamanı yetkisi doğrulanmış bir bağlantı yok; işlem başlatılmadı." },
      { title: binding ? "İşlem bazlı onay ve doğrulanmış e-imza" : "Kullanıcının açık işlem onayı", status: "required",
        detail: binding ? "Banka, hukuk, mali ve bağlayıcı işlemler tamamlanmaz. PIN, özel anahtar ve imza cihazı kullanıcıda kalır." : "Taslağı hazırlamak gönderim veya işlem izni değildir." },
      { title: "Sonuç ve kanıt", status: "not_started", detail: "Dış işlem yapılmadı; başarı veya resmî sonuç kanıtı bulunmuyor." },
    ],
    approval: "PENDING" as const, signatureRequired: binding,
    notice: "Bu bir kural tabanlı hazırlık taslağıdır; model çağrısı, kalıcı kayıt veya dış işlem değildir.",
  };
  return { ...plan, hash: createHash("sha256").update(JSON.stringify({ actorId, plan })).digest("hex") };
}
export function personalAssistantStatus() {
  const assistant = getPilotAgent("welattr");
  return {
    mode: "personal", assistantId: assistant.id, persisted: false, writesAvailable: false, blockReason: PILOT_BLOCKER,
    capabilities: ["Telefon", "Mesaj", "E-posta", "Takvim", "Banka", "Hukuk", "Maliye", "MMT işlemleri"].map(name => ({
      name, status: "not_verified", executable: false,
      detail: "Kişisel kullanım yetkisi ve çalışan işlem bağlantısı doğrulanmadı. Şirket bağlantısı kişisel izin sayılmaz.",
    })),
  };
}
