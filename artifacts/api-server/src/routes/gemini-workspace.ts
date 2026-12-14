import { Router, type IRouter } from "express";
import { GetGeminiWorkspaceResponse } from "@workspace/api-zod";
import { requireLogisticsFounder } from "../lib/logisticsWorkflowAuth";
import {
  geminiWorkspaceEnabled, getGeminiWorkspace, GeminiWorkspaceError,
} from "../lib/geminiWorkspace";
import { pingGoogleAiStudioGemini } from "../lib/googleAiStudioGemini";

const router: IRouter = Router();
router.post("/staff/ai/gemini-health", async (req, res): Promise<void> => {
  res.set("Cache-Control", "no-store");
  if (!geminiWorkspaceEnabled()) {
    res.status(404).json({ error: "Gemini sağlık kontrolü yalnız geliştirme önizlemesinde açıktır." });
    return;
  }

  // Existing founder auth is DB-free; staff lookups would cross the current
  // Development database fail-closed boundary.
  const actor = requireLogisticsFounder(req, res);
  if (!actor) return;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      configured: false,
      error: "GEMINI_API_KEY is not configured.",
    });
    return;
  }

  const body = req.body;
  const shouldPing = body !== null &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    Object.keys(body).length === 1 &&
    body.ping === true;
  if (!shouldPing) {
    res.json({ configured: true, pinged: false });
    return;
  }

  try {
    const result = await pingGoogleAiStudioGemini();
    res.json({ configured: true, pinged: true, ...result });
  } catch {
    req.log?.warn("Gemini sağlık kontrolü başarısız; sağlayıcı ayrıntıları ve anahtar loglanmadı.");
    res.status(502).json({
      configured: true,
      pinged: true,
      error: "Gemini health check failed.",
    });
  }
});

router.all("/gemini/workspace", async (req, res): Promise<void> => {
  res.set("Cache-Control", "no-store");
  if (!geminiWorkspaceEnabled()) {
    res.status(404).json({ error: "Gemini çalışma alanı yalnız geliştirme önizlemesinde açıktır." }); return;
  }
  const actor = requireLogisticsFounder(req, res);
  if (!actor) return;
  try {
    if (req.method === "GET") {
      res.json(GetGeminiWorkspaceResponse.parse(await getGeminiWorkspace(actor.userId))); return;
    }
    if (req.method !== "POST") { res.status(405).json({ error: "Desteklenmeyen yöntem." }); return; }
    if (Buffer.byteLength(JSON.stringify(req.body ?? {}), "utf8") > 16_384) {
      res.status(413).json({ error: "Talimat boyutu sınırı aşıldı." }); return;
    }
    res.status(410).json({
      error: "Yeni Gemini talimatları ortak İletişim Masası üzerinden gönderilmelidir.",
      communicationDesk: "/staff/iletisim-masasi",
      selection: "gemini",
    });
  } catch (error) {
    if (error instanceof GeminiWorkspaceError) { res.status(error.status).json({ error: error.message }); return; }
    req.log?.warn("Gemini çalışma alanı isteği tamamlanamadı; içerik ve hata ayrıntıları loglanmadı.");
    res.status(503).json({ error: "Çalışma alanı doğrulanamadı. Talimat geçmişini yenileyin." });
  }
});
export default router;
