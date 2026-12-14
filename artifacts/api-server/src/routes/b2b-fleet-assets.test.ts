import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  userId: null as string | null,
  profiles: [] as Array<Record<string, unknown>>,
  memberships: [] as Array<Record<string, unknown>>,
  assets: [] as Array<Record<string, unknown>>,
  inserted: [] as Record<string, unknown>[],
  selectCount: 0,
  assetReadCount: 0,
}));

const tables = vi.hoisted(() => ({
  profiles: {
    id: "profiles.id",
    status: "profiles.status",
    publicName: "profiles.publicName",
    country: "profiles.country",
    city: "profiles.city",
  },
  members: {
    businessProfileId: "members.businessProfileId",
    clerkUserId: "members.clerkUserId",
    role: "members.role",
    status: "members.status",
    areas: "members.areas",
  },
  assets: {
    id: "assets.id",
    tenantId: "assets.tenantId",
    assetCode: "assets.assetCode",
    assetType: "assets.assetType",
    registrationReference: "assets.registrationReference",
    makeModel: "assets.makeModel",
    registeredCountry: "assets.registeredCountry",
    payloadCapacityKg: "assets.payloadCapacityKg",
    volumeCapacityM3: "assets.volumeCapacityM3",
    status: "assets.status",
    notes: "assets.notes",
    version: "assets.version",
    createdByClerkUserId: "assets.createdByClerkUserId",
    updatedByClerkUserId: "assets.updatedByClerkUserId",
    createdAt: "assets.createdAt",
    updatedAt: "assets.updatedAt",
  },
}));

function fieldValue(row: Record<string, unknown>, field: string) {
  return row[field.split(".")[1]];
}

function matches(row: Record<string, unknown>, condition: any): boolean {
  if (!condition) return true;
  if (condition.kind === "and") {
    return condition.conditions.every((entry: any) => matches(row, entry));
  }
  if (condition.kind === "eq") {
    return fieldValue(row, condition.field) === condition.value;
  }
  if (condition.kind === "in") {
    return condition.values.includes(fieldValue(row, condition.field));
  }
  return false;
}

vi.mock("drizzle-orm", () => ({
  and: (...conditions: unknown[]) => ({ kind: "and", conditions }),
  desc: (field: string) => ({ kind: "desc", field }),
  eq: (field: string, value: unknown) => ({ kind: "eq", field, value }),
  inArray: (field: string, values: unknown[]) => ({ kind: "in", field, values }),
}));

vi.mock("@workspace/db", () => ({
  db: {
    select: () => {
      state.selectCount += 1;
      let table: unknown;
      let condition: unknown;
      const query = {
        from: (value: unknown) => {
          table = value;
          return query;
        },
        where: (value: unknown) => {
          condition = value;
          return query;
        },
        orderBy: () => query,
        limit: async () => {
          if (table === tables.profiles) {
            return state.profiles.filter((row) => matches(row, condition));
          }
          if (table === tables.members) {
            return state.memberships.filter((row) => matches(row, condition));
          }
          if (table === tables.assets) {
            state.assetReadCount += 1;
            return state.assets.filter((row) => matches(row, condition));
          }
          return [];
        },
      };
      return query;
    },
    insert: (table: unknown) => ({
      values: (values: Record<string, unknown>) => ({
        returning: async () => {
          if (table !== tables.assets) return [];
          state.inserted.push(values);
          const now = new Date("2026-12-14T12:00:00.000Z");
          return [{
            id: state.inserted.length,
            version: 1,
            createdAt: now,
            updatedAt: now,
            ...values,
          }];
        },
      }),
    }),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: (condition: unknown) => ({
          returning: async () => {
            if (table !== tables.assets) return [];
            const matchIndex = state.assets.findIndex((row) => matches(row, condition));
            if (matchIndex < 0) return [];
            const updated = { ...state.assets[matchIndex], ...values };
            state.assets[matchIndex] = updated;
            return [updated];
          },
        }),
      }),
    }),
  },
  b2bBusinessProfilesTable: tables.profiles,
  b2bCompanyMembersTable: tables.members,
  b2bFleetAssetsTable: tables.assets,
}));

