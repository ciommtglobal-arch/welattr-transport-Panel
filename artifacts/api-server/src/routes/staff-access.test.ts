import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  userId: "staff-user" as string | null,
  role: "finance" as "finance" | "reviewer" | "operations" | "admin" | null,
}));

vi.mock("../lib/staffAuth", () => ({
  requireUser: (_req: unknown, res: { status: (status: number) => { json: (body: unknown) => void } }) => {
    if (state.userId) return state.userId;
    res.status(401).json({ error: "Sign in required" });
    return null;
  },
  requireStaff: async (
    _req: unknown,
    res: { status: (status: number) => { json: (body: unknown) => void } },
  ) => {
    if (state.role) return { staff: { role: state.role }, userId: state.userId };
    res.status(403).json({ error: "Staff required" });
    return null;
  },
  requireStaffWithDiagnostic: async (
    _req: unknown,
    res: { status: (status: number) => { json: (body: unknown) => void } },
    diagnosticReason: string,
  ) => {
    if (state.role) return { staff: { role: state.role }, userId: state.userId };
    res.status(403).json({ error: "Staff required", diagnosticReason });
    return null;
  },
  requireOperationsStaff: vi.fn(),
}));
vi.mock("@workspace/db", () => ({ db: {}, staffProfilesTable: {}, staffUsersTable: {} }));

import staffRouter from "./staff-profiles";
vi.mock("../lib/logisticsListingAuth", () => ({ findLogisticsGrant: async () => null }));

const app = express();
app.use(staffRouter);

describe("existing-account workspace routing", () => {
  beforeEach(() => {
    state.userId = "staff-user";
    state.role = "finance";
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST", "founder-user");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("routes the allowlisted founder to management without creating a staff account", async () => {
    state.userId = "founder-user";
    state.role = null;
    const response = await request(app).get("/staff/access");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ role: "founder", workspace: "/staff/yonetim-paneli" });
  });

  it.each(["admin", "operations", "finance", "reviewer"] as const)(
    "routes existing %s staff to the shared workspace without changing their role",
    async (role) => {
      state.role = role;
      const response = await request(app).get("/staff/access");
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ role, workspace: "/staff/calisma-alani" });
    },
  );

  it("does not give unrelated signed-in users a staff workspace", async () => {
    state.role = null;
    const response = await request(app).get("/staff/access");
    expect(response.status).toBe(403);
    expect(response.body.diagnosticReason).toBe("staff_access_denied");
    expect(response.text).not.toContain(state.userId);
  });

  it("requires an existing session", async () => {
    state.userId = null;
    const response = await request(app).get("/staff/access");
    expect(response.status).toBe(401);
  });
});

describe("development founder match check", () => {
  const path = "/staff/access/founder-check";
  beforeEach(() => {
    state.userId = "session-user";
    state.role = null;
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
    vi.stubEnv("REPLIT_DEV_DOMAIN", "mmt-test.replit.dev");
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID", "shared-founder");
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", "configured-founder");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    [undefined, "not_configured"],
    ["  ", "not_configured"],
    ["  session-user  ", "match"],
    ["configured-founder", "mismatch"],
  ] as const)("returns only the comparison result for configuration %s", async (value, status) => {
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", value);
    const response = await request(app).get(path).query({ userId: "configured-founder" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.text).not.toMatch(/session-user|configured-founder/);
  });

  it("does not expose the setting status without authentication", async () => {
    state.userId = null;
    const response = await request(app).get(path);
    expect(response.status).toBe(401);
    expect(response.body).not.toHaveProperty("status");
  });

  it("ignores the shared identity when Development has no private identity", async () => {
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", undefined);
    state.userId = "shared-founder";
    const response = await request(app).get("/staff/access");
    expect(response.status).toBe(503);
    expect(response.body.diagnosticReason).toBe("founder_allowlist_unconfigured");
    expect(response.text).not.toContain("shared-founder");
  });

  it("keeps the CIO task board behind the same founder session and development boundary", async () => {
    state.userId = null;
    expect((await request(app).get("/staff/cio/task-board")).status).toBe(401);

    state.userId = "ordinary-user";
    expect((await request(app).get("/staff/cio/task-board")).status).toBe(403);

    state.userId = "founder-user";
    vi.stubEnv("NODE_ENV", "production");
    expect((await request(app).get("/staff/cio/task-board")).status).toBe(404);
  });

  it.each([["production", undefined], ["test", undefined], ["development", ""], ["development", "1"]] as const)(
    "fails closed outside a non-deployed development runtime (%s, %s)",
    async (environment, deployment) => {
      vi.stubEnv("NODE_ENV", environment);
      vi.stubEnv("REPLIT_DEPLOYMENT", deployment);
      const response = await request(app).get(path);
      expect(response.status).toBe(404);
      expect(response.text).toBe("");
    },
  );

  it("fails closed when the Replit Development domain marker is missing", async () => {
    vi.stubEnv("REPLIT_DEV_DOMAIN", undefined);
    const response = await request(app).get(path);
    expect(response.status).toBe(404);
    expect(response.text).toBe("");
  });

  it("does not grant access or handle write requests", async () => {
    expect((await request(app).post(path).send({ role: "founder" })).status).toBe(404);
    expect((await request(app).get(path)).body).toEqual({ status: "mismatch" });
    const access = await request(app).get("/staff/access");
    expect(access.status).toBe(503);
    expect(access.body.diagnosticReason).toBe("development_database_access_locked");
  });
});