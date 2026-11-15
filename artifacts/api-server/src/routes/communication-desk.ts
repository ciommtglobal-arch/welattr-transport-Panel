import { Router } from "express";
import { z } from "zod/v4";
import { GetCommunicationDeskResponse, CreateDeskRecordResponse, CreateMetaHandoffResponse, DecideDeskRecordResponse, GenerateDeskAiResponse } from "@workspace/api-zod";
import { requireUser } from "../lib/staffAuth";
import { getDeskContext, getCommunicationDesk, createDeskRecord, createManualMetaHandoff, decideDeskRecord } from "../lib/communicationDesk";
import { deskEnabled, deskInput, deskDecision, metaHandoffInput, DeskError } from "../lib/communicationDeskPolicy";
import { deskAiInput, generateDeskAi } from "../lib/deskAi";

const router = Router();
router.use("/communication-desk", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!deskEnabled()) { res.status(404).json({ error: "Çalışma masası yalnız geliştirme önizlemesinde açık." }); return; }
  next();
});
router.get("/communication-desk", async (req, res): Promise<void> => {
  const userId = requireUser(req, res); if (!userId) return;
  try { res.json(GetCommunicationDeskResponse.parse(await getCommunicationDesk(await getDeskContext(userId)))); }
  catch (error) { replyError(error, res); }
});
router.post("/communication-desk/ai", async (req, res): Promise<void> => {
  const userId = requireUser(req, res); if (!userId) return;
  const parsed = deskAiInput.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Sağlayıcı seçimi, konuşma, istek kimliği ve talimat zorunludur." }); return; }
  try { res.json(GenerateDeskAiResponse.parse(await generateDeskAi(await getDeskContext(userId), parsed.data))); }
  catch (error) { replyError(error, res); }
});
router.post("/communication-desk/meta-handoff", async (req, res): Promise<void> => {
  const userId = requireUser(req, res); if (!userId) return;
  const parsed = metaHandoffInput.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Aktarım metni, hedef sağlayıcı ve istek kimliğini kontrol edin." }); return; }
  try {
    const context = await getDeskContext(userId);
    if (!context.founder || context.owner !== context.userId) {
      throw new DeskError(403, "Meta metin aktarımını yalnız kurucu kendi çalışma alanında başlatabilir.");
    }
    res.json(CreateMetaHandoffResponse.parse(await createManualMetaHandoff(context, parsed.data)));
  } catch (error) { replyError(error, res); }
});
router.post("/communication-desk/records", async (req, res): Promise<void> => {
  const userId = requireUser(req, res); if (!userId) return;
  const parsed = deskInput.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Kaynak, metin ve istek kimliğini kontrol edin." }); return; }
  try { res.json(CreateDeskRecordResponse.parse(await createDeskRecord(await getDeskContext(userId), parsed.data))); }
  catch (error) { replyError(error, res); }
});
router.post("/communication-desk/records/:id/decision", async (req, res): Promise<void> => {
  const userId = requireUser(req, res); if (!userId) return;
  const id = z.uuid().safeParse(req.params.id);
  const parsed = deskDecision.safeParse(req.body);
  if (!id.success || !parsed.success) { res.status(400).json({ error: "Kayıt sürümü, içerik özeti ve karar notu zorunludur." }); return; }
  try { res.json(DecideDeskRecordResponse.parse(await decideDeskRecord(await getDeskContext(userId), id.data, parsed.data))); }
  catch (error) { replyError(error, res); }
});
function replyError(error: unknown, res: import("express").Response) {
  if (error instanceof DeskError) { res.status(error.status).json({ error: error.message }); return; }
  // Never leak SQL/connection strings or claim a failed write succeeded.
  res.status(503).json({ error: "Çalışma masası verisi/şeması doğrulanamadı. İşlem başarıyla tamamlandı olarak kabul edilmedi." });
}
export default router;