vi.mock("../lib/staffAuth", () => ({
  requireUser: (
    _req: unknown,
    res: express.Response,
  ) => {
    if (!state.userId) {
      res.status(401).json({ error: "Sign in required" });
      return null;
    }
    return state.userId;
  },
}));

import b2bFleetAssetsRouter from "./b2b-fleet-assets";
import { resolveFleetTenantRole } from "../lib/fleetTenantAuth";

const app = express();
app.use(express.json());
app.use(b2bFleetAssetsRouter);

function profile(
  id: number,
  status = "verified",
  ownerClerkUserId = `owner-${id}`,
) {
  return {
    id,
    status,
    ownerClerkUserId,
    publicName: `TEST business ${id}`,
    country: "TR",
    city: "TEST city",
  };
}

function membership(
  businessProfileId: number,
  clerkUserId: string,
  role = "owner",
  status = "active",
  areas = ["logistics"],
) {
  return { businessProfileId, clerkUserId, role, status, areas };
}

function asset(id: number, tenantId: number) {
  const now = new Date("2026-12-14T12:00:00.000Z");
  return {
    id,
    tenantId,
    assetCode: `TEST-${id}`,
    assetType: "TEST truck",
    registrationReference: "PRIVATE-TEST-REFERENCE",
    registrationDocumentPath: "private-test-only://vehicle-registration",
    makeModel: null,
    registeredCountry: "TR",
    payloadCapacityKg: 1000,
    volumeCapacityM3: null,
    status: "active",
    notes: null,
    version: 1,
    createdByClerkUserId: "tenant-user",
    updatedByClerkUserId: "tenant-user",
    createdAt: now,
    updatedAt: now,
  };
}

