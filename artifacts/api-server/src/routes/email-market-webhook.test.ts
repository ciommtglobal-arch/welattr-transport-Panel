import express from "express";
import request from "supertest";
import { Webhook } from "svix";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ select: vi.fn(), process: vi.fn() }));
vi.mock("@workspace/db", () => ({ db: { select: mocks.select }, logisticsPoolSourcesTable: { id: "id" } }));
vi.mock("../lib/marketFeedService", () => ({ processMarketFeedText: mocks.process }));
import router, { verifyAgentMailSignature } from "./email-market-webhook";

const secret = `whsec_${Buffer.from("local-test-only-signing-secret").toString("base64")}`;
const app = express();
app.use(express.raw({ type: "application/json", limit: "256kb" }));
app.use((_req, _res, next) => { next(); }, router);

function signedPayload(at = new Date()) {
  const raw = JSON.stringify({ type: "event", event_type: "message.received" });
  const id = "test-event";
  return { raw, id, timestamp: String(Math.floor(at.getTime() / 1000)), signature: new Webhook(secret).sign(id, at, raw) };
}

describe("closed corporate email webhook", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns blocked before source lookup or market ingestion", async () => {
    vi.stubEnv("AGENTMAIL_WEBHOOK_SECRET", secret);
    vi.stubEnv("MMT_EMAIL_INBOX", "pilot@welattr.com");
    vi.stubEnv("MMT_EMAIL_SOURCE_ID", "11111111-1111-4111-8111-111111111111");
    const signed = signedPayload();
    const response = await request(app).post("/webhook/email").set("Content-Type", "application/json")
      .set("svix-id", signed.id).set("svix-timestamp", signed.timestamp).set("svix-signature", signed.signature).send(signed.raw);
    expect(response.status).toBe(503);
    expect(response.body.messagesSent).toBe(false);
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.process).not.toHaveBeenCalled();
  });

  it("retains isolated Svix signature verification for local tests", () => {
    const valid = signedPayload();
    const body = Buffer.from(valid.raw);
    expect(verifyAgentMailSignature(body, secret, valid.id, valid.timestamp, valid.signature)).toBe(true);
    expect(verifyAgentMailSignature(Buffer.from(`${valid.raw} `), secret, valid.id, valid.timestamp, valid.signature)).toBe(false);
    const stale = signedPayload(new Date(Date.now() - 10 * 60_000));
    expect(verifyAgentMailSignature(Buffer.from(stale.raw), secret, stale.id, stale.timestamp, stale.signature)).toBe(false);
    expect(verifyAgentMailSignature(body, "", valid.id, valid.timestamp, valid.signature)).toBe(false);
  });
});
