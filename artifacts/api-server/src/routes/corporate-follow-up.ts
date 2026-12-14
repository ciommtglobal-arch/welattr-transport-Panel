import { getAuth } from "@clerk/express";
import { pool } from "@workspace/db";
import { GetCorporateFollowUpContinuationParams, GetCorporateFollowUpContinuationResponse, RequestCorporateFollowUpInternalReviewBody,
  GetCorporateFollowUpHistoryParams, GetCorporateFollowUpSummaryParams, GetCorporateFollowUpSummaryResponse } from "@workspace/api-zod";
import { Router, type IRouter, type Request, type Response } from "express";
import { z } from "zod";
import { DeskError } from "../lib/communicationDeskPolicy";
import { followUpDecision, followUpSave, isFollowUpDatabase, isFollowUpDevelopment } from "../lib/corporateFollowUpPolicy";
import { corporateFollowUpRepository } from "../lib/corporateFollowUpRepository";
import { manualReviewAction, manualGeminiReviewRepository } from "../lib/manualGeminiReview";
import { officialReviewIntent } from "../lib/officialReviewIntent";
import { officialReviewQueueState, officialReviewWorkerStatus,
  pauseOfficialReviewWorker, resumeOfficialReviewWorker } from "../lib/officialReviewQueue";
import { isFounderClerkUser } from "../lib/founderIdentity";

