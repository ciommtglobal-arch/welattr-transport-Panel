import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectGmailPage, exchangeGmailCode, GMAIL_CALLBACK, GMAIL_SCOPE, gmailConfig, previewGmailMessage, type GmailSession } from "../lib/gmailIntake";

const auth = vi.hoisted(() => ({ userId: "founder", sessionId: "test-session" }));
vi.mock("@clerk/express", () => ({ getAuth: () => auth }));
vi.mock("@workspace/db", () => ({ db: {}, pool: { options: {} } }));
import { createGmailIntakeRouter } from "./gmail-intake";

const path = "/api/staff/gmail-intake";
const origin = "https://example-test.replit.dev";
const mailbox = { emailAddress: "test@example.test", historyId: "100" };
const json = (data: unknown, status = 200) => Response.json(data, { status });
const token = { access_token: "test-token", scope: GMAIL_SCOPE, token_type: "Bearer", expires_in: 300 };

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
  vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", "founder");
  vi.stubEnv("REPLIT_DEV_DOMAIN", new URL(origin).host);
  vi.stubEnv("GMAIL_INTAKE_CLIENT_ID", "test-oauth-id");
  vi.stubEnv("GMAIL_INTAKE_CLIENT_SECRET", "test-only");
  vi.stubEnv("GMAIL_INTAKE_REDIRECT_URI", `${origin}${GMAIL_CALLBACK}`);
  auth.userId = "founder"; auth.sessionId = "test-session";
});
afterEach(() => vi.unstubAllEnvs());

function fixture() {
  const repo = { ready: vi.fn(async () => true), list: vi.fn(async () => []),
    ingest: vi.fn(async () => 0), link: vi.fn(async () => {}),
    queuedAfter: vi.fn(async () => false), auditPreview: vi.fn(async () => {}) };
  const dbReady = vi.fn(() => true);
  const actorFetch = vi.fn<typeof fetch>(async url => {
    const href = String(url);
    if (href === "https://oauth2.googleapis.com/token") return json(token);
    if (href.endsWith("/profile")) return json(mailbox);
    if (href.endsWith("/labels")) return json({ labels: [{ id: "Label_1", name: "MMT", type: "user" }] });
    if (href.includes("/history?")) return json({ historyId: "101" });
    if (href.includes("/messages/queued?")) return json({ id: "queued", snippet: "TEST", internalDate: String(Date.now() + 1000),
      labelIds: ["Label_1"], payload: { headers: [{ name: "From", value: "from@example.test" }] } });
    throw new Error("Unexpected outbound Google request");
  });
  const app = express();
  app.use(express.json());
  app.use("/api", createGmailIntakeRouter(repo, dbReady, actorFetch));
  return { app, actorFetch, repo, dbReady };
}

