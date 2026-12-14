import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { sql } from "drizzle-orm";
import { afterAll, expect, it, vi } from "vitest";

type Db = typeof import("@workspace/db").db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
const fixture = vi.hoisted(() => ({ tx: null as Tx | null, actor: null as string | null }));
vi.mock("@clerk/express", () => ({ getAuth: () => ({ userId: fixture.actor }) }));
vi.mock("@workspace/db", async importOriginal => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  const current = () => {
    if (!fixture.tx) throw new Error("ROLLBACK_FIXTURE_TRANSACTION_REQUIRED");
    return fixture.tx;
  };
  // ALL repository calls, including nested transaction requests, must stay on
  // the one real outer transaction. Never let save() open an independent client.
  return { ...actual, db: new Proxy(actual.db, {
    get(target, key) {
      if (key === "transaction") return async (callback: (tx: Tx) => unknown) => callback(current());
      if (key === "execute") return (query: Parameters<Tx["execute"]>[0]) => current().execute(query);
      return Reflect.get(target, key);
    },
  }) };
});

import { createCorporateFollowUpRouter } from "../routes/corporate-follow-up";
import { isFollowUpDatabase } from "./corporateFollowUpPolicy";
import { enqueueOfficialReview, reviewSource, verifyOfficialQueueSchema } from "./officialReviewQueue";
import { officialReviewIntent, matchesCurrentOfficialReview } from "./officialReviewIntent";
import type { FollowUpVersion } from "./corporateFollowUpRepository";

const actual = await vi.importActual<typeof import("@workspace/db")>("@workspace/db");
afterAll(async () => { vi.unstubAllEnvs(); await actual.pool.end(); });

