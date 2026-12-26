import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireOperationsStaff: vi.fn(),
  requireStaff: vi.fn(),
  profiles: [] as Array<Record<string, unknown>>,
}));

vi.mock("@workspace/db", () => ({
  db: {
    select: () => {
      const query: any = {
        from: () => query,
        where: () => query,
        orderBy: async () => mocks.profiles,
        then: (resolve: (value: Array<Record<string, unknown>>) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(mocks.profiles).then(resolve, reject),
      };
      return query;
    },
  },
  pool: { options: { connectionString: "" } },
  staffProfilesTable: {},
  staffUsersTable: {},
}));
vi.mock("../lib/staffAuth", () => ({
  requireOperationsStaff: mocks.requireOperationsStaff,
  requireStaff: mocks.requireStaff,
  requireStaffWithDiagnostic: vi.fn(),
  requireUser: vi.fn(),
}));
vi.mock("drizzle-orm", async (importOriginal) => ({
  ...await importOriginal<typeof import("drizzle-orm")>(),
  and: (...conditions: unknown[]) => conditions,
  asc: (column: unknown) => column,
  eq: (column: unknown, value: unknown) => ({ column, value }),
}));

import router, { maskTaskBoardPersonalData } from "./staff-profiles";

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

  it("replaces profile names and email addresses with the stable reference", async () => {
    mocks.requireStaff.mockResolvedValue({ staff: { role: "operations" } });
    mocks.profiles = [{
      id: 8,
      internalId: "ORG-REF-008",
      fullName: "Test Person",
      contactEmail: "profile-test@example.invalid",
      proposedRole: "operations",
      profileStatus: "draft",
      languages: ["tr"],
      educationSummary: "Test Person studied at TEST institution; email test.person@example.invalid.",
      businessSummary: "Test business",
      additionalResponsibility: "Call +1 202-555-0100 about Test Person.",
      approvalRequired: true,
      supportRequested: false,
      supportNote: null,
      publicVisibility: false,
      verificationNote: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    }];
    const app = express();
    app.use(router);

    const response = await request(app).get("/staff/profiles");
    expect(response.status).toBe(200);
    expect(response.body[0].internalId).toBe("ORG-REF-008");
    expect(response.body[0]).not.toHaveProperty("fullName");
    expect(response.body[0]).not.toHaveProperty("contactEmail");
    expect(response.text).not.toContain("Test Person");
    expect(response.text).not.toContain("profile-test@example.invalid");
    expect(response.text).not.toContain("test.person@example.invalid");
    expect(response.text).not.toContain("+1 202-555-0100");
  });

  it("masks known names, email addresses, and phone-like values in task-board text", () => {
    const source = "Test Person (Test): test.person@example.invalid; call +1 202-555-0100.";
    const masked = maskTaskBoardPersonalData(source, ["Test Person"]);
    expect(masked).not.toContain("Test Person");
    expect(masked).not.toMatch(/\bTest\b/);
    expect(masked).not.toContain("test.person@example.invalid");
    expect(masked).not.toContain("+1 202-555-0100");
    expect(masked).toContain("[KİŞİSEL AD MASKELENDİ]");
    expect(masked).toContain("[E-POSTA MASKELENDİ]");
    expect(masked).toContain("[TELEFON MASKELENDİ]");
  });
});
