import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import { isFollowUpDatabase } from "./corporateFollowUpPolicy";
import { requireVerifiedPilot } from "./sharedWorkspace/pilotRepository";
import { deskHash } from "./communicationDeskPolicy";
import { officialReviewIntent, matchesCurrentOfficialReview } from "./officialReviewIntent";
import type { FollowUpVersion } from "./corporateFollowUpRepository";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const REVIEW_SOURCE = "founder-follow-up";
const LANE = sql`assigned_agent = 'mmt-internal' and source = 'founder-follow-up'
  and task_type = 'official_review_v1'`;
const transient = new Set(["40001", "40P01", "55P03"]);
let paused = true;
let timer: ReturnType<typeof setInterval> | undefined;
let running = false;
let epoch = 0;
let lastRun: string | null = null;
let lastError: "QUEUE_UNAVAILABLE" | null = null;

export function officialQueueGate(worker = false): boolean {
  if (process.env.NODE_ENV !== "development" || process.env.REPLIT_DEPLOYMENT !== undefined ||
    process.env.RENDER !== undefined || process.env.MMT_INTERNAL_REVIEW_QUEUE_ENABLED !== "true" ||
    !isFollowUpDatabase(pool.options.connectionString) ||
    !process.env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID?.trim() ||
    (worker && process.env.MMT_INTERNAL_REVIEW_WORKER_ENABLED !== "true")) return false;
  try { requireVerifiedPilot(); return true; } catch { return false; }
}

// Shared canonical hash: matches the existing persisted follow-up event hash.
export function followUpContentHash(data: unknown): string {
  function canonical(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(canonical);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, child]) => [key, canonical(child)]));
  }
  return deskHash(canonical(data));
}

export function reviewSource(event: FollowUpVersion) {
  return { id: event.id, version: event.version, hash: event.hash, status: event.data.status,
    noticePhase: event.data.notice ? (event.data.notice.document ? event.data.notice.phase : "document_pending") : null,
    evidenceState: event.data.notice?.document ? "document_recorded" : event.data.notice?.email ||
      event.data.evidence || event.data.evidenceName || event.data.evidenceReference ? "reference_only" : "missing",
    hasDeadlineCandidate: Boolean(event.data.notice ? event.data.notice.document?.deadlineCandidateOn
      : event.data.dueDate || event.data.objectionDeadline),
    binding: event.data.notice?.operation === "legally_binding", isTest: event.data.isTest };
}