const path = "/staff/corporate-follow-up";
export function createCorporateFollowUpRouter(repo: Omit<typeof corporateFollowUpRepository, "internalReviewOverview" | "requestInternalReview"> &
  Partial<Pick<typeof corporateFollowUpRepository, "requestInternalReview">> = corporateFollowUpRepository,
  databaseReady = () => isFollowUpDatabase(pool.options.connectionString), manualReviews = manualGeminiReviewRepository): IRouter {
  const router: IRouter = Router();
  router.use(path, (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!isFollowUpDevelopment(process.env)) { res.status(404).json({ error: "Bu çalışma alanı yalnız geliştirmede açıktır." }); return; }
    const { userId } = getAuth(req);
    if (!userId) { res.status(401).json({ error: "Oturum açmanız gerekiyor." }); return; }
    if (!isFounderClerkUser(userId)) {
      res.status(403).json({ error: "Bu çalışma alanına yalnızca doğrulanmış kurucu hesabı erişebilir." }); return;
    }
    const fetchSite = req.get("sec-fetch-site");
    if (req.method === "POST" && (!req.is("application/json") || (fetchSite && fetchSite !== "same-origin"))) {
      res.status(403).json({ error: "Bu kayıt işlemi yalnız kurucu panelinden yapılabilir." }); return;
    }
    if (!databaseReady()) { res.status(503).json({ error: "Geliştirme veritabanı doğrulanamadı. Kayıt yapılmadı." }); return; }
    res.locals.followUpActor = userId;
    next();
  });

  function run(handler: (req: Request, actor: string) => Promise<unknown>) {
    return async (req: Request, res: Response) => {
      try { res.json(await handler(req, res.locals.followUpActor)); }
      catch (error) {
        if (error instanceof DeskError) { res.status(error.status).json({ error: error.message }); return; }
        req.log?.warn("Kurucu takip kaydı işlemi tamamlanamadı");
        res.status(503).json({ error: "Takip kayıtlarına ulaşılamadı. İşlem doğrulanmadı." });
      }
    };
  }
  function idFrom(req: Request) {
    const parsed = GetCorporateFollowUpHistoryParams.safeParse(req.params);
    if (!parsed.success) throw new DeskError(400, "Kayıt kimliği geçersiz.");
    return parsed.data.id;
  }
  router.post(`${path}/:id/internal-review`, async (req, res) => {
    try {
      const input = RequestCorporateFollowUpInternalReviewBody.strict().safeParse(req.body);
      if (!input.success) throw new DeskError(400, "Görev sürümü veya içerik özeti geçersiz.");
      if (!repo.requestInternalReview) throw new DeskError(503, "İç kuyruk doğrulanamadı.");
      await repo.requestInternalReview(res.locals.followUpActor, idFrom(req), input.data);
      res.status(204).end();
    } catch (error) {
      if (error instanceof DeskError) { res.status(error.status).json({ error: error.message }); return; }
      res.status(503).json({ error: "Görev kaydı doğrulanamadı. Tekrar denemeden önce durumu kontrol edin." });
    }
  });
  router.get(path, run((_req, actor) => repo.list(actor)));
  router.get(`${path}/internal-queue/status`, run((_req, actor) => officialReviewWorkerStatus(actor)));
  router.use([`${path}/internal-queue/pause`, `${path}/internal-queue/resume`], (req, res, next) => {
    try {
      if (req.method !== "POST" || req.get("X-MMT-Queue-Control") !== "1" ||
        (req.get("Origin") && new URL(req.get("Origin")!).host !== req.get("Host"))) {
        res.sendStatus(403); return;
      }
    } catch { res.sendStatus(403); return; }
    next();
  });
  router.post(`${path}/internal-queue/pause`, run(async () => {
    pauseOfficialReviewWorker();
    return { paused: true, provider_called: false };
  }));
  router.post(`${path}/internal-queue/resume`, run(async () => {
    if (!resumeOfficialReviewWorker()) throw new DeskError(503, "İç worker kapalı. Açık geliştirme/pilot/worker izinleri gerekli.");
    return { paused: false, provider_called: false };
  }));
  router.use([`${path}/:id/summary`, `${path}/:id/continuation`], (_req, res, next) => {
    // Private views are not part of the app's general cross-origin policy.
    res.removeHeader("Access-Control-Allow-Origin");
    res.removeHeader("Access-Control-Allow-Credentials");
    next();
  });
  router.get(`${path}/:id/continuation`, run(async (req, actor) => {
    const parsed = GetCorporateFollowUpContinuationParams.safeParse(req.params);
    if (!parsed.success) throw new DeskError(400, "Kayıt kimliği geçersiz.");
    const row = await repo.continuation(actor, parsed.data.id);
    if (!row) throw new DeskError(404, "Takip kaydı bulunamadı.");
    const { version, at, approval, status, noticePhase, evidenceState, nextStep, binding, isTest } = row;
    const intent = officialReviewIntent(actor, row);
    const queueState = intent && await officialReviewQueueState(actor, intent);
    return GetCorporateFollowUpContinuationResponse.parse({
      version, at: z.iso.datetime().parse(at), approval, status, noticePhase, evidenceState, nextStep, binding, isTest,
      internalReview: intent && { ...intent, queueState: queueState ?? intent.queueState },
    });
  }));
  router.get(`${path}/:id/summary`, run(async (req, actor) => {
    const parsed = GetCorporateFollowUpSummaryParams.safeParse(req.params);
    if (!parsed.success) throw new DeskError(400, "Kayıt kimliği geçersiz.");
    const row = await repo.summary(actor, parsed.data.id);
    if (!row) throw new DeskError(404, "Takip kaydı bulunamadı.");
    const { id, version, approval, at } = row;
    return GetCorporateFollowUpSummaryResponse.parse({ id, version, approval, at: z.iso.datetime().parse(at) });
  }));
  router.post(`${path}/gemini-review`, run((req, actor) => {
    const parsed = manualReviewAction.safeParse(req.body);
    if (!parsed.success) throw new DeskError(400, "İnceleme kaydını ve seçilen işlemi kontrol edin.");
    return manualReviews.run(actor, parsed.data);
  }));
  router.get(`${path}/:id/history`, run(async (req, actor) => {
    const history = await repo.history(actor, idFrom(req));
    if (!history.length) throw new DeskError(404, "Takip kaydı bulunamadı.");
    return history;
  }));
  router.post(path, run((req, actor) => {
    const parsed = followUpSave.safeParse(req.body);
    if (!parsed.success) throw new DeskError(400, parsed.error.issues.find(issue => issue.code === "custom")?.message ?? "Takip alanlarını kontrol edin.");
    return repo.save(actor, parsed.data);
  }));
  router.post(`${path}/:id/decision`, run((req, actor) => {
    const parsed = followUpDecision.safeParse(req.body);
    if (!parsed.success) throw new DeskError(400, "Karar için güncel kayıt, karar türü ve en az üç karakterlik gerekçe gerekli.");
    return repo.decide(actor, idFrom(req), parsed.data);
  }));
  return router;
}
