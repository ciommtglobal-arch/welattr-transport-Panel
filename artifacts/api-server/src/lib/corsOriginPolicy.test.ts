import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  createCorsOriginMiddleware,
  isCorsOriginAllowed,
  parseCorsAllowedOrigins,
  resolveCorsAllowedOrigins,
} from "./corsOriginPolicy";

const panelOrigin = "https://panel.mmtglobal.com.tr";

function testApp(allowedOrigins: ReadonlySet<string>) {
  const app = express();
  const route = vi.fn((_req, res) => res.json({ ok: true }));
  app.use(createCorsOriginMiddleware(allowedOrigins));
  app.get("/api/health", route);
  return { app, route };
}

describe("CORS origin policy", () => {
  it("parses only explicit canonical HTTPS origins", () => {
    const allowed = parseCorsAllowedOrigins(` ${panelOrigin},${panelOrigin} `);
    expect([...allowed]).toEqual([panelOrigin]);
    expect(parseCorsAllowedOrigins(undefined).size).toBe(0);
    expect(() => parseCorsAllowedOrigins("https://panel.mmtglobal.com.tr/path")).toThrow(
      "Invalid CORS origin configuration.",
    );
    expect(() => parseCorsAllowedOrigins("http://unverified.example")).toThrow(
      "Invalid CORS origin configuration.",
    );
  });

  it("allows the verified panel origin and rejects unverified public origins", () => {
    const allowed = resolveCorsAllowedOrigins({ NODE_ENV: "production" });
    expect(isCorsOriginAllowed(panelOrigin, allowed)).toBe(true);
    expect(isCorsOriginAllowed("https://mmtglobal.com.tr", allowed)).toBe(false);
    expect(isCorsOriginAllowed(undefined, allowed)).toBe(true);
  });

  it("adds only the validated Replit preview origin in explicit Development", () => {
    const allowed = resolveCorsAllowedOrigins({
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.sisko.replit.dev",
    });
    expect(allowed.has("https://workspace.sisko.replit.dev")).toBe(true);

    const published = resolveCorsAllowedOrigins({
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.sisko.replit.dev",
      REPLIT_DEPLOYMENT: "1",
    });
    expect(published.has("https://workspace.sisko.replit.dev")).toBe(false);

    const malformed = resolveCorsAllowedOrigins({
      NODE_ENV: "development",
      REPLIT_DEV_DOMAIN: "workspace.replit.dev.attacker.invalid",
    });
    expect(malformed.has("https://workspace.replit.dev.attacker.invalid")).toBe(false);
  });

  it("adds only exact configured Development/Test origins and rejects wildcard or malformed values", () => {
    const configured = resolveCorsAllowedOrigins({
      NODE_ENV: "test",
      CORS_ALLOWED_ORIGINS: "https://staging.mmtglobal.example,http://localhost:5173",
    });
    expect(configured.has("https://staging.mmtglobal.example")).toBe(true);
    expect(configured.has("http://localhost:5173")).toBe(true);
    expect(() => resolveCorsAllowedOrigins({
      NODE_ENV: "test",
      CORS_ALLOWED_ORIGINS: "*",
    })).toThrow("Invalid CORS origin configuration.");
    expect(() => resolveCorsAllowedOrigins({
      NODE_ENV: "production",
      CORS_ALLOWED_ORIGINS: "https://staging.mmtglobal.example",
    })).not.toThrow();
    expect(resolveCorsAllowedOrigins({
      NODE_ENV: "production",
      CORS_ALLOWED_ORIGINS: "https://staging.mmtglobal.example",
    }).has("https://staging.mmtglobal.example")).toBe(false);
  });

  it("rejects an unknown origin before reaching the route", async () => {
    const { app, route } = testApp(parseCorsAllowedOrigins(panelOrigin));
    const response = await request(app)
      .get("/api/health")
      .set("Origin", "https://unverified.example");

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: "Origin not allowed." });
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(route).not.toHaveBeenCalled();
  });

  it("keeps credentialed CORS for the verified origin", async () => {
    const { app } = testApp(parseCorsAllowedOrigins(panelOrigin));
    const response = await request(app).get("/api/health").set("Origin", panelOrigin);

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(panelOrigin);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    expect(response.body).toEqual({ ok: true });
  });

  it("handles an allowed OPTIONS preflight and rejects an unknown one", async () => {
    const { app } = testApp(parseCorsAllowedOrigins(panelOrigin));
    const allowed = await request(app)
      .options("/api/health")
      .set("Origin", panelOrigin)
      .set("Access-Control-Request-Method", "GET");
    expect(allowed.status).toBe(204);
    expect(allowed.headers["access-control-allow-origin"]).toBe(panelOrigin);
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");

    const denied = await request(app)
      .options("/api/health")
      .set("Origin", "https://unverified.example")
      .set("Access-Control-Request-Method", "GET");
    expect(denied.status).toBe(403);
    expect(denied.headers["content-type"]).toMatch(/application\/json/);
  });

  it("does not add cross-origin headers when Origin is absent", async () => {
    const { app } = testApp(parseCorsAllowedOrigins(panelOrigin));
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
