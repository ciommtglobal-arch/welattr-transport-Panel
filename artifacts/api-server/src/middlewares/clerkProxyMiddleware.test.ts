import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createProxyMiddleware: vi.fn(),
  proxyHandler: vi.fn(),
}));

vi.mock("http-proxy-middleware", () => ({
  createProxyMiddleware: mocks.createProxyMiddleware,
}));

import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyUrl,
} from "./clerkProxyMiddleware";

function appForProxy() {
  const app = express();
  app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
  app.use((_req, res) => res.status(404).end());
  return app;
}

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("CLERK_SECRET_KEY", "");
  mocks.proxyHandler
    .mockReset()
    .mockImplementation((_req: unknown, _res: unknown, next: () => void) => next());
  mocks.createProxyMiddleware.mockReset().mockReturnValue(mocks.proxyHandler);
});

afterEach(() => vi.unstubAllEnvs());

describe("Clerk proxy origin and configuration", () => {
  it("derives one public HTTPS proxy URL from the forwarded request host", () => {
    expect(getClerkProxyUrl({
      headers: {
        "x-forwarded-host": "panel.mmtglobal.com.tr, internal.example",
        "x-forwarded-proto": "https, http",
        host: "internal.example",
      },
    })).toBe("https://panel.mmtglobal.com.tr/api/__clerk");
  });

  it.each([
    { headers: {} },
    { headers: { host: "panel.mmtglobal.com.tr/path" } },
    { headers: { host: "panel.mmtglobal.com.tr", "x-forwarded-proto": "http" } },
    { headers: { host: "bad host" } },
    { headers: { host: "panel.mmtglobal.com.tr", "x-forwarded-host": "attacker.example", "x-forwarded-proto": "https" } },
    { headers: { host: "attacker.example", "x-forwarded-proto": "https" } },
  ])("rejects missing or malformed public proxy origins", (req) => {
    expect(getClerkProxyUrl(req)).toBeUndefined();
  });

  it("keeps Development on its direct Clerk instance", async () => {
    const result = await request(appForProxy()).get("/api/__clerk/v1/environment");
    expect(result.status).toBe(404);
    expect(mocks.createProxyMiddleware).not.toHaveBeenCalled();
  });

  it("returns a safe 503 instead of silently passing through when Production lacks its server key", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CLERK_SECRET_KEY", "");

    const result = await request(appForProxy())
      .get("/api/__clerk/v1/environment")
      .set("x-forwarded-host", "panel.mmtglobal.com.tr")
      .set("x-forwarded-proto", "https");

    expect(result.status).toBe(503);
    expect(result.body).toEqual({ error: "Clerk proxy is not configured." });
    expect(result.text).not.toContain("CLERK_SECRET_KEY");
    expect(mocks.createProxyMiddleware).not.toHaveBeenCalled();
  });

  it("rejects an invalid public origin before invoking the upstream proxy", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CLERK_SECRET_KEY", "unit-test-configured");

    const result = await request(appForProxy())
      .get("/api/__clerk/v1/environment")
      .set("x-forwarded-host", "panel.mmtglobal.com.tr/path")
      .set("x-forwarded-proto", "https");

    expect(result.status).toBe(503);
    expect(result.body).toEqual({ error: "Clerk proxy origin is not valid for this request." });
    expect(mocks.createProxyMiddleware).toHaveBeenCalledOnce();
    expect(mocks.proxyHandler).not.toHaveBeenCalled();
  });
});