/** Metadata only. Do not treat a URL, table name or a saved note as schema proof. */
export async function verifyOfficialQueueSchema(tx: Tx): Promise<void> {
  const result = await tx.execute<{ ready: boolean }>(sql`
    with expected(table_name, column_name, udt_name) as (values
      ('founder_follow_up_versions','owner_clerk_user_id','text'),
      ('founder_follow_up_versions','record_id','uuid'), ('founder_follow_up_versions','version','int4'),
      ('founder_follow_up_versions','event','jsonb'),
      ('ai_tasks','task_id','uuid'), ('ai_tasks','source','text'), ('ai_tasks','assigned_agent','text'),
      ('ai_tasks','task_type','text'), ('ai_tasks','prompt','text'), ('ai_tasks','context','jsonb'),
      ('ai_tasks','status','text'), ('ai_tasks','result','text'), ('ai_tasks','error_code','text'),
      ('ai_tasks','attempt_count','int4'), ('ai_tasks','created_at','timestamptz'),
      ('ai_tasks','updated_at','timestamptz'), ('ai_tasks','started_at','timestamptz'),
      ('ai_tasks','completed_at','timestamptz'), ('ai_task_events','event_id','uuid'),
      ('ai_task_events','task_id','uuid'), ('ai_task_events','actor','text'),
      ('ai_task_events','event_type','text'), ('ai_task_events','details','jsonb'),
      ('ai_task_events','created_at','timestamptz')
    )
    select current_database() = 'heliumdb'
      and not exists (select 1 from expected e where not exists (
        select 1 from information_schema.columns c where c.table_schema = 'public'
          and c.table_name = e.table_name and c.column_name = e.column_name and c.udt_name = e.udt_name
          and (e.column_name in ('result','error_code','started_at','completed_at') or c.is_nullable = 'NO')))
      and exists (select 1 from pg_catalog.pg_constraint where conrelid = to_regclass('public.ai_tasks')
        and contype = 'p' and pg_get_constraintdef(oid) = 'PRIMARY KEY (task_id)')
      and exists (select 1 from pg_catalog.pg_constraint where conrelid = to_regclass('public.ai_task_events')
        and contype = 'p' and pg_get_constraintdef(oid) = 'PRIMARY KEY (event_id)')
      and exists (select 1 from pg_catalog.pg_constraint where conrelid = to_regclass('public.ai_task_events')
        and confrelid = to_regclass('public.ai_tasks') and contype = 'f'
        and pg_get_constraintdef(oid) like 'FOREIGN KEY (task_id) REFERENCES ai_tasks(task_id)%')
      and exists (select 1 from pg_catalog.pg_constraint where conrelid = to_regclass('public.founder_follow_up_versions')
        and contype = 'p' and pg_get_constraintdef(oid) = 'PRIMARY KEY (owner_clerk_user_id, record_id, version)')
      and exists (select 1 from pg_catalog.pg_constraint where conrelid = to_regclass('public.ai_tasks')
        and contype = 'c' and pg_get_constraintdef(oid) like '%QUEUED%'
        and pg_get_constraintdef(oid) like '%PROCESSING%' and pg_get_constraintdef(oid) like '%COMPLETED%'
        and pg_get_constraintdef(oid) like '%FAILED%')
      as ready`);
  if (result.rows[0]?.ready !== true) throw new Error("QUEUE_SCHEMA_UNVERIFIED");
}

/** Called only inside the owner-locked save transaction, never by a GET. */
export async function enqueueOfficialReview(tx: Tx, owner: string, event: FollowUpVersion) {
  if (!officialQueueGate()) return;
  if (owner !== process.env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID?.trim() ||
    event.hash !== followUpContentHash(event.data)) throw new Error("QUEUE_SOURCE_UNVERIFIED");
  await verifyOfficialQueueSchema(tx);
  const intent = officialReviewIntent(owner, reviewSource(event));
  if (!intent) return;
  const context = {
    owner, source_record_id: event.id, record_version: event.version, content_hash: event.hash,
    idempotency_key: intent.key, decision: "CIO_REVIEW_REQUIRED", scope: "internal",
    // References stay private in PostgreSQL. Never copy bodies, documents, URLs or legal dates.
    evidence: { source_record_id: event.id, record_version: event.version,
      path: event.data.notice?.document ? "data.notice.document" : "data",
      state: intent.evidence, document: intent.document, deadline: intent.deadline },
    provider_called: false,
  };
  await tx.execute(sql`with inserted as (
    insert into public.ai_tasks (task_id, source, assigned_agent, task_type, prompt, context)
    select ${intent.key}::uuid, 'founder-follow-up', 'mmt-internal', 'official_review_v1',
      'Internal CIO review only; no external or legal action', ${JSON.stringify(context)}::jsonb
    where exists (select 1 from public.founder_follow_up_versions v
      where v.owner_clerk_user_id = ${owner} and v.record_id = ${event.id}::uuid
        and v.version = ${event.version} and v.event->>'hash' = ${event.hash}
        and not exists (select 1 from public.founder_follow_up_versions newer
          where newer.owner_clerk_user_id = v.owner_clerk_user_id and newer.record_id = v.record_id
            and newer.version > v.version))
    on conflict (task_id) do nothing returning task_id
  ) insert into public.ai_task_events (event_id, task_id, actor, event_type, details)
    select ${randomUUID()}::uuid, task_id, 'mmt-internal', 'CIO_REVIEW_REQUIRED',
      '{"provider_called":false}'::jsonb from inserted`);
}

