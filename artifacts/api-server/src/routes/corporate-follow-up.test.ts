import express from "express";
import { PgDialect } from "drizzle-orm/pg-core";
import request from "supertest";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ userId: null as string | null }));
const execute = vi.hoisted(() => vi.fn());
vi.mock("@clerk/express", () => ({ getAuth: () => auth }));
vi.mock("@workspace/db", () => ({ db: { execute }, pool: { options: {} } }));
import { createCorporateFollowUpRouter } from "./corporate-follow-up";
import { followUpSave, isFollowUpDatabase } from "../lib/corporateFollowUpPolicy";
import { corporateFollowUpRepository, nextFollowUpVersion, type FollowUpVersion } from "../lib/corporateFollowUpRepository";
import { reviewPacket } from "../lib/manualGeminiReview";

const base = { scope: "personal", category: "enforcement", title: "TEST dosya", reference: "TEST-01",
  status: "pending", nextStep: "TEST kontrol", assignee: "TEST", risk: "medium", isTest: true } as const;
const id = "5248382f-b62d-4e11-a854-b7849b7ef831";
const save = (data: unknown = base) => followUpSave.parse({ data });
const noticeData = { ...base, scope: "company", category: "corporate", institution: "TEST kurum",
  notice: { source: "uets", addressee: "TEST muhatap", phase: "document_pending",
    email: { receivedAt: "2026-11-22T10:00:00+03:00" } } } as const;

