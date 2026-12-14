import { getAuth } from "@clerk/express";
import { pool } from "@workspace/db";
import { Router, type IRouter, type Request, type Response } from "express";
import { z } from "zod/v4";
import { DeskError } from "../lib/communicationDeskPolicy";
import { isFollowUpDatabase, isFollowUpDevelopment } from "../lib/corporateFollowUpPolicy";
import { isFounderClerkUser } from "../lib/founderIdentity";
import { beginGmailTracking, collectGmailPage, exchangeGmailCode, GMAIL_CALLBACK, gmailConfig, intakeRule,
  makeGmailConsent, matchesGmailState, previewGmailMessage, type GmailSession } from "../lib/gmailIntake";
import { gmailIntakeRepository } from "../lib/gmailIntakeRepository";

const path = "/staff/gmail-intake";
type Identity = { owner: string; session: string };
type Pending = Identity & { state: string; verifier: string; expiresAt: number; code?: string };
const same = (a: Identity | undefined, b: Identity) => a?.owner === b.owner && a.session === b.session;
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("connect") }),
  z.strictObject({ action: z.literal("finish") }),
  z.strictObject({ action: z.literal("disconnect") }),
  z.strictObject({ action: z.literal("sync") }),
  z.strictObject({ action: z.literal("activate"), rule: intakeRule }),
  z.strictObject({ action: z.literal("preview"), messageId: z.string().regex(/^[\w-]{1,200}$/) }),
  z.strictObject({ action: z.literal("link"), messageId: z.string().regex(/^[\w-]{1,200}$/), caseId: z.uuid().nullable() }),
]);