/** Read-only, owner-filtered projection, no context/result/document payloads. */
export async function officialReviewQueueState(owner: string, intent: { key: string; version: number; hash: string }) {
  if (!officialQueueGate() || owner !== process.env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID?.trim()) return undefined;
  try {
    await verifyOfficialQueueSchema(db as unknown as Tx);
    const result = await db.execute<{ state: string }>(sql`select
      case when error_code = 'UNKNOWN_OUTCOME' then 'UNKNOWN_OUTCOME' else status end as state
      from public.ai_tasks where ${LANE} and task_id = ${intent.key}::uuid and context->>'owner' = ${owner}
        and context->>'record_version' = ${String(intent.version)} and context->>'content_hash' = ${intent.hash}`);
    const state = result.rows[0]?.state;
    return ["QUEUED", "PROCESSING", "COMPLETED", "FAILED", "UNKNOWN_OUTCOME"].includes(state ?? "") ? state : undefined;
  } catch { return undefined; }
}

export function pauseOfficialReviewWorker() {
  paused = true;
  epoch++;
  if (timer) clearInterval(timer);
  timer = undefined;
}

// No timer is created at import, startup, save or continuation. Explicit CIO resume only.
export function resumeOfficialReviewWorker() {
  if (!officialQueueGate(true) || running) return false;
  if (!paused) return true;
  paused = false;
  timer = setInterval(() => void tickOfficialReviewWorker(), 15_000);
  timer.unref();
  void tickOfficialReviewWorker();
  return true;
}

export async function tickOfficialReviewWorker() {
  if (paused || running || !officialQueueGate(true)) { pauseOfficialReviewWorker(); return; }
  running = true;
  const generation = epoch;
  const owner = process.env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID!.trim();
  try {
    await db.transaction(async tx => {
      await tx.execute(sql`set local statement_timeout = '5s'`);
      await tx.execute(sql`set local lock_timeout = '2s'`);
      await verifyOfficialQueueSchema(tx);
      const lock = await tx.execute<{ locked: boolean }>(sql`select pg_try_advisory_xact_lock(6173428120::bigint) as locked`);
      if (!lock.rows[0]?.locked || paused || epoch !== generation) return;
      // Same owner lock as the follow-up save path, held until completion.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`founder-follow-up:${owner}`}, 0))`);
      if (paused || epoch !== generation || !officialQueueGate(true)) return;
      await tx.execute(sql`with stale as (
        update public.ai_tasks set status = 'FAILED', error_code = 'UNKNOWN_OUTCOME', updated_at = now()
        where ${LANE} and context->>'owner' = ${owner} and status = 'PROCESSING'
          and coalesce(started_at, updated_at) < now() - interval '10 minutes' returning task_id
      ) insert into public.ai_task_events (event_id, task_id, actor, event_type)
        select gen_random_uuid(), task_id, 'mmt-internal', 'UNKNOWN_OUTCOME' from stale`);
      const claim = await tx.execute<{ task_id: string; attempt_count: number; context: Record<string, unknown> }>(sql`
        with next as (select task_id from public.ai_tasks
          where ${LANE} and context->>'owner' = ${owner} and status = 'QUEUED' and attempt_count < 3
            and (error_code is null or (error_code = 'RETRY_PENDING'
              and updated_at <= now() - make_interval(secs => least(900, 30 * (1 << least(5, greatest(0, attempt_count - 1)))))))
          order by created_at, task_id for update skip locked limit 1
        ) update public.ai_tasks a set status = 'PROCESSING', attempt_count = a.attempt_count + 1,
          started_at = now(), updated_at = now(), error_code = null from next
          where a.task_id = next.task_id returning a.task_id, a.attempt_count, a.context`);
      const task = claim.rows[0];
      if (!task) return;
      await tx.execute(sql`insert into public.ai_task_events (event_id, task_id, actor, event_type)
        values (${randomUUID()}::uuid, ${task.task_id}::uuid, 'mmt-internal', 'INTERNAL_CLAIMED')`);
      await tx.execute(sql`savepoint review_work`);
      try {
      const ctx = task.context;
      // No callbacks, network clients, plugins, prompt execution or provider dispatch.
      if (typeof ctx.source_record_id !== "string" ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(ctx.source_record_id)) {
        await finish(tx, task, "FAILED", "SOURCE_UNVERIFIED"); return;
      }
      const source = await tx.execute<{ event: FollowUpVersion; version: number }>(sql`select event, version
        from public.founder_follow_up_versions where owner_clerk_user_id = ${owner}
          and record_id = ${ctx.source_record_id}::uuid order by version desc limit 1`);
      const latest = source.rows[0]?.event;
      const current = latest && latest.version === source.rows[0]?.version
        && latest.hash === followUpContentHash(latest.data) && latest.id === ctx.source_record_id
        && ctx.owner === owner && ctx.decision === "CIO_REVIEW_REQUIRED" && ctx.scope === "internal"
        && ctx.provider_called === false && matchesCurrentOfficialReview(owner, reviewSource(latest), {
          key: task.task_id, recordId: ctx.source_record_id, version: ctx.record_version, hash: ctx.content_hash,
        }) && ctx.idempotency_key === task.task_id;
      if (!current) { await finish(tx, task, "FAILED", "STALE_SOURCE"); return; }
      if (paused || generation !== epoch || !officialQueueGate(true)) throw new Error("CIO_STOP");
      // The result IS the internal reminder. It never approves or mutates a source record.
      await finish(tx, task, "COMPLETED", null);
      } catch (error) {
        if (!transient.has((error as { code?: string })?.code ?? "")) throw error;
        await tx.execute(sql`rollback to savepoint review_work`);
        await finish(tx, task, task.attempt_count < 3 ? "QUEUED" : "FAILED",
          task.attempt_count < 3 ? "RETRY_PENDING" : "RETRY_EXHAUSTED");
      }
    });
    lastRun = new Date().toISOString();
    lastError = null;
  } catch (error) {
    // Whole transaction rolls back. Retry only known rolled-back PostgreSQL errors.
    // Ambiguous connection outcomes are never automatically replayed.
    lastError = "QUEUE_UNAVAILABLE";
    // Fail closed even for pre-claim failures; only the bounded per-task retry
    // handled inside the committed transaction is eligible for another tick.
    pauseOfficialReviewWorker();
  } finally { running = false; }
}

