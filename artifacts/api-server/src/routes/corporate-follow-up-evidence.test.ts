import express from "express";
import request from "supertest";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  userId: "test-founder", execute: vi.fn(), transaction: vi.fn(),
  pool: { options: { connectionString: "postgresql://helium/heliumdb" } },
}));
vi.mock("@clerk/express", () => ({ getAuth: () => ({ userId: fake.userId }) }));
vi.mock("@workspace/db", () => ({ db: fake, pool: fake.pool }));
import { createCorporateFollowUpRouter } from "./corporate-follow-up";
import { followUpSave } from "../lib/corporateFollowUpPolicy";
import { corporateFollowUpRepository, type FollowUpVersion } from "../lib/corporateFollowUpRepository";

const path = "/api/staff/corporate-follow-up";
const dialect = new PgDialect();
const data = {
  scope: "personal", category: "enforcement", title: "TEST", reference: "TEST-ONLY",
  status: "pending", nextStep: "TEST kanıtı kontrol et", assignee: "TEST kurucu", risk: "high", isTest: true,
  creditor: "TEST alacaklı", debtor: "TEST borçlu", amount: "100", verifiedOn: "2026-11-20",
  dueDate: "2026-12-01", evidenceName: "TEST.txt", evidenceReference: "TEST-ARCHIVE",
  evidenceSha256: "a".repeat(64), missingInformation: "TEST süre adayı doğrulanmadı",
} as const;
let source: FollowUpVersion | undefined;
let taskCount = 0;
let eventCount = 0;
const keys = new Set<string>();
const queries: { sql: string; params: unknown[] }[] = [];
const app = express();
app.use(express.json());
app.use("/api", createCorporateFollowUpRouter(corporateFollowUpRepository, () => true));

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
  vi.stubEnv("REPLIT_DEV_DOMAIN", "mmt-test.replit.dev");
  vi.stubEnv("RENDER", undefined);
  vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", "test-founder");
  vi.stubEnv("MMT_INTERNAL_REVIEW_QUEUE_ENABLED", "true");
  vi.stubEnv("MMT_INTERNAL_REVIEW_WORKER_ENABLED", undefined);
  vi.stubEnv("PILOT_MODE", "true");
  vi.stubEnv("VERIFIED_PILOT", "true");
  fake.userId = "test-founder"; source = undefined; taskCount = 0; eventCount = 0;
  keys.clear(); queries.length = 0; vi.clearAllMocks();
  fake.transaction.mockImplementation(async (fn: (tx: typeof fake) => unknown) => fn(fake));
  fake.execute.mockImplementation(async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
    const q = dialect.sqlToQuery(query);
    queries.push(q);
    if (q.sql.includes("as ready")) return { rows: [{ ready: true }] };
    if (q.sql.includes("select event from public.founder_follow_up_versions")) {
      return { rows: source ? [{ event: source }] : [] };
    }
    if (q.sql.includes("insert into public.founder_follow_up_versions")) {
      source = JSON.parse(q.params[3] as string);
    }
    if (q.sql.includes("with inserted as")) {
      const key = q.params[0] as string;
      if (!keys.has(key)) { keys.add(key); taskCount++; eventCount++; }
    }
    return { rows: [] };
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("belge referansı ve tek kurucu iç incelemesi — sentetik DB", () => {
  it("saves proof metadata and re-requests the same version without a duplicate task/event", async () => {
    const saved = await request(app).post(path).send({ data }).expect(200);
    expect(saved.body.data).toMatchObject(data);
    const url = `${path}/${saved.body.id}/internal-review`;
    const body = { version: saved.body.version, hash: saved.body.hash };
    await request(app).post(url).send(body).expect(204);
    await request(app).post(url).send(body).expect(204);
    expect(taskCount).toBe(1); expect(eventCount).toBe(1);
    const insert = queries.find(q => q.sql.includes("with inserted as"))!;
    expect(insert.sql).toContain("on conflict (task_id) do nothing");
    const context = JSON.parse(insert.params[1] as string);
    expect(context).toMatchObject({ owner: "test-founder", content_hash: body.hash, record_version: 1, provider_called: false });
    expect(JSON.stringify(context)).not.toContain(data.evidenceReference);
    expect(JSON.stringify(context)).not.toContain(data.evidenceSha256);
    expect(queries.filter(q => q.sql.includes("select event from public.founder_follow_up_versions"))
      .every(q => q.sql.includes("owner_clerk_user_id =") && q.sql.includes("record_id ="))).toBe(true);
  });
  it("rejects another session, missing session, unowned record, stale version/hash and supplied owner", async () => {
    const saved = await request(app).post(path).send({ data }).expect(200);
    const url = `${path}/${saved.body.id}/internal-review`;
    const body = { version: saved.body.version, hash: saved.body.hash };
    fake.userId = "other-user";
    await request(app).post(url).send(body).expect(403);
    fake.userId = "";
    await request(app).post(url).send(body).expect(401);
    fake.userId = "test-founder";
    await request(app).post(url).send({ ...body, owner: "other" }).expect(400);
    await request(app).post(url).send({ ...body, version: 9 }).expect(409);
    await request(app).post(url).send({ ...body, hash: "b".repeat(64) }).expect(409);
    source = undefined;
    await request(app).post(url).send(body).expect(404);
    expect(taskCount).toBe(1); expect(eventCount).toBe(1);
  });
  it("fails closed with queue disabled or in deployment, without inserting a task", async () => {
    vi.stubEnv("MMT_INTERNAL_REVIEW_QUEUE_ENABLED", "false");
    const saved = await request(app).post(path).send({ data }).expect(200);
    const url = `${path}/${saved.body.id}/internal-review`;
    await request(app).post(url).send({ version: saved.body.version, hash: saved.body.hash }).expect(503);
    expect(taskCount).toBe(0);
    vi.stubEnv("REPLIT_DEPLOYMENT", "1");
    await request(app).post(url).send({ version: 1, hash: "a".repeat(64) }).expect(404);
    expect(taskCount).toBe(0);
  });
  it("rejects an incomplete fingerprint, secret-bearing reference, invalid hash and amount without date", () => {
    expect(followUpSave.safeParse({ data }).success).toBe(true);
    for (const change of [
      { evidenceName: "" }, { evidenceReference: "" }, { evidenceReference: "https://invalid.test/private?token=TEST" },
      { evidenceSha256: "not-a-hash" }, { verifiedOn: "" },
    ]) expect(followUpSave.safeParse({ data: { ...data, ...change } }).success).toBe(false);
  });
});
