import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { writeFileSync } from "node:fs";

const fake = vi.hoisted(() => ({ execute: vi.fn(), transaction: vi.fn(),
  pool: { options: { connectionString: "postgresql://helium/heliumdb" } } }));
vi.mock("@workspace/db", () => ({ db: fake, pool: fake.pool }));
import { enqueueOfficialReview, officialQueueGate, officialReviewQueueState, officialReviewWorkerStatus,
  pauseOfficialReviewWorker, resumeOfficialReviewWorker, followUpContentHash, reviewSource } from "./officialReviewQueue";
import { corporateFollowUpRepository, nextFollowUpVersion } from "./corporateFollowUpRepository";
import { followUpSave } from "./corporateFollowUpPolicy";
import { officialReviewIntent } from "./officialReviewIntent";

const dialect = new PgDialect();
const id = "5248382f-b62d-4e11-a854-b7849b7ef831";
const input = followUpSave.parse({ data: { scope: "personal", category: "enforcement",
  title: "TEST", reference: "TEST", status: "pending", nextStep: "TEST", assignee: "TEST",
  risk: "medium", isTest: true } });
const event = () => nextFollowUpVersion("test-founder", id, undefined, { save: input });
type Query = Parameters<PgDialect["sqlToQuery"]>[0];
const calls: { sql: string; params: unknown[] }[] = [];
const syntaxPlans = new Set<string>();
let schemaReady = true;
let latest = event();
let tasks: { task_id: string; attempt_count: number; context: Record<string, unknown> }[] = [];
let readFault: string | undefined;

function task(attempt = 1) {
  const intent = officialReviewIntent("test-founder", reviewSource(latest))!;
  return { task_id: intent.key, attempt_count: attempt,
    context: { owner: "test-founder", source_record_id: id, record_version: latest.version,
      content_hash: latest.hash, idempotency_key: intent.key, scope: "internal",
      decision: "CIO_REVIEW_REQUIRED", provider_called: false } };
}
async function drain() { await vi.advanceTimersByTimeAsync(0); }
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
  vi.stubEnv("REPLIT_DEV_DOMAIN", "mmt-test.replit.dev");
  vi.stubEnv("RENDER", undefined);
  vi.stubEnv("PILOT_MODE", "true");
  vi.stubEnv("VERIFIED_PILOT", "true");
  vi.stubEnv("MMT_INTERNAL_REVIEW_QUEUE_ENABLED", "true");
  vi.stubEnv("MMT_INTERNAL_REVIEW_WORKER_ENABLED", "true");
  vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", "test-founder");
  fake.pool.options.connectionString = "postgresql://helium/heliumdb";
  calls.length = 0; schemaReady = true; latest = event(); tasks = []; readFault = undefined;
  fake.transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(fake));
  fake.execute.mockImplementation(async (query: Query) => {
    const q = dialect.sqlToQuery(query); calls.push(q);
    if (/^\s*(with|select|insert|update)\b/i.test(q.sql)) syntaxPlans.add(q.sql);
    if (q.sql.includes("with expected(")) return { rows: [{ ready: schemaReady }] };
    if (q.sql.includes("pg_try_advisory_xact_lock")) return { rows: [{ locked: true }] };
    if (q.sql.includes("with next as")) return { rows: tasks.splice(0, 1) };
    if (q.sql.includes("select event, version")) {
      if (readFault) { const code = readFault; readFault = undefined; throw Object.assign(Error("synthetic"), { code }); }
      return { rows: [{ event: latest, version: latest.version }] };
    }
    return { rows: [] };
  });
});
afterEach(() => { pauseOfficialReviewWorker(); vi.unstubAllEnvs(); vi.useRealTimers(); });
// SQL text only, no parameter values or app data. Optional PostgreSQL PREPARE
// validation can type-check these statements without ever executing their DML.
afterAll(() => writeFileSync("/tmp/mmt-official-queue-sql-plans.json", JSON.stringify([...syntaxPlans])));

