import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ userId: "" }));
vi.mock("@clerk/express", () => ({
  getAuth: () => ({ userId: auth.userId || null }),
}));

import { apiAccessBoundary, isPublicApiRequest } from "./apiAccessBoundary";

function testApp() {
  const app = express();
  app.use(apiAccessBoundary);
  app.all("/api/*splat", (_req, res) => res.json({ reached: true }));
  app.all("/api", (_req, res) => res.json({ reached: true }));
  return app;
}

beforeEach(() => {
  auth.userId = "";
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
  vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST", "cio-test-subject");
  vi.stubEnv("FOUNDER_CLERK_USER_IDS", "cio-test-subject");
  vi.stubEnv("FOUNDER_CLERK_USER_ID", "");
});

afterEach(() => vi.unstubAllEnvs());

describe("API access boundary", () => {
  it("keeps only explicit public, callback, and signed webhook routes outside CIO gating", () => {
    expect(isPublicApiRequest("GET", "/api/healthz")).toBe(true);
    expect(isPublicApiRequest("GET", "/api/b2b-listings")).toBe(true);
    expect(isPublicApiRequest("POST", "/api/webhook/shopify/nexus")).toBe(true);
    expect(isPublicApiRequest("GET", "/api/staff/gmail-intake/oauth/callback")).toBe(true);
    expect(isPublicApiRequest("GET", "/api/staff/operations-desk")).toBe(false);
    expect(isPublicApiRequest("POST", "/api/b2b-listings")).toBe(false);
    expect(isPublicApiRequest("POST", "/api/mmt/test-integration/events")).toBe(false);
  });

  it("returns 401 without a Clerk session on a protected API route", async () => {
    const response = await request(testApp()).get("/api/staff/operations-desk");
    expect(response.status).toBe(401);
    expect(response.body.diagnosticReason).toBe("missing_session");
  });

  it("returns 403 for an authenticated user outside the server CIO allowlist", async () => {
    auth.userId = "non-cio-test-subject";
    const response = await request(testApp()).get("/api/staff/operations-desk");
    expect(response.status).toBe(403);
    expect(response.body.diagnosticReason).toBe("not_in_cio_allowlist");
  });

  it("allows only the server-allowlisted CIO identity through a protected API boundary", async () => {
    auth.userId = "cio-test-subject";
    expect((await request(testApp()).get("/api/staff/operations-desk")).status).toBe(200);
  });

  it("leaves public health and webhook handlers to their own checks", async () => {
    const app = testApp();
    expect((await request(app).get("/api/healthz")).status).toBe(200);
    expect((await request(app).post("/api/webhook/shopify/nexus")).status).toBe(200);
  });
});
