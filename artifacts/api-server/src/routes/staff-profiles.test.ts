import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireOperationsStaff: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: {},
  pool: { options: { connectionString: "" } },
  staffProfilesTable: {},
  staffUsersTable: {},
}));
vi.mock("../lib/staffAuth", () => ({
  requireOperationsStaff: mocks.requireOperationsStaff,
  requireStaff: vi.fn(),
  requireStaffWithDiagnostic: vi.fn(),
  requireUser: vi.fn(),
}));

import router from "./staff-profiles";

describe("staff operations desk response", () => {
  it("returns the stable desk reference without personal assignee or account fields", async () => {
    mocks.requireOperationsStaff.mockResolvedValue({
      staff: { role: "operations", email: "private-test@example.invalid" },
    });
    const app = express();
    app.use(router);

    const response = await request(app).get("/staff/operations-desk");
    expect(response.status).toBe(200);
    expect(response.body.deskCode).toBe("MMT-OPS-DESK-001");
    expect(response.body).not.toHaveProperty("assignedTo");
    expect(response.body).not.toHaveProperty("accountEmail");
    expect(response.text).not.toContain("private-test@example.invalid");
  });
});
