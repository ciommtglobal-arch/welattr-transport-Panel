import { getAuth } from "@clerk/express";
import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { isFounderClerkUser } from "../lib/founderIdentity";
import { DeskError } from "../lib/communicationDeskPolicy";
import { callDeskProviderDraft, deskAiModels } from "../lib/deskAiProviders";

const router: IRouter = Router();
const BODY_LIMIT_BYTES = 8 * 1024;
const RATE_WINDOW_MS = 60 * 1000;
const DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_PER_MINUTE = 5;
const MAX_PER_DAY = 20;
const usageByUser = new Map<string, number[]>();
const inputSchema = z.object({
  prompt: z.string().trim().min(1).max(4_000),
}).strict();

function takeRateLimit(userId: string, now = Date.now()): boolean {
  const prior = usageByUser.get(userId) ?? [];
  const recent = prior.filter((timestamp) => timestamp > now - DAILY_WINDOW_MS);
  const perMinute = recent.filter((timestamp) => timestamp > now - RATE_WINDOW_MS).length;
  if (perMinute >= MAX_PER_MINUTE || recent.length >= MAX_PER_DAY) {
    usageByUser.set(userId, recent);
    return false;
  }
  recent.push(now);
  usageByUser.set(userId, recent);

  if (usageByUser.size > 1_000) {
    for (const [key, timestamps] of usageByUser) {
      if (!timestamps.some((timestamp) => timestamp > now - DAILY_WINDOW_MS)) {
        usageByUser.delete(key);
      }
    }
  }
  return true;
}

router.post("/ai/chat", async (req, res): Promise<void> => {
  res.set("Cache-Control", "no-store");
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Oturum açmanız gerekiyor.", diagnosticReason: "missing_session" });
    return;
  }
  if (!isFounderClerkUser(userId)) {
    res.status(403).json({ error: "CIO yetkisi gerekiyor.", diagnosticReason: "not_in_cio_allowlist" });
    return;
  }

  let bodyBytes: number;
  try {
    bodyBytes = Buffer.byteLength(JSON.stringify(req.body ?? {}), "utf8");
  } catch {
    res.status(400).json({ error: "İstek gövdesi geçersiz." });
    return;
  }
  if (bodyBytes > BODY_LIMIT_BYTES) {
    res.status(413).json({ error: "İstek gövdesi çok büyük." });
    return;
  }
  const parsed = inputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Taslak isteği geçersiz." });
    return;
  }
  if (!takeRateLimit(userId)) {
    res.status(429).json({ error: "Taslak isteği sınırına ulaşıldı.", diagnosticReason: "rate_limited" });
    return;
  }

  try {
    const result = await callDeskProviderDraft("openai", parsed.data.prompt, deskAiModels().openai);
    if (result.status !== "completed" || !result.text) {
      req.log?.warn(
        { action: "ai_chat_draft", result: "provider_failed", errorCode: result.errorCode ?? "provider_error" },
        "AI draft generation did not complete.",
      );
      res.status(502).json({ error: "Taslak sağlayıcısı yanıt vermedi.", diagnosticReason: "provider_failed" });
      return;
    }

    req.log?.info(
      { action: "ai_chat_draft", result: "pending_approval" },
      "AI draft generated for CIO review.",
    );
    res.json({
      status: "draft",
      approvalState: "pending_approval",
      requiresCioApproval: true,
      provider: "openai",
      model: result.model,
      text: result.text,
    });
  } catch (error) {
    if (error instanceof DeskError && error.status === 503) {
      res.status(503).json({ error: "AI sağlayıcısı yapılandırılmamış.", diagnosticReason: "provider_not_configured" });
      return;
    }
    req.log?.warn({ action: "ai_chat_draft", result: "provider_unavailable" }, "AI draft provider unavailable.");
    res.status(503).json({ error: "Taslak şu anda oluşturulamadı.", diagnosticReason: "provider_unavailable" });
  }
});

export default router;
