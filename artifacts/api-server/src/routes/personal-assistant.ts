import { Router } from "express";
import { requireUser } from "../lib/staffAuth";
import { deskEnabled } from "../lib/communicationDeskPolicy";
import { personalAssistantStatus, personalPlanInput, preparePersonalPlan } from "../lib/sharedWorkspace/personalAssistant";

const router = Router();
router.use("/personal-assistant", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!deskEnabled()) { res.status(404).json({ error: "Kişisel hazırlık alanı yalnız geliştirme önizlemesinde açık." }); return; }
  next();
});
router.get("/personal-assistant", (req, res) => {
  const actorId = requireUser(req, res); if (!actorId) return;
  res.json(personalAssistantStatus());
});
router.post("/personal-assistant/plan", (req, res) => {
  const actorId = requireUser(req, res); if (!actorId) return;
  const parsed = personalPlanInput.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Talimat ve alan seçimi gerekli. Kimlik, onay veya imza gönderilmez." }); return; }
  res.json(preparePersonalPlan(actorId, parsed.data));
});
// Deliberately no execute, approve, sign, pay or send endpoint.
export default router;
