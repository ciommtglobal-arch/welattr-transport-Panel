import { createHmac } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock("../lib/logger", () => ({ logger: { info: mocks.info } }));

import router from "./metaWhatsappInternalWebhook";

const appSecret = "unit-test-only-app-secret";
const verifyToken = "unit-test-only-verify-token";

function testApp() {
  const app = express();
  app.use("/api/meta/whatsapp/webhook", express.raw({ type: "application/json", limit: "256kb" }));
  app.use("/api", router);
  return app;
}

function signature(raw: string) {
  return `sha256=${createHmac("sha256", appSecret).update(raw).digest("hex")}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("META_WHATSAPP_WEBHOOK_ENABLED", "");
  vi.stubEnv("META_WHATSAPP_CIO_APPROVED", "");
  vi.stubEnv("WHATSAPP_WEBHOOK_VERIFY_TOKEN", verifyToken);
  vi.stubEnv("META_APP_SECRET", appSecret);
});

afterEach(() => vi.unstubAllEnvs());

describe("Meta WhatsApp internal webhook bridge", () => {
  it("stays closed until both explicit activation and CIO approval are set", async () => {
    const response = await request(testApp())
      .get("/api/meta/whatsapp/webhook")
      .query({ "hub.mode": "subscribe", "hub.verify_token": verifyToken, "hub.challenge": "challenge" });
    expect(response.status).toBe(503);
    expect(response.body.approvalState).toBe("pending");
  });

  it("implements the GET verify-token handshake only while approved and enabled", async () => {
    vi.stubEnv("META_WHATSAPP_WEBHOOK_ENABLED", "true");
    vi.stubEnv("META_WHATSAPP_CIO_APPROVED", "true");

    const valid = await request(testApp())
      .get("/api/meta/whatsapp/webhook")
      .query({ "hub.mode": "subscribe", "hub.verify_token": verifyToken, "hub.challenge": "challenge" });
    expect(valid.status).toBe(200);
    expect(valid.text).toBe("challenge");

    const invalid = await request(testApp())
      .get("/api/meta/whatsapp/webhook")
      .query({ "hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "challenge" });
    expect(invalid.status).toBe(403);
  });

  it("rejects invalid HMAC before logging or recording any event", async () => {
    vi.stubEnv("META_WHATSAPP_WEBHOOK_ENABLED", "true");
    vi.stubEnv("META_WHATSAPP_CIO_APPROVED", "true");
    const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { messages: ["private"] } }] }] });

    const response = await request(testApp())
      .post("/api/meta/whatsapp/webhook")
      .set("Content-Type", "application/json")
      .set("x-hub-signature-256", "sha256=invalid")
      .send(raw);
    expect(response.status).toBe(401);
    expect(mocks.info).not.toHaveBeenCalled();
  });

  it("logs only aggregate metadata after a valid HMAC and never sends a message", async () => {
    vi.stubEnv("META_WHATSAPP_WEBHOOK_ENABLED", "true");
    vi.stubEnv("META_WHATSAPP_CIO_APPROVED", "true");
    const privateMessage = "private message body";
    const raw = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ changes: [{ value: { messages: [{ text: { body: privateMessage } }] } }] }],
    });
    const response = await request(testApp())
      .post("/api/meta/whatsapp/webhook")
      .set("Content-Type", "application/json")
      .set("x-hub-signature-256", signature(raw))
      .send(raw);

    expect(response.status).toBe(202);
    expect(response.body).toMatchObject({
      delivery: "internal_record_only",
      approvalState: "pending",
      outboundMessagesSent: false,
    });
    expect(mocks.info).toHaveBeenCalledOnce();
    expect(JSON.stringify(mocks.info.mock.calls)).not.toContain(privateMessage);
  });
});