export function createGmailIntakeRouter(repo = gmailIntakeRepository,
  targetReady = () => isFollowUpDatabase(pool.options.connectionString), fetcher?: typeof fetch): IRouter {
  const router: IRouter = Router();
  let pending: Pending | undefined;
  let active: { identity: Identity; gmail: GmailSession } | undefined;
  let busy = false;
  function expire() {
    if (pending && pending.expiresAt <= Date.now()) pending = undefined;
    if (active && active.gmail.expiresAt <= Date.now()) active = undefined;
  }

  router.use(path, (_req, res, next) => {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    if (!isFollowUpDevelopment(process.env)) { res.status(404).json({ error: "Gmail alımı yalnız geliştirmede kullanılabilir." }); return; }
    expire();
    next();
  });
  // OAuth redirect only stages a short-lived code. It cannot read mail, exchange
  // the code or activate anything without the initiating Clerk session.
  router.get(GMAIL_CALLBACK.slice("/api".length), (req, res) => {
    if (!gmailConfig(process.env) || !pending || pending.code || !matchesGmailState(req.query.state, pending.state)) {
      res.status(400).type("text/plain").send("Google onay isteği geçersiz veya süresi dolmuş.");
      return;
    }
    if (typeof req.query.error === "string" || typeof req.query.code !== "string" || !/^[\x21-\x7e]{1,2048}$/.test(req.query.code)) {
      pending = undefined;
      res.redirect(303, "/staff/yonetim-paneli#gmail-intake"); return;
    }
    pending.code = req.query.code;
    res.redirect(303, "/staff/yonetim-paneli#gmail-intake");
  });

  function wrap(fn: (req: Request, identity: Identity) => Promise<unknown>) {
    return async (req: Request, res: Response) => {
      try {
        const { userId, sessionId } = getAuth(req);
        if (!userId || !sessionId) throw new DeskError(401, "Kurucu oturumu gerekli.");
        if (!isFounderClerkUser(userId)) throw new DeskError(403, "Yalnız kurucu hesabı erişebilir.");
        const config = gmailConfig(process.env);
        if (req.method === "POST" && (!req.is("application/json") ||
          (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin") ||
          (req.get("origin") && req.get("origin") !== config?.origin))) throw new DeskError(403, "İstek kurucu önizlemesinden gelmeli.");
        res.json(await fn(req, { owner: userId, session: sessionId }));
      } catch (error) {
        if (error instanceof DeskError) { res.status(error.status).json({ error: error.message }); return; }
        req.log?.warn("Gmail alımı tamamlanamadı");
        res.status(503).json({ error: "Gmail alımı doğrulanamadı. Hiçbir ek indirilmedi." });
      }
    };
  }
  router.get(path, wrap(async (_req, identity) => {
    const configured = Boolean(gmailConfig(process.env));
    const gmail = same(active?.identity, identity) ? active?.gmail : undefined;
    if (!configured || !targetReady()) return { configured, databaseReady: false, connected: false, awaitingConsent: false, labels: [], messages: [] };
    const databaseReady = await repo.ready();
    return { configured, databaseReady, connected: Boolean(gmail), awaitingConsent: Boolean(same(pending, identity) && pending?.code),
      email: gmail?.email, labels: gmail?.labels ?? [], tracking: gmail?.tracking?.rule, lastCheck: gmail?.lastCheck,
      messages: databaseReady && gmail ? await repo.list(identity.owner, gmail.mailboxKey) : [] };
  }));
  router.post(path, wrap(async (req, identity) => {
    const parsed = action.safeParse(req.body);
    if (!parsed.success) throw new DeskError(400, "Gmail eylemi veya kuralı geçersiz.");
    if (busy) throw new DeskError(409, "Bir Gmail işlemi zaten sürüyor.");
    const input = parsed.data;
    busy = true;
    try {
      if (input.action === "disconnect") {
        if (same(active?.identity, identity)) active = undefined;
        if (same(pending, identity)) pending = undefined;
        return { ok: true };
      }
      const config = gmailConfig(process.env);
      if (!config || !targetReady() || !(await repo.ready())) throw new DeskError(503, "Gmail yapılandırması veya geliştirme veritabanı hazır değil.");
      if (input.action === "connect") {
        const { state, verifier, url } = makeGmailConsent(config);
        const entry: Pending = { ...identity, state, verifier, expiresAt: Date.now() + 5 * 60_000 };
        pending = entry;
        setTimeout(() => { if (pending === entry) pending = undefined; }, 5 * 60_000).unref();
        return { ok: true, consentUrl: url };
      }
      if (input.action === "finish") {
        if (!same(pending, identity) || !pending?.code || pending.expiresAt <= Date.now()) throw new DeskError(409, "Bu kurucu oturumu için bekleyen Google onayı yok.");
        const { code, verifier } = pending;
        pending = undefined;
        const gmail = await exchangeGmailCode(config, code, verifier, fetcher);
        const entry = { identity, gmail };
        active = entry;
        setTimeout(() => { if (active === entry) active = undefined; }, Math.max(0, gmail.expiresAt - Date.now())).unref();
        return { ok: true };
      }
      const gmail = same(active?.identity, identity) && active?.gmail;
      if (!gmail || gmail.expiresAt <= Date.now()) throw new DeskError(409, "Önce Google onayını tamamlayın.");
      if (input.action === "activate") { gmail.tracking = await beginGmailTracking(gmail, input.rule, fetcher); return { ok: true }; }
      if (input.action === "link") { await repo.link(identity.owner, gmail.mailboxKey, input.messageId, input.caseId); return { ok: true }; }
      if (input.action === "preview") {
        if (!gmail.tracking || !(await repo.queuedAfter(identity.owner, gmail.mailboxKey, input.messageId, gmail.tracking.since))) {
          throw new DeskError(404, "İleti bu kurucu hesabının etkin izleme kuyruğunda değil.");
        }
        const preview = await previewGmailMessage(gmail, input.messageId, fetcher);
        await repo.auditPreview(identity.owner, gmail.mailboxKey, input.messageId);
        return { ok: true, preview };
      }
      if (input.action === "sync") {
        if (!gmail.tracking) throw new DeskError(409, "Önce etiket veya gönderen seçin.");
        if (Date.now() - (gmail.lastSync ?? 0) < 15_000) throw new DeskError(429, "Yeniden kontrol etmek için 15 saniye bekleyin.");
        gmail.lastSync = Date.now();
        try {
          const page = await collectGmailPage(gmail, fetcher);
          const added = await repo.ingest(identity.owner, gmail.mailboxKey, page.tracking.rule, page.rows);
          gmail.tracking = page.tracking;
          gmail.lastCheck = { at: new Date().toISOString(), status: "succeeded" };
          return { ok: true, added, more: page.more };
        } catch (error) {
          gmail.lastCheck = { at: new Date().toISOString(), status: "failed" };
          throw error;
        }
      }
      throw new DeskError(400, "Gmail eylemi geçersiz.");
    } finally { busy = false; }
  }));
  return router;
}
