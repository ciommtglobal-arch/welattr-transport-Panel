import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { apiPrefixNotFound } from "./apiPrefixNotFound";

describe("API prefix fallback", () => {
  const app = express();
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/kasa/api/kasa/me", (_req, res) => res.status(401).json({ error: "Sign in required." }));
  app.use(["/api", "/kasa/api"], apiPrefixNotFound);
  app.get("/{*splat}", (_req, res) => res.type("html").send("<html>SPA</html>"));

  it.each(["/api", "/api/unknown", "/kasa/api", "/kasa/api/healthz", "/kasa/api/unknown"])(
    "returns JSON for an unmatched API path: %s",
    async (path) => {
      const response = await request(app).get(path).set("Accept", "text/html");
      expect(response.status).toBe(404);
      expect(response.headers["content-type"]).toMatch(/application\/json/);
      expect(response.body).toEqual({ error: "API route not found." });
    },
  );

  it("keeps API health and Kasa route responses JSON", async () => {
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.headers["content-type"]).toMatch(/application\/json/);
    expect(health.body).toEqual({ status: "ok" });

    const kasa = await request(app).get("/kasa/api/kasa/me");
    expect(kasa.status).toBe(401);
    expect(kasa.headers["content-type"]).toMatch(/application\/json/);
    expect(kasa.body).toEqual({ error: "Sign in required." });
  });
});