async function finish(tx: Tx, task: { task_id: string; attempt_count: number }, status: string, error: string | null) {
  await tx.execute(sql`with finished as (
    update public.ai_tasks set status = ${status}, error_code = ${error}, updated_at = now(),
      completed_at = case when ${status} in ('COMPLETED', 'FAILED') then now() else null end,
      result = ${status === "COMPLETED" ? '{"decision":"CIO_REVIEW_REQUIRED","kind":"INTERNAL_REMINDER","provider_called":false,"legal_deadline_verified":false}' : null}
    where ${LANE} and task_id = ${task.task_id}::uuid and status = 'PROCESSING'
      and attempt_count = ${task.attempt_count} returning task_id
  ) insert into public.ai_task_events (event_id, task_id, actor, event_type)
    select ${randomUUID()}::uuid, task_id, 'mmt-internal', ${error ?? "INTERNAL_REVIEW_READY"} from finished`);
}

export async function officialReviewWorkerStatus(owner: string) {
  const base = { paused, running, enabled: officialQueueGate(true), available: false,
    lastRun, lastError, provider_called: false as const };
  if (!officialQueueGate() || owner !== process.env.MMT_FOUNDER_REVIEWER_CLERK_USER_ID?.trim()) return base;
  try {
    await verifyOfficialQueueSchema(db as unknown as Tx);
    const result = await db.execute<{ queued: number; reviewReady: number; unknown: number; oldestPendingAt: string | null }>(sql`
      select count(*) filter (where status = 'QUEUED')::int as queued,
        count(*) filter (where status = 'COMPLETED')::int as "reviewReady",
        count(*) filter (where error_code = 'UNKNOWN_OUTCOME')::int as unknown,
        min(created_at) filter (where status = 'QUEUED')::text as "oldestPendingAt"
      from public.ai_tasks where ${LANE} and context->>'owner' = ${owner}`);
    return { ...base, available: true, ...result.rows[0] };
  } catch { return base; }
}