beforeEach(() => {
  state.userId = "tenant-user";
  state.profiles = [profile(10)];
  state.memberships = [membership(10, "tenant-user")];
  state.assets = [asset(101, 10), asset(202, 20)];
  state.inserted = [];
  state.selectCount = 0;
  state.assetReadCount = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("fleet tenant authorization", () => {
  it("allows a verified tenant with exactly one active owner membership", () => {
    expect(
      resolveFleetTenantRole(
        "tenant-user",
        10,
        { id: 10, status: "verified" },
        [membership(10, "tenant-user")],
      ),
    ).toBe("owner");
  });

  it("denies unverified, inactive, ambiguous, and wrong-area memberships", () => {
    const active = membership(10, "tenant-user");
    expect(resolveFleetTenantRole("tenant-user", 10, { id: 10, status: "pending" }, [active])).toBeNull();
    expect(resolveFleetTenantRole("tenant-user", 10, { id: 10, status: "verified" }, [membership(10, "tenant-user", "owner", "revoked")])).toBeNull();
    expect(resolveFleetTenantRole("tenant-user", 10, { id: 10, status: "verified" }, [active, active])).toBeNull();
    expect(resolveFleetTenantRole("tenant-user", 10, { id: 10, status: "verified" }, [membership(10, "tenant-user", "manager", "active", ["finance"])] )).toBeNull();
    expect(resolveFleetTenantRole("tenant-user", 10, { id: 10, status: "verified" }, [membership(10, "tenant-user", "member")])).toBeNull();
  });

  it("does not treat the profile owner or founder allowlist as tenant membership", async () => {
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST", "tenant-user");
    state.profiles = [profile(10, "verified", "tenant-user")];
    state.memberships = [];

    await request(app).get("/b2b/business-profiles/10/fleet-assets").expect(404);
    expect(state.assetReadCount).toBe(0);
  });

  it("requires a signed-in account before reading tenant or fleet records", async () => {
    state.userId = null;
    await request(app).get("/b2b/fleet/tenants").expect(401);
    await request(app).get("/b2b/business-profiles/10/fleet-assets").expect(401);
    expect(state.assetReadCount).toBe(0);
  });

  it("lists only verified tenant memberships derived from the signed-in user", async () => {
    state.profiles = [
      profile(10),
      profile(20, "pending"),
      profile(30),
    ];
    state.memberships = [
      membership(10, "tenant-user", "owner"),
      membership(20, "tenant-user", "owner"),
      membership(30, "tenant-user", "manager", "active", ["finance"]),
      membership(30, "someone-else", "owner"),
    ];

    const response = await request(app).get("/b2b/fleet/tenants").expect(200);
    expect(response.body.items).toEqual([
      expect.objectContaining({ tenantId: 10, role: "owner" }),
    ]);
    expect(JSON.stringify(response.body)).not.toContain("ownerClerkUserId");
  });

  it("blocks cross-tenant reads before querying fleet assets", async () => {
    state.profiles = [profile(20)];
    state.memberships = [membership(10, "tenant-user")];

    const response = await request(app)
      .get("/b2b/business-profiles/20/fleet-assets")
      .expect(404);

    expect(response.body).not.toHaveProperty("items");
    expect(state.assetReadCount).toBe(0);
  });

  it("returns only assets scoped to the verified tenant and excludes document paths", async () => {
    const response = await request(app)
      .get("/b2b/business-profiles/10/fleet-assets")
      .expect(200);

    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0]).toMatchObject({ id: 101, tenantId: 10 });
    expect(response.body.items[0]).not.toHaveProperty("createdByClerkUserId");
    expect(response.body.items[0]).not.toHaveProperty("registrationDocumentPath");
    expect(JSON.stringify(response.body)).not.toContain("private-test-only://vehicle-registration");
    expect(response.headers["cache-control"]).toBe("private, no-store");
  });

  it("derives tenant and audit identity on create and rejects client-owned fields", async () => {
    const rejected = await request(app)
      .post("/b2b/business-profiles/10/fleet-assets")
      .send({
        assetCode: "TEST-CLIENT-TENANT",
        assetType: "truck",
        tenantId: 20,
        createdByClerkUserId: "attacker",
      })
      .expect(400);
    expect(rejected.body.error).toBeDefined();
    expect(state.inserted).toHaveLength(0);

    const response = await request(app)
      .post("/b2b/business-profiles/10/fleet-assets")
      .send({
        assetCode: " unit-01 ",
        assetType: " truck ",
        registrationReference: " PRIVATE-REG ",
      })
      .expect(201);

    expect(state.inserted[0]).toMatchObject({
      tenantId: 10,
      assetCode: "UNIT-01",
      assetType: "truck",
      createdByClerkUserId: "tenant-user",
      updatedByClerkUserId: "tenant-user",
      status: "active",
    });
    expect(response.body).toMatchObject({ tenantId: 10, assetCode: "UNIT-01" });
  });

  it("blocks cross-tenant object-ID updates and performs no mutation", async () => {
    const response = await request(app)
      .patch("/b2b/business-profiles/10/fleet-assets/202")
      .send({ expectedVersion: 1, status: "inactive" })
      .expect(404);

    expect(response.body.error).toBeDefined();
    expect(state.assets.find((record) => record.id === 202)?.status).toBe("active");
  });

  it("rejects tenant reassignment in update bodies", async () => {
    await request(app)
      .patch("/b2b/business-profiles/10/fleet-assets/101")
      .send({ expectedVersion: 1, status: "maintenance", tenantId: 20 })
      .expect(400);

    expect(state.assets.find((record) => record.id === 101)?.status).toBe("active");
  });

  it("updates a tenant-owned record with optimistic version checking", async () => {
    const response = await request(app)
      .patch("/b2b/business-profiles/10/fleet-assets/101")
      .send({ expectedVersion: 1, status: "maintenance" })
      .expect(200);

    expect(response.body).toMatchObject({ id: 101, tenantId: 10, status: "maintenance", version: 2 });
  });
});
