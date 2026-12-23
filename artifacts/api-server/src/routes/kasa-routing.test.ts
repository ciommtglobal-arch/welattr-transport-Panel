import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const { select } = vi.hoisted(() => ({ select: vi.fn() }));

vi.mock("@clerk/express", () => ({
  getAuth: () => ({ userId: null }),
  clerkClient: { users: { getUserList: vi.fn() } },
}));

vi.mock("@workspace/db", () => ({
  db: { select },
  kasaBranchesTable: {},
  kasaUsersTable: {},
  kasaRequestsTable: {},
  kasaAuditTable: {},
  paymentAuditEventsTable: {},
  paymentSessionsTable: {},
  serviceInvoicesTable: {},
}));

import kasaRouter from "./kasa";
import { apiPrefixNotFound } from "../lib/apiPrefixNotFound";

const app = express();
app.use("/kasa/api", kasaRouter);
app.use(["/api", "/kasa/api"], apiPrefixNotFound);
app.get("/{*splat}", (_req, res) => res.type("html").send("<html>SPA</html>"));

describe("Kasa API route boundary", () => {
  it("returns JSON authentication errors without querying the database", async () => {
    const response = await request(app).get("/kasa/api/kasa/me");
    expect(response.status).toBe(401);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body).toEqual({ error: "Giriş yapmanız gerekiyor." });
    expect(select).not.toHaveBeenCalled();
  });

  it("returns JSON 404 for an unknown Kasa API health path", async () => {
    const response = await request(app)
      .get("/kasa/api/healthz")
      .set("Accept", "text/html");
    expect(response.status).toBe(404);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body).toEqual({ error: "API route not found." });
  });
});