describe("kurucu takip erişimi ve kararlar", () => {
  let current: FollowUpVersion | undefined;
  const repo = {
    continuation: corporateFollowUpRepository.continuation,
    summary: corporateFollowUpRepository.summary,
    list: vi.fn(async (_actor: string) => current ? [current] : []),
    history: vi.fn(async (_actor: string, _id: string) => current ? [current] : []),
    save: vi.fn(async (...args: [Parameters<typeof nextFollowUpVersion>[0], ReturnType<typeof save>]) => {
      current = nextFollowUpVersion(args[0], id, current, { save: args[1] });
      return current;
    }),
    decide: vi.fn(async (actor: string, key: string, decision: Extract<Parameters<typeof nextFollowUpVersion>[3], {decision: unknown}>["decision"]) => {
      current = nextFollowUpVersion(actor, key, current, { decision });
      return current;
    }),
  };
  const ready = vi.fn(() => true);
  const reviews = { run: vi.fn(async () => ({ reviews: [] })) };
  const app = express();
  app.use(express.json());
  app.use("/api", createCorporateFollowUpRouter(repo, ready, reviews));
  const path = "/api/staff/corporate-follow-up";
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
    vi.stubEnv("REPLIT_DEV_DOMAIN", "mmt-test.replit.dev");
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", "test-founder");
    vi.clearAllMocks();
    ready.mockReturnValue(true); auth.userId = "test-founder"; current = undefined;
  });
  afterEach(() => vi.unstubAllEnvs());

  it("returns only the latest owned continuation, without identity, links or raw document fields", async () => {
    const dialect = new PgDialect();
    const display = { version: 3, at: "2026-11-22T10:00:00.000Z", approval: "pending_review",
      status: "pending", noticePhase: "document_pending", evidenceState: "reference_only", nextStep: "TEST kontrol",
      binding: true, isTest: true };
    execute.mockImplementation(async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      const { sql, params } = dialect.sqlToQuery(query);
      expect(sql).toMatch(/where owner_clerk_user_id = \$1 and record_id = \$2::uuid\s+order by version desc limit 1/);
      expect(params[0]).toBe("test-founder");
      return { rows: params[1] === id ? [{ ...display, owner: "TEST-owner", document: "TEST-document",
        evidence: "TEST-link", history: ["TEST-old"] }] : [] };
    });
    const url = `${path}/${id}/continuation`;
    auth.userId = null;
    expect((await request(app).get(url)).status).toBe(401);
    auth.userId = "other";
    expect((await request(app).get(url)).status).toBe(403);
    auth.userId = "test-founder";
    vi.stubEnv("REPLIT_DEPLOYMENT", "1");
    expect((await request(app).get(url)).status).toBe(404);
    vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
    ready.mockReturnValue(false);
    expect((await request(app).get(url)).status).toBe(503);
    ready.mockReturnValue(true);
    expect(execute).not.toHaveBeenCalled();
    const response = await request(app).get(url).query({ owner: "unused" });
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).toEqual(display);
    expect((await request(app).get(`${path}/5248382f-b62d-4e11-a854-b7849b7ef832/continuation`)).status).toBe(404);
    expect(reviews.run).not.toHaveBeenCalled();
  });

  it("returns precisely the latest four fields for the owner and hides other or unknown records", async () => {
    const at = "2026-11-22T10:00:00.000Z";
    const otherId = "5248382f-b62d-4e11-a854-b7849b7ef832";
    const missingId = "5248382f-b62d-4e11-a854-b7849b7ef833";
    const dialect = new PgDialect();
    execute.mockImplementation(async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      const { sql, params } = dialect.sqlToQuery(query);
      expect(sql.replace(/\s+/g, " ").trim()).toBe(
        "select record_id::text as id, version, event->>'approval' as approval, event->>'at' as at " +
        "from public.founder_follow_up_versions where owner_clerk_user_id = $1 and record_id = $2::uuid " +
        "order by version desc limit 1");
      expect(params[0]).toBe("test-founder");
      if (params[1] !== id) return { rows: [] };
      // Deliberately over-wide fixture: the response boundary must still project four keys.
      return { rows: [{ id, version: 2, approval: "rejected", at, actor: "test-founder",
        data: base, note: "TEST private", previous: base, decision: "approved" }] };
    });
    const owned = await request(app).get(`${path}/${id}/summary`).query({ owner: "other" });
    expect(owned.status).toBe(200);
    expect(owned.headers["cache-control"]).toBe("no-store");
    expect(owned.body).toEqual({ id, version: 2, approval: "rejected", at });
    const unowned = await request(app).get(`${path}/${otherId}/summary`);
    const missing = await request(app).get(`${path}/${missingId}/summary`);
    expect(unowned.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(unowned.body).toEqual(missing.body);
    expect(reviews.run).not.toHaveBeenCalled();
  });

  it("projects an internal review candidate, never a queued job, from the latest owned notice", async () => {
    const sqlDialect = new PgDialect();
    execute.mockImplementation(async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      const { sql, params } = sqlDialect.sqlToQuery(query);
      expect(sql).toMatch(/where owner_clerk_user_id = \$1 and record_id = \$2::uuid\s+order by version desc limit 1/);
      expect(params).toEqual(["test-founder", id]);
      return { rows: [{ id, hash: "a".repeat(64), version: 2, at: "2026-11-22T10:00:00.000Z",
        approval: "pending_review", status: "pending", nextStep: "TEST", binding: true, isTest: true,
        noticePhase: "document_pending", evidenceState: "reference_only", hasDeadlineCandidate: false,
        document: "PRIVATE", dueDate: "PRIVATE", owner: "PRIVATE" }] };
    });
    const run = () => request(app).get(`${path}/${id}/continuation`).query({ owner: "other", version: 1 });
    const response = await run();
    expect(response.status).toBe(200);
    expect(response.body.internalReview).toEqual({
      key: expect.stringMatching(/^[0-9a-f-]{36}$/), recordId: id, version: 2, hash: "a".repeat(64),
      scope: "internal", decision: "CIO_REVIEW_REQUIRED", queueState: "NOT_CONNECTED",
      evidence: "reference_only", document: "pending", deadline: "pending", signatureRequired: true, isTest: true,
    });
    expect((await run()).body.internalReview.key).toBe(response.body.internalReview.key);
    expect(JSON.stringify(response.body)).not.toContain("PRIVATE");
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("counts only the latest open records for the verified owner in the read-only summary", async () => {
    const sqlDialect = new PgDialect();
    execute.mockImplementationOnce(async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      const { sql, params } = sqlDialect.sqlToQuery(query);
      expect(sql).toMatch(/select distinct on \(record_id\).*owner_clerk_user_id = \$1\s+order by record_id, version desc/s);
      expect(sql).toContain("is distinct from 'completed'");
      expect(params).toEqual(["test-founder"]);
      return { rows: [{ openRecords: 5, missingOriginal: 2 }] };
    });
    expect(await corporateFollowUpRepository.internalReviewOverview("test-founder"))
      .toEqual({ openRecords: 5, missingOriginal: 2 });
  });

  it("keeps internal queue controls founder-only, same-origin, and safe-off", async () => {
    const status = `${path}/internal-queue/status`;
    const pause = `${path}/internal-queue/pause`;
    const resume = `${path}/internal-queue/resume`;
    auth.userId = null;
    expect((await request(app).get(status)).status).toBe(401);
    auth.userId = "not-the-founder";
    expect((await request(app).post(pause).send({})).status).toBe(403);
    auth.userId = "test-founder";
    expect((await request(app).get(status)).body).toMatchObject({ enabled: false, paused: true, provider_called: false });
    expect((await request(app).post(pause).send({})).status).toBe(403);
    expect((await request(app).post(pause).set("X-MMT-Queue-Control", "1")
      .set("Origin", "https://external.invalid").send({})).status).toBe(403);
    expect((await request(app).post(pause).set("X-MMT-Queue-Control", "1").send({})).body)
      .toEqual({ paused: true, provider_called: false });
    expect((await request(app).post(resume).set("X-MMT-Queue-Control", "1").send({})).status).toBe(503);
    vi.stubEnv("NODE_ENV", "production");
    expect((await request(app).get(status)).status).toBe(404);
  });

  it("blocks summary reads before querying for an unverified session, environment, DB or ID", async () => {
    const route = `${path}/${id}/summary`;
    auth.userId = null;
    expect((await request(app).get(route)).status).toBe(401);
    auth.userId = "other";
    expect((await request(app).get(route)).status).toBe(403);
    auth.userId = "test-founder";
    vi.stubEnv("REPLIT_DEPLOYMENT", "1");
    expect((await request(app).get(route)).status).toBe(404);
    vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
    vi.stubEnv("NODE_ENV", "production");
    expect((await request(app).get(route)).status).toBe(404);
    vi.stubEnv("NODE_ENV", "development");
    ready.mockReturnValue(false);
    expect((await request(app).get(route)).status).toBe(503);
    ready.mockReturnValue(true);
    expect((await request(app).get(`${path}/invalid/summary`)).status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it("does not disclose corrupt or unverifiable summary data", async () => {
    execute.mockResolvedValueOnce({ rows: [{ id, version: 1, approval: "approved", at: null }] });
    execute.mockRejectedValueOnce(new Error("TEST storage detail"));
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await request(app).get(`${path}/${id}/summary`);
      expect(result.status).toBe(503);
      expect(result.body).toEqual({ error: "Takip kayıtlarına ulaşılamadı. İşlem doğrulanmadı." });
    }
  });

  it("keeps notice mail separate from the document and blocks approval before attachment", async () => {
    const created = await request(app).post(path).send({ data: noticeData });
    expect(created.status).toBe(200);
    expect(created.body.data.notice).toEqual(noticeData.notice);
    expect(created.body.approval).toBe("pending_review");
    const decision = { version: 1, hash: created.body.hash, decision: "approved", note: "TEST kontrol" };
    expect((await request(app).post(`${path}/${id}/decision`).send(decision)).status).toBe(409);
    auth.userId = "other";
    expect((await request(app).get(path)).status).toBe(403);
  });

  it("blocks unsigned binding approval, completion and reclassification through the existing API", async () => {
    const document = { name: "test.pdf", sha256: "a".repeat(64), archiveReference: "TEST" };
    const data = { ...noticeData, notice: { ...noticeData.notice, operation: "legally_binding", phase: "action_pending", document } };
    const created = await request(app).post(path).send({ data });
    expect(created.status).toBe(200);
    expect(created.body.data.notice.operation).toBe("legally_binding");
    const decision = { version: created.body.version, hash: created.body.hash, note: "TEST kontrol" };
    expect((await request(app).post(`${path}/${id}/decision`).send({ ...decision, decision: "approved" })).status).toBe(409);
    for (const notice of [{ ...data.notice, phase: "completed" }, { ...data.notice, operation: "internal_follow_up" }, { ...data.notice, operation: undefined }]) {
      expect((await request(app).post(path).send({ id, version: created.body.version, data: { ...data, notice } })).status).toBe(409);
    }
    expect((await request(app).post(`${path}/${id}/decision`).send({ ...decision, decision: "revision_requested" })).status).toBe(200);
  });

  it("lets the founder approve an internal follow-up without an electronic signature", async () => {
    const document = { name: "test.pdf", sha256: "a".repeat(64), archiveReference: "TEST" };
    const created = await request(app).post(path).send({ data: { ...noticeData,
      notice: { ...noticeData.notice, operation: "internal_follow_up", phase: "reviewing", document } } });
    expect(created.status).toBe(200);
    const approved = await request(app).post(`${path}/${id}/decision`).send({
      version: created.body.version, hash: created.body.hash, note: "TEST kontrol", decision: "approved",
    });
    expect(approved.status).toBe(200);
    expect(approved.body.approval).toBe("approved");
  });

  it("rejects invalid dates, storage URLs, and advanced phases without evidence", async () => {
    const document = { name: "test.pdf", sha256: "a".repeat(64), archiveReference: "TEST-ARŞİV" };
    for (const data of [
      { ...noticeData, notice: { ...noticeData.notice, phase: "completed" } },
      { ...noticeData, dueDate: "2026-11-24" },
      { ...noticeData, notice: { ...noticeData.notice, document: { ...document, servedOn: "2026-02-30" } } },
      { ...noticeData, notice: { ...noticeData.notice, document: { ...document, deadlineCandidateOn: "2026-11-24" } } },
      { ...noticeData, notice: { ...noticeData.notice, document: { ...document, archiveReference: "https://example.test/file" } } },
    ]) expect((await request(app).post(path).send({ data })).status).toBe(400);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("ties the CIO decision to the exact nested document version after a JSONB key reorder", () => {
    const document = { name: "test.txt", sha256: "a".repeat(64), archiveReference: "TEST-ARŞİV", servedOn: "2026-11-22",
      deadlineCandidateOn: "2026-11-24", deadlineSource: "document_label" as const };
    const start = nextFollowUpVersion("test-founder", id, undefined, { save: save({
      ...noticeData, notice: { ...noticeData.notice, phase: "reviewing", document },
    }) });
    const decision = { version: start.version, hash: start.hash, decision: "approved", note: "TEST kontrol" } as const;
    const reordered = { ...start, data: { ...start.data, notice: {
      ...start.data.notice!, document: { deadlineSource: document.deadlineSource, servedOn: document.servedOn,
        archiveReference: document.archiveReference, deadlineCandidateOn: document.deadlineCandidateOn, sha256: document.sha256, name: document.name },
    } } };
    expect(nextFollowUpVersion("test-founder", id, reordered, { decision }).approval).toBe("approved");
    reordered.data.notice.document.deadlineCandidateOn = "2026-11-25";
    expect(() => nextFollowUpVersion("test-founder", id, reordered, { decision })).toThrow("içerik bütünlüğü");
  });

  it("rejects unauthenticated and non-founder access before opening storage", async () => {
    auth.userId = null;
    expect((await request(app).get(path)).status).toBe(401);
    auth.userId = "other";
    expect((await request(app).post(path).send({ data: base })).status).toBe(403);
    expect((await request(app).get(`${path}/${id}/history`)).status).toBe(403);
    expect((await request(app).post(`${path}/${id}/decision`).send({})).status).toBe(403);
    expect(ready).not.toHaveBeenCalled();
  });
  it("fails closed for deployment, production, missing founder, cross-site POST, or wrong database", async () => {
    vi.stubEnv("REPLIT_DEPLOYMENT", "");
    expect((await request(app).get(path)).status).toBe(404);
    vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
    vi.stubEnv("NODE_ENV", "production");
    expect((await request(app).get(path)).status).toBe(404);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", undefined);
    expect((await request(app).get(path)).status).toBe(403);
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", "test-founder");
    expect((await request(app).post(path).set("Sec-Fetch-Site", "cross-site").send({ data: base })).status).toBe(403);
    ready.mockReturnValue(false);
    expect((await request(app).post(path).send({ data: base })).status).toBe(503);
    expect(repo.save).not.toHaveBeenCalled();
  });
  it("accepts only the known development target, not host/database overrides", () => {
    expect(isFollowUpDatabase("postgresql://test@helium/heliumdb?sslmode=disable")).toBe(true);
    for (const candidate of [undefined, "postgres://example.test/heliumdb", "postgres://helium/production",
      "postgres://helium/heliumdb?host=example.test", "postgres://helium/heliumdb?dbname=production",
      "postgres://helium:1234/heliumdb"]) expect(isFollowUpDatabase(candidate)).toBe(false);
  });
  it("requires the verified founder and the development database before manual review work", async () => {
    const route = `${path}/gemini-review`;
    const input = { action: "list", target: { kind: "case", id } };
    auth.userId = null;
    expect((await request(app).post(route).send(input)).status).toBe(401);
    auth.userId = "other";
    expect((await request(app).post(route).send(input)).status).toBe(403);
    auth.userId = "test-founder";
    vi.stubEnv("REPLIT_DEPLOYMENT", "1");
    expect((await request(app).post(route).send(input)).status).toBe(404);
    delete process.env.REPLIT_DEPLOYMENT;
    ready.mockReturnValue(false);
    expect((await request(app).post(route).send(input)).status).toBe(503);
    expect(reviews.run).not.toHaveBeenCalled();
    ready.mockReturnValue(true);
    const result = await request(app).post(route).send(input);
    expect(result.status).toBe(200);
    expect(result.headers["cache-control"]).toBe("no-store");
    expect(reviews.run).toHaveBeenCalledWith("test-founder", input);
  });
  it("rejects supplied raw data, an unlinked Gmail target and injected reviewer/approval fields", async () => {
    const route = `${path}/gemini-review`;
    const input = { action: "prepare", target: { kind: "case", id }, reviewId: id, topic: "risk" };
    for (const bad of [{ ...input, summary: "TEST RAW" }, { ...input, reviewer: "gemini" },
      { ...input, target: { kind: "gmail", id: "test-message" } }, { ...input, decision: "approved" },
      { ...input, target: { kind: "task", id: "1" } }]) {
      expect((await request(app).post(route).send(bad)).status).toBe(400);
    }
    expect(reviews.run).not.toHaveBeenCalled();
    expect(reviewPacket("gmail", "risk")).toContain("Genel süreç risklerini");
    expect(reviewPacket("gmail", "risk")).not.toMatch(/TEST RAW|test-message|5248382f/);
  });
  it("rejects unverified amounts, invalid dates, sensitive links and inconsistent compliance", async () => {
    for (const data of [{ ...base, amount: "200" }, { ...base, latestAction: "TEST", latestActionOn: "9999-01-01" },
      { ...base, objectionDeadline: "2026-02-30" }, { ...base, evidence: "https://example.test/file?token=test" },
      { ...base, category: "compliance", compliance: "sgk", complianceStatus: "pending" },
      { ...base, scope: "company", category: "compliance", compliance: "mersis", complianceStatus: "evidence_recorded" },
      { ...base, attachment: "bank" }, { ...base, approval: "approved" }]) {
      expect((await request(app).post(path).send({ data })).status).toBe(400);
    }
    expect(repo.save).not.toHaveBeenCalled();
  });
  it("binds decisions to exact versions and resets a changed record to pending", async () => {
    const created = await request(app).post(path).send({ data: base });
    expect(created.status).toBe(200);
    expect(created.body.approval).toBe("pending_review");
    const decision = { version: 1, hash: created.body.hash, decision: "approved", note: "TEST gerekçesi" };
    expect((await request(app).post(`${path}/${id}/decision`).send({ ...decision, hash: "f".repeat(64) })).status).toBe(409);
    // Simulate PostgreSQL jsonb's change to key order.
    current!.data = Object.fromEntries(Object.entries(current!.data).reverse()) as FollowUpVersion["data"];
    const approved = await request(app).post(`${path}/${id}/decision`).send(decision);
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ actor: "test-founder", previousApproval: "pending_review", approval: "approved", version: 2 });
    expect((await request(app).post(`${path}/${id}/decision`).send(decision)).status).toBe(409);
    const updated = await request(app).post(path).send({ id, version: 2, data: { ...base, title: "TEST düzeltme" } });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ actor: "test-founder", previousApproval: "approved", previous: { title: base.title }, data: { title: "TEST düzeltme" }, approval: "pending_review", version: 3 });
    const history = await request(app).get(`${path}/${id}/history`);
    expect(history.header["cache-control"]).toBe("no-store");
    expect(repo.history).toHaveBeenCalledWith("test-founder", id);
  });
});