describe("development-only official queue integration (synthetic SQL, no database)", () => {
  it.each(["MMT_INTERNAL_REVIEW_QUEUE_ENABLED", "PILOT_MODE", "VERIFIED_PILOT"])(
    "does no SQL without explicit %s opt-in", async key => {
      vi.stubEnv(key, undefined);
      await enqueueOfficialReview(fake as never, "test-founder", latest);
      expect(officialQueueGate()).toBe(false);
      expect(fake.execute).not.toHaveBeenCalled();
      expect(resumeOfficialReviewWorker()).toBe(false);
    });
  it("refuses deployment, Render, wrong target and missing worker flag", () => {
    vi.stubEnv("RENDER", "true"); expect(officialQueueGate()).toBe(false);
    vi.stubEnv("RENDER", undefined);
    vi.stubEnv("REPLIT_DEPLOYMENT", "1"); expect(officialQueueGate()).toBe(false);
    vi.stubEnv("REPLIT_DEPLOYMENT", undefined);
    vi.stubEnv("NODE_ENV", "production"); expect(officialQueueGate()).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    fake.pool.options.connectionString = "postgresql://neon.example/neondb";
    expect(officialQueueGate()).toBe(false);
    fake.pool.options.connectionString = "postgresql://helium/heliumdb";
    vi.stubEnv("MMT_INTERNAL_REVIEW_WORKER_ENABLED", undefined);
    expect(resumeOfficialReviewWorker()).toBe(false);
  });
  it("enqueues only the stable owner/version/hash reference with atomic dedupe event", async () => {
    await enqueueOfficialReview(fake as never, "test-founder", latest);
    await enqueueOfficialReview(fake as never, "test-founder", latest);
    const inserts = calls.filter(q => q.sql.includes("with inserted as"));
    expect(inserts).toHaveLength(2);
    expect(inserts[0].params[0]).toBe(inserts[1].params[0]);
    expect(inserts[0].sql).toContain("on conflict (task_id) do nothing");
    expect(inserts[0].sql).toContain("from inserted");
    const ctx = JSON.parse(inserts[0].params[1] as string);
    expect(ctx).toMatchObject({ owner: "test-founder", source_record_id: id, record_version: 1,
      content_hash: followUpContentHash(latest.data), decision: "CIO_REVIEW_REQUIRED", provider_called: false });
    expect(ctx.evidence).toMatchObject({ document: "not_applicable", deadline: "pending" });
    expect(ctx).not.toHaveProperty("prompt");
    expect(ctx).not.toHaveProperty("data");
  });
  it("saves the source and its review reference inside the same owner-locked transaction", async () => {
    await corporateFollowUpRepository.save("test-founder", input);
    expect(fake.transaction).toHaveBeenCalledTimes(1);
    const sourceIndex = calls.findIndex(q => q.sql.includes("insert into public.founder_follow_up_versions"));
    const taskIndex = calls.findIndex(q => q.sql.includes("with inserted as"));
    expect(sourceIndex).toBeGreaterThan(-1);
    expect(taskIndex).toBeGreaterThan(sourceIndex);
    expect(calls[0].params).toContain("founder-follow-up:test-founder");
  });
  it("rejects hash tampering, wrong owner and unverified schema without an insert", async () => {
    await expect(enqueueOfficialReview(fake as never, "other", latest)).rejects.toThrow();
    await expect(enqueueOfficialReview(fake as never, "test-founder", { ...latest, hash: "a".repeat(64) })).rejects.toThrow();
    schemaReady = false;
    await expect(enqueueOfficialReview(fake as never, "test-founder", latest)).rejects.toThrow("QUEUE_SCHEMA_UNVERIFIED");
    expect(calls.some(q => q.sql.includes("insert into public.ai_tasks"))).toBe(false);
  });
  it("never starts at import or GET; disabled status returns no row payload", async () => {
    vi.stubEnv("MMT_INTERNAL_REVIEW_QUEUE_ENABLED", undefined);
    expect(await officialReviewWorkerStatus("test-founder")).toMatchObject({ paused: true, enabled: false });
    expect(await officialReviewQueueState("test-founder", { key: id, version: 1, hash: latest.hash })).toBeUndefined();
    expect(fake.transaction).not.toHaveBeenCalled();
    expect(fake.execute).not.toHaveBeenCalled();
  });
  it("creates only an internal reminder, under the same owner lock as save, with an attempt fence", async () => {
    tasks = [task()];
    expect(resumeOfficialReviewWorker()).toBe(true);
    await drain();
    const finish = calls.find(q => q.sql.includes("with finished as"));
    expect(finish?.params).toContain("COMPLETED");
    expect(finish?.params).toContain("INTERNAL_REVIEW_READY");
    expect(finish?.sql).toContain("attempt_count =");
    expect(calls.find(q => q.sql.includes("hashtextextended"))?.params).toContain("founder-follow-up:test-founder");
    expect(finish?.params.some(p => typeof p === "string" && p.includes('"provider_called":false'))).toBe(true);
  });
  it.each(["version", "hash", "owner", "decision"])("rejects a stale or tampered %s before completing", async field => {
    const queued = task();
    if (field === "version") latest = { ...latest, version: 2 };
    if (field === "hash") latest = { ...latest, hash: "b".repeat(64) };
    if (field === "owner") queued.context.owner = "someone-else";
    if (field === "decision") queued.context.decision = "APPROVED";
    tasks = [queued]; resumeOfficialReviewWorker(); await drain();
    const finish = calls.find(q => q.sql.includes("with finished as"));
    expect(finish?.params).toContain("STALE_SOURCE");
    expect(finish?.params).not.toContain("COMPLETED");
  });
  it("persists bounded retry and backoff, and stops retrying after three claims", async () => {
    tasks = [task(3)]; readFault = "40P01";
    resumeOfficialReviewWorker(); await drain();
    expect(calls.some(q => q.sql.includes("rollback to savepoint"))).toBe(true);
    expect(calls.find(q => q.sql.includes("with finished as"))?.params).toContain("RETRY_EXHAUSTED");
    expect(calls.find(q => q.sql.includes("with next as"))?.sql).toContain("make_interval");
  });
  it("records RETRY_PENDING only for a known rolled-back transient failure", async () => {
    tasks = [task(1)]; readFault = "55P03";
    resumeOfficialReviewWorker(); await drain();
    const finish = calls.find(q => q.sql.includes("with finished as"));
    expect(finish?.params).toContain("QUEUED");
    expect(finish?.params).toContain("RETRY_PENDING");
  });
  it("pauses on an ambiguous connection failure, and never claims after CIO pause", async () => {
    tasks = [task()]; readFault = "08006";
    resumeOfficialReviewWorker(); await drain();
    expect(await officialReviewWorkerStatus("test-founder")).toMatchObject({ paused: true, lastError: "QUEUE_UNAVAILABLE" });
    const transactions = fake.transaction.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fake.transaction).toHaveBeenCalledTimes(transactions);
    expect(calls.find(q => q.sql.includes("with stale as"))?.sql).toContain("'UNKNOWN_OUTCOME'");
    expect(calls.find(q => q.sql.includes("with next as"))?.sql).toContain("status = 'QUEUED'");
  });
});