describe("development Gmail intake", () => {
  it("fails closed for other users, production and wrong database before Google access", async () => {
    const { app, actorFetch, repo, dbReady } = fixture();
    auth.sessionId = "";
    expect((await request(app).post(path).send({ action: "connect" })).status).toBe(401);
    auth.sessionId = "other-session"; auth.userId = "other-founder";
    expect((await request(app).get(path)).status).toBe(403);
    auth.userId = "founder";
    vi.stubEnv("REPLIT_DEPLOYMENT", "1");
    expect((await request(app).get(path)).status).toBe(404);
    vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
    expect((await request(app).post(path).set("Origin", "https://other.test").send({ action: "connect" })).status).toBe(403);
    dbReady.mockReturnValue(false);
    expect((await request(app).post(path).send({ action: "connect" })).status).toBe(503);
    expect(repo.ready).not.toHaveBeenCalled();
    expect(actorFetch).not.toHaveBeenCalled();
  });
  it("uses consent + PKCE, binds the code to the originating session, and requires an explicit intake rule", async () => {
    const { app, actorFetch, repo } = fixture();
    const start = await request(app).post(path).set("Origin", origin).send({ action: "connect" });
    const link = new URL(start.body.consentUrl);
    expect(link.origin).toBe("https://accounts.google.com");
    expect(link.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/gmail.readonly");
    expect(link.searchParams.get("scope")).toBe(GMAIL_SCOPE);
    expect(link.searchParams.get("code_challenge_method")).toBe("S256");
    expect(link.searchParams.get("access_type")).toBe("online");
    expect((await request(app).get(GMAIL_CALLBACK).query({ state: "wrong", code: "code" })).status).toBe(400);
    const callback = await request(app).get(GMAIL_CALLBACK).query({ state: link.searchParams.get("state"), code: "code" });
    expect(callback.headers.location).toBe("/staff/yonetim-paneli#gmail-intake");
    expect(actorFetch).not.toHaveBeenCalled();
    auth.sessionId = "other-session";
    expect((await request(app).post(path).send({ action: "finish" })).status).toBe(409);
    auth.sessionId = "test-session";
    expect((await request(app).post(path).send({ action: "finish" })).status).toBe(200);
    expect((await request(app).post(path).send({ action: "finish" })).status).toBe(409);
    const read = await request(app).get(path);
    expect(read.body).not.toHaveProperty("token");
    expect((await request(app).post(path).send({ action: "sync" })).status).toBe(409);
    expect((await request(app).post(path).send({ action: "activate", rule: { kind: "label", value: "INBOX" } })).status).toBe(400);
    expect((await request(app).post(path).send({ action: "activate", rule: { kind: "label", value: "Label_1" } })).status).toBe(200);
    expect((await request(app).post(path).send({ action: "sync" })).status).toBe(200);
    expect(repo.ingest).toHaveBeenCalledOnce();
    expect((await request(app).get(path)).body.lastCheck).toMatchObject({ status: "succeeded" });
    expect((await request(app).post(path).send({ action: "sync" })).status).toBe(429);
    const calls = actorFetch.mock.calls.length;
    expect((await request(app).post(path).send({ action: "preview", messageId: "unowned" })).status).toBe(404);
    expect(actorFetch).toHaveBeenCalledTimes(calls);
    repo.queuedAfter.mockResolvedValueOnce(true);
    const opened = await request(app).post(path).send({ action: "preview", messageId: "queued" });
    expect(opened.body.preview).toMatchObject({ text: "TEST", kind: "snippet" });
    expect(repo.auditPreview).toHaveBeenCalledExactlyOnceWith("founder", expect.any(String), "queued");
    expect((await request(app).post(path).send({ action: "download" })).status).toBe(400);
    expect((await request(app).post(path).send({ action: "disconnect" })).status).toBe(200);
    expect((await request(app).get(path)).body.connected).toBe(false);
  });
  it("rejects a broader granted scope before reading Gmail", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ ...token, scope: `${GMAIL_SCOPE} https://www.googleapis.com/auth/gmail.send` }));
    await expect(exchangeGmailCode(gmailConfig(process.env)!, "code", "test-verifier", fetcher)).rejects.toMatchObject({ status: 403 });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("requires fresh consent rather than using the old metadata-only grant", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ ...token, scope: "https://www.googleapis.com/auth/gmail.metadata" }));
    await expect(exchangeGmailCode(gmailConfig(process.env)!, "code", "test-verifier", fetcher)).rejects.toMatchObject({ status: 403 });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("shows an attachment inventory and a snippet without requesting any attachment bytes", async () => {
    const now = Date.now();
    const session: GmailSession = { token: "test", expiresAt: now + 100_000, email: "test@example.test", mailboxKey: "test", labels: [],
      tracking: { rule: { kind: "label", value: "Label_1" }, since: now - 1000, cursor: "100" } };
    const fetcher = vi.fn<typeof fetch>(async target => {
      const url = new URL(String(target));
      expect(url.pathname).toMatch(/\/messages\/new$/);
      expect(url.searchParams.get("fields")).not.toMatch(/\bdata\b/);
      return json({ id: "new", snippet: "TEST excerpt", internalDate: String(now), labelIds: ["Label_1"],
        payload: { mimeType: "multipart/mixed", headers: [{ name: "From", value: "from@example.test" }], parts: [
          { partId: "1", filename: "TEST.pdf", mimeType: "application/pdf", body: { size: 42, attachmentId: "opaque-id" } },
        ] } });
    });
    const view = await previewGmailMessage(session, "new", fetcher);
    expect(view).toEqual({ text: "TEST excerpt", kind: "snippet", attachments: [{ partId: "1", filename: "TEST.pdf", mimeType: "application/pdf", size: 42 }] });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("reads bytes only for a bounded, identified plain-text message root", async () => {
    const now = Date.now();
    const session: GmailSession = { token: "test", expiresAt: now + 100_000, email: "test@example.test", mailboxKey: "test", labels: [],
      tracking: { rule: { kind: "sender", value: "from@example.test" }, since: now - 1000, cursor: "100" } };
    const payload = { filename: "", mimeType: "text/plain", body: { size: 11 }, headers: [{ name: "From", value: "from@example.test" }] };
    const message = { id: "new", internalDate: String(now), payload };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json(message))
      .mockResolvedValueOnce(json({ id: "new", payload: { mimeType: "text/plain", body: { size: 11, data: Buffer.from("hello world").toString("base64url") } } }));
    await expect(previewGmailMessage(session, "new", fetcher)).resolves.toMatchObject({ text: "hello world", kind: "plain" });
    expect(new URL(String(fetcher.mock.calls[1][0])).searchParams.get("fields")).toBe("id,payload(mimeType,filename,body(size,data))");
    const blocked = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ...message, payload: { ...payload, filename: "TEST.txt" } }));
    await expect(previewGmailMessage(session, "new", blocked)).resolves.toMatchObject({ kind: "snippet" });
    expect(blocked).toHaveBeenCalledOnce();
    const old = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ...message, internalDate: String(now - 2000) }));
    await expect(previewGmailMessage(session, "new", old)).rejects.toMatchObject({ status: 404 });
    expect(old).toHaveBeenCalledOnce();
  });
  it("reads only metadata for new-message events, filters explicit rules and never follows redirects or reads attachments", async () => {
    const now = Date.now();
    const session: GmailSession = { token: "test", expiresAt: now + 100000, email: "test@example.test", mailboxKey: "test", labels: [],
      tracking: { rule: { kind: "sender", value: "allowed@example.test" }, since: now - 1000, cursor: "100" } };
    const fetcher = vi.fn<typeof fetch>(async (target, options) => {
      const url = new URL(String(target));
      expect(options?.method).toBeUndefined();
      expect(options?.redirect).toBe("error");
      if (url.pathname.endsWith("/history")) {
        expect(url.searchParams.get("startHistoryId")).toBe("100");
        expect(url.searchParams.get("historyTypes")).toBe("messageAdded");
        return json({ historyId: "102", nextPageToken: "page-two", history: [{ messagesAdded: ["new", "new", "old", "wrong", "sent"].map(id => ({ message: { id } })) }] });
      }
      expect(url.pathname).toMatch(/\/messages\/(new|old|wrong|sent)$/);
      expect(url.searchParams.get("format")).toBe("metadata");
      const id = url.pathname.split("/").at(-1);
      return json({ id, internalDate: String(id === "old" ? now - 2000 : now), labelIds: [id === "sent" ? "SENT" : "INBOX"],
        payload: { headers: [{ name: "From", value: `<${id === "wrong" ? "other" : "allowed"}@example.test>` }, { name: "Subject", value: "TEST" }] } });
    });
    const result = await collectGmailPage(session, fetcher);
    expect(result.rows.map(row => row.id)).toEqual(["new"]);
    expect(result.tracking).toMatchObject({ cursor: "100", page: "page-two" });
    expect(fetcher).toHaveBeenCalledTimes(5);
  });
  it("stops at expired Gmail history without falling back to a mailbox listing", async () => {
    const session: GmailSession = { token: "test", expiresAt: Date.now() + 1_000, email: "test@example.test", mailboxKey: "test", labels: [],
      tracking: { rule: { kind: "label", value: "Label_1" }, since: 0, cursor: "100" } };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({}, 404));
    await expect(collectGmailPage(session, fetcher)).rejects.toMatchObject({ status: 409 });
    expect(session.tracking).toBeUndefined();
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