it.skipIf(process.env.MMT_OFFICIAL_ROLLBACK_VERIFY !== "1")(
  "checks one synthetic API-to-heliumdb record and rolls back every write; never runs a worker",
  async () => {
    if (!isFollowUpDatabase(actual.pool.options.connectionString) ||
      process.env.REPLIT_DEPLOYMENT !== undefined || process.env.RENDER !== undefined) {
      throw new Error("STOP: verified development database required; no writes attempted");
    }
    const owner = `TEST-ROLLBACK-${randomUUID()}`;
    // These are isolated test-process substitutions, NOT Replit configuration.
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("REPLIT_DEV_DOMAIN", "mmt-test.replit.dev");
    vi.stubEnv("MMT_FOUNDER_REVIEWER_CLERK_USER_ID_DEVELOPMENT", owner);
    vi.stubEnv("PILOT_MODE", "true");
    vi.stubEnv("VERIFIED_PILOT", "true");
    vi.stubEnv("MMT_INTERNAL_REVIEW_QUEUE_ENABLED", "true");
    vi.stubEnv("MMT_INTERNAL_REVIEW_WORKER_ENABLED", "false");
    fixture.actor = owner;
    const app = express();
    app.use(express.json());
    app.use("/api", createCorporateFollowUpRouter());
    const path = "/api/staff/corporate-follow-up";
    const rollback = new Error("INTENTIONAL_SYNTHETIC_ROLLBACK");
    let rollbackObserved = false;
    let failure = false;
    try {
      await actual.db.transaction(async tx => {
        fixture.tx = tx;
        await tx.execute(sql`set local statement_timeout = '5s'`);
        await tx.execute(sql`set local lock_timeout = '2s'`);
        await tx.execute(sql`set local idle_in_transaction_session_timeout = '20s'`);
        await verifyOfficialQueueSchema(tx);
        // Refuse user triggers/rules that might introduce nontransactional side effects.
        const safety = await tx.execute<{ safe: boolean }>(sql`select
          current_database() = 'heliumdb' and not exists (
            select 1 from pg_catalog.pg_trigger where not tgisinternal and tgrelid in (
              to_regclass('public.founder_follow_up_versions'), to_regclass('public.ai_tasks'),
              to_regclass('public.ai_task_events')))
          and not exists (select 1 from pg_catalog.pg_rewrite where rulename <> '_RETURN'
            and ev_class in (to_regclass('public.founder_follow_up_versions'),
              to_regclass('public.ai_tasks'), to_regclass('public.ai_task_events'))) as safe`);
        if (safety.rows[0]?.safe !== true) throw new Error("UNSAFE_FIXTURE_TARGET");
        const data = { scope: "company", category: "corporate", title: "TEST ROLLBACK",
          reference: "TEST-ONLY", institution: "TEST", status: "pending", nextStep: "TEST CIO review",
          assignee: "TEST", risk: "medium", isTest: true,
          notice: { source: "uets", addressee: "TEST", phase: "document_pending" } };
        const created = await request(app).post(path).send({ data });
        expect(created.status).toBe(200);
        const first = created.body as FollowUpVersion;
        expect(first.version).toBe(1);
        expect(first.hash).toMatch(/^[a-f0-9]{64}$/);
        const intent = officialReviewIntent(owner, reviewSource(first))!;
        expect(intent).toBeDefined();
        // Same real enqueue function, same persisted version: only one task/event.
        await enqueueOfficialReview(tx, owner, first);
        await enqueueOfficialReview(tx, owner, first);
        const counts = async () => (await tx.execute<{ tasks: number; events: number }>(sql`select
          (select count(*)::int from public.ai_tasks where context->>'owner' = ${owner}) as tasks,
          (select count(*)::int from public.ai_task_events e join public.ai_tasks t on t.task_id = e.task_id
            where t.context->>'owner' = ${owner}) as events`)).rows[0];
        expect(await counts()).toEqual({ tasks: 1, events: 1 });
        const task = await tx.execute<{ context: Record<string, unknown>; event_type: string }>(sql`
          select t.context, e.event_type from public.ai_tasks t join public.ai_task_events e on e.task_id = t.task_id
          where t.task_id = ${intent.key}::uuid and t.context->>'owner' = ${owner}`);
        expect(task.rows[0]).toMatchObject({ event_type: "CIO_REVIEW_REQUIRED",
          context: { owner, source_record_id: first.id, record_version: 1, content_hash: first.hash,
            idempotency_key: intent.key, provider_called: false } });
        const continuation = await request(app).get(`${path}/${first.id}/continuation`);
        expect(continuation.status).toBe(200);
        expect(continuation.body.internalReview).toMatchObject({ key: intent.key, queueState: "QUEUED" });
        await expect(enqueueOfficialReview(tx, "TEST-WRONG-OWNER", first)).rejects.toThrow("QUEUE_SOURCE_UNVERIFIED");
        await expect(enqueueOfficialReview(tx, owner, { ...first, hash: "0".repeat(64) }))
          .rejects.toThrow("QUEUE_SOURCE_UNVERIFIED");
        fixture.actor = "TEST-WRONG-OWNER";
        expect((await request(app).get(`${path}/${first.id}/continuation`)).status).toBe(403);
        fixture.actor = owner;
        const changed = await request(app).post(path).send({
          id: first.id, version: first.version, data: { ...data, nextStep: "TEST version 2" },
        });
        expect(changed.status).toBe(200);
        const latest = changed.body as FollowUpVersion;
        expect(latest.version).toBe(2);
        expect(matchesCurrentOfficialReview(owner, reviewSource(latest), {
          key: intent.key, recordId: first.id, version: first.version, hash: first.hash,
        })).toBe(false);
        await enqueueOfficialReview(tx, owner, first);
        expect(await counts()).toEqual({ tasks: 2, events: 2 });
        const stopped = await request(app).post(`${path}/internal-queue/pause`)
          .set("X-MMT-Queue-Control", "1").send({});
        expect(stopped.body).toEqual({ paused: true, provider_called: false });
        expect((await request(app).post(`${path}/internal-queue/resume`)
          .set("X-MMT-Queue-Control", "1").send({})).status).toBe(503);
        const state = await request(app).get(`${path}/internal-queue/status`);
        expect(state.body).toMatchObject({ available: true, paused: true, enabled: false,
          running: false, queued: 2, reviewReady: 0, provider_called: false });
        // Always throw. There is no successful return/COMMIT path for fixture writes.
        throw rollback;
      });
    } catch (error) {
      rollbackObserved = error === rollback;
      failure = !rollbackObserved;
    } finally { fixture.tx = null; fixture.actor = null; }
    // Only the random test owner is queried, never existing company/case contents.
    const remaining = await actual.db.execute<{ records: number; tasks: number; events: number }>(sql`select
      (select count(*)::int from public.founder_follow_up_versions where owner_clerk_user_id = ${owner}) as records,
      (select count(*)::int from public.ai_tasks where context->>'owner' = ${owner}) as tasks,
      (select count(*)::int from public.ai_task_events e join public.ai_tasks t on t.task_id = e.task_id
        where t.context->>'owner' = ${owner}) as events`);
    expect(remaining.rows[0]).toEqual({ records: 0, tasks: 0, events: 0 });
    if (failure || !rollbackObserved) throw new Error("Rollback verification did not pass; no unsafe retry attempted");
    console.info("PASS: synthetic API/DB rollback; owner/hash/dedupe/events/stale-reference/stop checked; residual rows 0/0/0; worker disabled");
  }, 30_000,
);
