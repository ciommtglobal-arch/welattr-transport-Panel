import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
const state = vi.hoisted(() => ({
  userId: "owner", role: "" as string,
  approve: vi.fn(), review: vi.fn(), decide: vi.fn(), sent: vi.fn(), save: vi.fn(), shipment: vi.fn(),
  ensureAutomation: vi.fn(), inserted: [] as Record<string, unknown>[],
  rows: { requests: [] as any[], carriers: [] as any[], shipments: [] as any[], offers: [] as any[], communications: [] as any[], staff: [] as any[] },
  tables: {
    requests: { id: { field: "id" }, isTest: { field: "isTest" }, recordClassification: { field: "recordClassification" }, createdAt: { field: "createdAt" } },
    carriers: { id: { field: "id" }, isTest: { field: "isTest" }, recordClassification: { field: "recordClassification" }, createdAt: { field: "createdAt" } },
    shipments: { id: { field: "id" }, requestId: { field: "requestId" }, status: { field: "status" }, updatedAt: { field: "updatedAt" } },
    offers: { id: { field: "id" }, requestId: { field: "requestId" }, isTest: { field: "isTest" }, recordClassification: { field: "recordClassification" }, createdAt: { field: "createdAt" } },
    communications: { id: { field: "id" }, requestId: { field: "requestId" }, isTest: { field: "isTest" }, recordClassification: { field: "recordClassification" }, createdAt: { field: "createdAt" } },
    staff: { id: { field: "id" }, clerkUserId: { field: "clerkUserId" }, email: { field: "email" }, role: { field: "role" }, active: { field: "active" } },
  },
}));
vi.mock("@clerk/express", () => ({ getAuth: () => ({ userId: state.userId || null }) }));
vi.mock("../lib/staffAuth", () => ({
  requireUser: (_req: unknown, res: express.Response) => {
    if (!state.userId) { res.status(401).json({ error: "Sign in required" }); return null; }
    return state.userId;
  },
  requireStaff: async (_req: unknown, res: express.Response) => {
    if (!state.role) { res.status(403).json({ error: "Staff required" }); return null; }
    return { userId: state.userId, staff: { role: state.role } };
  },
}));
vi.mock("@workspace/db", () => ({
  db: {
    select: () => {
      let table: unknown;
      let condition: any;
      const matches = (row: Record<string, unknown>, clause: any): boolean => {
        if (!clause) return true;
        if (clause.kind === "eq") return row[clause.field] === clause.value;
        if (clause.kind === "and") return clause.clauses.every((part: any) => matches(row, part));
        return true;
      };
      const rowsFor = () => {
        const rows = table === state.tables.requests ? state.rows.requests
          : table === state.tables.carriers ? state.rows.carriers
          : table === state.tables.shipments ? state.rows.shipments
          : table === state.tables.offers ? state.rows.offers
          : table === state.tables.communications ? state.rows.communications
          : table === state.tables.staff ? state.rows.staff : [];
        return rows.filter((row) => matches(row, condition));
      };
      const query: any = {
        from: (selected: unknown) => { table = selected; return query; },
        where: (next: any) => { condition = next; return query; },
        orderBy: async () => rowsFor(),
        limit: async () => rowsFor(),
      };
      return query;
    },
    transaction: (fn: any) => fn({ insert: (table: unknown) => insertMock(table) }),
    insert: (table: unknown) => insertMock(table),
  },
  staffUsersTable: state.tables.staff, logisticsListingGrantsTable: {},
  logisticsRequestsTable: state.tables.requests, logisticsCarriersTable: state.tables.carriers,
  logisticsOffersTable: state.tables.offers, logisticsShipmentsTable: state.tables.shipments,
  logisticsCommunicationsTable: state.tables.communications,
}));
vi.mock("drizzle-orm", () => ({
  and: (...clauses: any[]) => ({ kind: "and", clauses: clauses.filter(Boolean) }),
  eq: (column: { field: string }, value: unknown) => ({ kind: "eq", field: column.field, value }),
  desc: (column: unknown) => column,
}));
function insertMock(_table: unknown) {
  return { values: (data: Record<string, unknown>) => {
    state.inserted.push(data);
    const now = new Date();
    const record = { id: state.inserted.length + 40, createdAt: now, updatedAt: now, ...data };
    return { returning: async () => [record] };
  } };
}
vi.mock("../lib/logisticsAutomation", () => ({ ensureLogisticsAutomation: state.ensureAutomation }));
vi.mock("../lib/logisticsWorkflow", () => ({
  LogisticsWorkflowError: class extends Error {
    constructor(public status: number, message: string) { super(message); }
  },
  approveLogisticsOffer: state.approve, reviewLogisticsCarrier: state.review,
  decideLogisticsOffer: state.decide, markLogisticsOfferSent: state.sent,
  saveLogisticsOffer: state.save, updateLogisticsShipment: state.shipment,
}));
import router from "./logistics-operations";
import { LogisticsWorkflowError } from "../lib/logisticsWorkflow";
const app = express(); app.use(express.json());
app.use((req, _res, next) => {
  req.log = { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), trace: vi.fn(), fatal: vi.fn() } as any;
  next();
});
app.use("/api", router);
const version = { expectedUpdatedAt: "2026-10-01T12:00:00.000Z" };
function offer() {
  return { id: 1, requestId: 1, carrierId: 1, carrierCostAmount: 2700, customerPriceAmount: 3000, currency: "USD",
    includedServices: "Transport", validUntil: new Date(Date.now() + 3600000), status: "approved",
    createdByClerkUserId: "owner", approvedByClerkUserId: "owner", approvedAt: new Date(), sentAt: null,
    isTest: false, createdAt: new Date(), updatedAt: new Date() };
}
beforeEach(() => {
  vi.clearAllMocks(); state.inserted.length = 0; state.userId = "owner"; state.role = "";
  state.rows = { requests: [], carriers: [], shipments: [], offers: [], communications: [], staff: [] };
  vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST", "owner");
  state.approve.mockResolvedValue(offer());
});
afterEach(() => vi.unstubAllEnvs());
describe("Logistics HTTP permissions and contracts", () => {
  it("lets the existing founder operate without creating a staff grant", async () => {
    const response = await request(app).get("/api/logistics/operations");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ canApprove: true, requests: [], carriers: [], offers: [] });
    expect((await request(app).post("/api/logistics/offers/1/approve").send(version)).status).toBe(200);
    expect(state.approve).toHaveBeenCalledWith(1, { userId: "owner", isFounder: true }, new Date(version.expectedUpdatedAt));
  });
  it.each(["admin", "operations", "finance", "leader", "assistant"])("never treats %s as founder approval", async role => {
    state.userId = `${role}-user`; state.role = role;
    expect((await request(app).post("/api/logistics/offers/1/approve")).status).toBe(403);
    expect((await request(app).post("/api/logistics/carriers/1/review").send({ status: "approved", note: "Reviewed" })).status).toBe(403);
    expect((await request(app).post("/api/logistics/offers/1/decision").send({ decision: "accept_customer", note: "Confirmed" })).status).toBe(403);
    expect(state.approve).not.toHaveBeenCalled(); expect(state.review).not.toHaveBeenCalled(); expect(state.decide).not.toHaveBeenCalled();
  });
  it("preserves explicit operations staff read access, without approval capability", async () => {
    state.userId = "existing-staff"; state.role = "operations";
    const response = await request(app).get("/api/logistics/operations");
    expect(response.status).toBe(200); expect(response.body.canApprove).toBe(false);
  });
  it("restricts field capture to the current founder/operations gate", async () => {
    state.userId = "field-sales"; state.role = "sales";
    const response = await request(app).post("/api/logistics/field-intake").send({ type: "load" });
    expect(response.status).toBe(403);
  });
  it("forces public request and carrier submissions into manual/test classification", async () => {
    const requestResponse = await request(app).post("/api/logistics/requests").send({
      requesterName: "TEST requester", organization: "TEST organization",
      email: "request@example.invalid", phone: "+1 202-555-0100", origin: "Mersin",
      destination: "Adana", cargoType: "TEST citrus", weightKg: 100, volumeM3: 1,
      transportMode: "road", loadingDate: "2027-01-01", isTest: false,
    });
    expect(requestResponse.status).toBe(201);
    expect(state.inserted[0]).toMatchObject({ isTest: true, recordClassification: "manual" });

    state.inserted.length = 0;
    const carrierResponse = await request(app).post("/api/logistics/carriers").send({
      companyName: "TEST carrier", contactName: "TEST contact", email: "carrier@example.invalid",
      phone: "+1 202-555-0110", serviceRoutes: "Mersin → Adana", transportMode: "road",
      capacity: "24 ton", availability: "weekdays", isTest: false,
    });
    expect(carrierResponse.status).toBe(201);
    expect(state.inserted[0]).toMatchObject({ isTest: true, recordClassification: "manual" });
  });
  it("records an opt-in load under the field worker, without claiming the worker is the customer", async () => {
    const response = await request(app).post("/api/logistics/field-intake").send({
      type: "load",region: "Mersin",requesterName: "TEST contact",organization: "TEST only",
      email: "field@example.invalid",phone: "+900000000001",destination: "TEST destination",cargoType: "TEST citrus",
      weightKg: 24000,volumeM3: 0,transportMode: "road",loadingDate: "2027-01-01",
      notes: "Saha hacim ölçümü yok",contactUseConfirmed: true,
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({recordType:"load",status:"new_request"});
    expect(response.body.referenceCode).toMatch(/^LOAD-2026-/);
    expect(state.inserted[0]).toMatchObject({requesterClerkUserId:null,capturedByClerkUserId:"owner",contactUseConfirmed:true,isTest:true,recordClassification:"manual",volumeM3:0});
    expect(state.ensureAutomation).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({referenceCode:expect.stringMatching(/^LOAD-/)}),{userId:"owner",isFounder:true});
  });
  it("keeps field-found empty vehicles in founder review and rejects missing contact consent", async () => {
    const missingConsent = await request(app).post("/api/logistics/field-intake").send({
      type:"empty_truck",region:"Mardin",targetDestination:"Mersin",companyName:"TEST carrier",contactName:"TEST contact",
      email:"carrier@example.invalid",phone:"+900000000001",transportMode:"road",capacity:"24 ton",availability:"2027-01-02",contactUseConfirmed:false,notes:"TEST operator obtained first-party consent",
    });
    expect(missingConsent.status).toBe(400);expect(state.inserted).toHaveLength(0);
    const response = await request(app).post("/api/logistics/field-intake").send({
      type:"empty_truck",region:"Mardin",targetDestination:"Mersin",companyName:"TEST carrier",contactName:"TEST contact",
      email:"carrier@example.invalid",phone:"+900000000001",transportMode:"road",capacity:"24 ton",availability:"2027-01-02",contactUseConfirmed:true,notes:"TEST operator obtained first-party consent",
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({recordType:"empty_truck",status:"pending"});
    expect(state.inserted[0]).toMatchObject({capturedByClerkUserId:"owner",applicantClerkUserId:null,contactUseConfirmed:true,isTest:true,recordClassification:"manual",status:"pending",serviceRoutes:"Mardin → Mersin"});
  });
  it("accepts a Mersin carrier candidate but requires a nonblank source and permission explanation", async () => {
    const candidate = {
      type:"empty_truck",region:"Mersin",targetDestination:"Adana",companyName:"TEST ONLY carrier",contactName:"TEST ONLY contact",
      email:"carrier@example.invalid",phone:"+900000000001",transportMode:"road",capacity:"24 ton",
      availability:"2027-01-02",contactUseConfirmed:true,notes:"TEST ONLY: first-party phone consent confirmed by operator",
    };
    await request(app).post("/api/logistics/field-intake").send({ ...candidate, notes: " ".repeat(20) }).expect(400);
    expect(state.inserted).toHaveLength(0);
    await request(app).post("/api/logistics/field-intake").send(candidate).expect(201);
    expect(state.inserted[0]).toMatchObject({serviceRoutes:"Mersin → Adana",status:"pending",capturedByClerkUserId:"owner"});
    expect(state.review).not.toHaveBeenCalled();
  });
  it("lists only explicitly verified real records and leaves legacy/manual rows untouched", async () => {
    const now = new Date("2026-12-26T00:00:00.000Z");
    const requestRow = (id: number, referenceCode: string, recordClassification: string, isTest: boolean) => ({
      id, referenceCode, requesterName: "Test Contact", organization: null, email: "test@example.invalid",
      phone: "+1 202-555-0100", origin: "Mersin", destination: "Adana", cargoType: "Citrus",
      weightKg: 100, volumeM3: 1, transportMode: "road", loadingDate: now, notes: null,
      status: "new_request", isTest, recordClassification, createdAt: now, updatedAt: now,
    });
    const carrierRow = (id: number, referenceCode: string, recordClassification: string, isTest: boolean) => ({
      id, referenceCode, companyName: "Test Carrier", contactName: "Test Contact",
      email: "carrier@example.invalid", phone: "+1 202-555-0110", serviceRoutes: "Mersin → Adana",
      transportMode: "road", capacity: "24 ton", availability: "2027-01-01", notes: null,
      status: "approved", isTest, recordClassification, reviewedAt: null, createdAt: now, updatedAt: now,
    });
    state.rows.requests = [
      requestRow(1, "UNKNOWN-1", "unknown", false),
      requestRow(2, "MANUAL-2", "manual", false),
      requestRow(3, "TEST-3", "verified_real", true),
      requestRow(4, "REAL-4", "verified_real", false),
    ];
    state.rows.carriers = [
      carrierRow(1, "UNKNOWN-C", "unknown", false),
      carrierRow(2, "REAL-C", "verified_real", false),
    ];
    state.rows.shipments = [1, 2, 3, 4].map((requestId) => ({
      id: requestId, requestId, referenceCode: `SHIP-${requestId}`, status: "new_request",
      assignedStaffClerkUserId: null, plannedLoadingAt: null, actualLoadingAt: null,
      plannedDeliveryAt: null, actualDeliveryAt: null, internalNote: null,
      createdAt: now, updatedAt: now,
    }));
    state.rows.offers = [1, 4].map((requestId) => ({
      id: requestId, requestId, carrierId: 2, carrierCostAmount: 100, customerPriceAmount: 120,
      currency: "USD", includedServices: "Transport", validUntil: new Date("2027-01-01T00:00:00.000Z"),
      status: "pending_approval", createdByClerkUserId: "owner", approvedByClerkUserId: null,
      approvedAt: null, sentAt: null, isTest: requestId === 1, recordClassification: requestId === 1 ? "unknown" : "verified_real",
      createdAt: now, updatedAt: now,
    }));
    state.rows.communications = [1, 4].map((requestId) => ({
      id: requestId, requestId, channel: "note", direction: "internal", message: "Test note",
      createdByClerkUserId: "owner", isTest: requestId === 1, recordClassification: requestId === 1 ? "unknown" : "verified_real",
      createdAt: now,
    }));
    const beforeCounts = Object.fromEntries(Object.entries(state.rows).map(([key, rows]) => [key, rows.length]));

    const response = await request(app).get("/api/logistics/operations");
    expect(response.status).toBe(200);
    expect(response.body.requests.map((row: { referenceCode: string }) => row.referenceCode)).toEqual(["REAL-4"]);
    expect(response.body.carriers.map((row: { referenceCode: string }) => row.referenceCode)).toEqual(["REAL-C"]);
    expect(response.body.shipments.map((row: { requestId: number }) => row.requestId)).toEqual([4]);
    expect(response.body.offers.map((row: { requestId: number }) => row.requestId)).toEqual([4]);
    expect(response.body.communications.map((row: { requestId: number }) => row.requestId)).toEqual([4]);
    expect(Object.fromEntries(Object.entries(state.rows).map(([key, rows]) => [key, rows.length]))).toEqual(beforeCounts);
  });
  it.each(["admin", "finance", "reviewer", "sales", "media", "leader", "assistant"])(
    "denies %s private logistics reads and coordination mutations", async role => {
      state.userId = `${role}-user`; state.role = role;
      expect((await request(app).get("/api/logistics/operations")).status).toBe(403);
      expect((await request(app).get("/api/logistics/staff")).status).toBe(403);
      expect((await request(app).post("/api/logistics/offers").send({})).status).toBe(403);
      expect((await request(app).patch("/api/logistics/offers/1").send({})).status).toBe(403);
      expect((await request(app).post("/api/logistics/offers/1/mark-sent").send({})).status).toBe(403);
      expect((await request(app).patch("/api/logistics/requests/1/status").send({})).status).toBe(403);
      expect((await request(app).post("/api/logistics/communications").send({})).status).toBe(403);
      expect(state.save).not.toHaveBeenCalled(); expect(state.sent).not.toHaveBeenCalled();
      expect(state.shipment).not.toHaveBeenCalled();
    },
  );
  it("requires sign-in and denies unassigned users", async () => {
    state.userId = "";
    expect((await request(app).get("/api/logistics/operations")).status).toBe(401);
    expect((await request(app).post("/api/logistics/offers/1/approve")).status).toBe(401);
    state.userId = "customer";
    expect((await request(app).get("/api/logistics/operations")).status).toBe(403);
  });
  it("fails closed when the founder allowlist is absent", async () => {
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_TEST", "");
    state.role = "admin";
    expect((await request(app).post("/api/logistics/offers/1/approve")).status).toBe(403);
  });
  it("requires a real dispatch-record body, not merely a clicked button", async () => {
    expect((await request(app).post("/api/logistics/offers/1/mark-sent").send({})).status).toBe(400);
    expect(state.sent).not.toHaveBeenCalled();
    state.sent.mockResolvedValue({ ...offer(), status: "sent", sentAt: new Date() });
    expect((await request(app).post("/api/logistics/offers/1/mark-sent").send({ channel: "email", note: "Manually sent", ...version })).status).toBe(200);
    expect(state.sent).toHaveBeenCalledWith(1, { userId: "owner", isFounder: true }, { channel: "email", note: "Manually sent", expectedUpdatedAt: new Date(version.expectedUpdatedAt) });
  });
  it("returns conflict and storage failures honestly", async () => {
    state.approve.mockRejectedValueOnce(new LogisticsWorkflowError(409, "Already reviewed"));
    expect((await request(app).post("/api/logistics/offers/1/approve").send(version)).status).toBe(409);
    state.approve.mockRejectedValueOnce(new Error("Database unavailable"));
    const response = await request(app).post("/api/logistics/offers/1/approve").send(version);
    expect(response.status).toBe(503);
    expect(response.body.error).not.toContain("Database unavailable");
  });
  it("validates IDs and rejects incomplete load/carrier requests", async () => {
    expect((await request(app).post("/api/logistics/offers/not-an-id/approve")).status).toBe(400);
    expect((await request(app).post("/api/logistics/requests").send({})).status).toBe(400);
    expect((await request(app).post("/api/logistics/carriers").send({})).status).toBe(400);
  });
});
