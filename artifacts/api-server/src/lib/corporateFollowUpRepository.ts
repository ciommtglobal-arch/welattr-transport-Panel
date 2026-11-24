import { randomUUID } from "node:crypto";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { assertDeskDecision, assertDeskTransition, DeskError } from "./communicationDeskPolicy";
import type { FollowUpDecision, FollowUpSave } from "./corporateFollowUpPolicy";
import { enqueueOfficialReview, followUpContentHash, officialQueueGate } from "./officialReviewQueue";

type Data = FollowUpSave["data"];
export type FollowUpVersion = {
  id: string; version: number; hash: string; actor: string; at: string;
  action: "create" | "update" | "decision"; approval: "pending_review" | FollowUpDecision["decision"];
  data: Data; previous?: Data; previousApproval?: FollowUpVersion["approval"]; note?: string;
};

export function nextFollowUpVersion(actor: string, id: string, old: FollowUpVersion | undefined,
  input: { save: FollowUpSave } | { decision: FollowUpDecision }, now = new Date()): FollowUpVersion {
  const common = { id, actor, version: (old?.version ?? 0) + 1, at: now.toISOString() };
  const previous = old ? { previous: old.data, previousApproval: old.approval } : {};
  if ("decision" in input) {
    if (!old) throw new DeskError(404, "Takip kaydı bulunamadı.");
    if (old.data.notice?.operation === "legally_binding" && input.decision.decision === "approved") {
      throw new DeskError(409, "Dijital imza bekliyor. Geçerli imza doğrulaması bağlı değil.");
    }
    if (old.data.notice && !old.data.notice.document && input.decision.decision === "approved") {
      throw new DeskError(409, "Asıl belge bağlı olmadan CIO onayı verilemez.");
    }
    const hash = hashData(old.data);
    if (hash !== old.hash) throw new DeskError(409, "İncelenen sürümün içerik bütünlüğü doğrulanamadı.");
    assertDeskDecision(true, { version: old.version, hash, status: old.approval }, input.decision);
    assertDeskTransition(old.approval, input.decision.decision, "cio");
    return { ...common, ...previous, action: "decision", data: old.data, hash: old.hash,
      approval: input.decision.decision, note: input.decision.note };
  }
  if (input.save.id && !old) throw new DeskError(404, "Takip kaydı bulunamadı.");
  if (old && input.save.version !== old.version) throw new DeskError(409, "Kayıt değişti. Güncel sürümü yeniden açın.");
  const data = input.save.data;
  if (old?.data.notice?.operation === "legally_binding" && data.notice?.operation !== "legally_binding") {
    throw new DeskError(409, "Bağlayıcı işlem kaydı iç takibe dönüştürülemez.");
  }
  if (data.notice?.operation === "legally_binding" && data.notice.phase === "completed") {
    throw new DeskError(409, "Dijital imza doğrulanmadan bağlayıcı işlem tamamlanamaz.");
  }
  if (old && Boolean(old.data.notice) !== Boolean(data.notice)) {
    throw new DeskError(409, "Tebligat kaydı türü değiştirilemez.");
  }
  return { ...common, ...previous, action: old ? "update" : "create", data,
    approval: "pending_review", hash: hashData(data) };
}

// jsonb may reorder keys on disk; hash canonical field order at all boundaries.
function hashData(data: Data) {
  return followUpContentHash(data);
}

async function change(actor: string, id: string, input: Parameters<typeof nextFollowUpVersion>[3]) {
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`founder-follow-up:${actor}`}, 0))`);
    const current = await tx.execute<{ event: FollowUpVersion }>(sql`
      select event from public.founder_follow_up_versions
      where owner_clerk_user_id = ${actor} and record_id = ${id}::uuid
      order by version desc limit 1`);
    const old = current.rows[0]?.event;
    if ("save" in input && input.save.data.task && input.save.data.task !== old?.data.task) {
      const [company, task] = input.save.data.task.split(":").map(Number);
      const matched = await tx.execute(sql`select 1 from public.b2b_company_tasks
        where business_profile_id = ${company}::bigint and id = ${task}::bigint limit 1`);
      if (!matched.rows.length) throw new DeskError(400, "Bağlanan şirket görevi bulunamadı.");
    }
    const recent = await tx.execute(sql`select 1 from public.founder_follow_up_versions
      where owner_clerk_user_id = ${actor} and created_at >= now() - interval '1 minute' limit 20`);
    if (recent.rows.length >= 20) throw new DeskError(429, "Kayıt sınırı aşıldı. Bir dakika sonra tekrar deneyin.");
    const event = nextFollowUpVersion(actor, id, old, input);
    await tx.execute(sql`insert into public.founder_follow_up_versions
      (owner_clerk_user_id, record_id, version, event) values (${actor}, ${id}::uuid, ${event.version}, ${JSON.stringify(event)}::jsonb)`);
    await enqueueOfficialReview(tx, actor, event);
    return event;
  });
}

export const corporateFollowUpRepository = {
  async requestInternalReview(actor: string, id: string, expected: { version: number; hash: string }) {
    if (!officialQueueGate()) throw new DeskError(503, "İç kuyruk kapalı veya doğrulanmadı. Görev oluşturulmadı.");
    await db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`founder-follow-up:${actor}`}, 0))`);
      const result = await tx.execute<{ event: FollowUpVersion }>(sql`
        select event from public.founder_follow_up_versions
        where owner_clerk_user_id = ${actor} and record_id = ${id}::uuid order by version desc limit 1`);
      const event = result.rows[0]?.event;
      if (!event) throw new DeskError(404, "Takip kaydı bulunamadı.");
      if (event.version !== expected.version || event.hash !== expected.hash ||
        event.hash !== followUpContentHash(event.data)) {
        throw new DeskError(409, "Kayıt değişti. Güncel sürümü yeniden açın.");
      }
      if (event.data.status === "closed" || event.data.notice?.phase === "completed") {
        throw new DeskError(409, "Tamamlanmış kayıt için bekleyen görev oluşturulmaz.");
      }
      await enqueueOfficialReview(tx, actor, event);
    });
  },
  async continuation(actor: string, id: string) {
    const result = await db.execute(sql`
      select record_id::text as id, version, event->>'hash' as hash,
        event->>'at' as at, event->>'approval' as approval,
        event#>>'{data,status}' as status, event#>>'{data,nextStep}' as "nextStep",
        case when jsonb_typeof(event#>'{data,notice}') = 'object'
          and jsonb_typeof(event#>'{data,notice,document}') is distinct from 'object' then 'document_pending'
          else event#>>'{data,notice,phase}' end as "noticePhase",
        case when jsonb_typeof(event#>'{data,notice,document}') = 'object' then 'document_recorded'
          when nullif(btrim(event#>>'{data,evidenceName}'), '') is not null
            or nullif(btrim(event#>>'{data,evidence}'), '') is not null
            or nullif(btrim(event#>>'{data,evidenceReference}'), '') is not null
            or jsonb_typeof(event#>'{data,notice,email}') = 'object' then 'reference_only'
          else 'missing' end as "evidenceState",
        coalesce(event#>>'{data,notice,operation}' = 'legally_binding', false) as binding,
        event#>'{data,isTest}' as "isTest",
        case when jsonb_typeof(event#>'{data,notice}') = 'object' then
          nullif(btrim(event#>>'{data,notice,document,deadlineCandidateOn}'), '') is not null
        else nullif(btrim(event#>>'{data,dueDate}'), '') is not null
          or nullif(btrim(event#>>'{data,objectionDeadline}'), '') is not null end as "hasDeadlineCandidate"
      from public.founder_follow_up_versions
      where owner_clerk_user_id = ${actor} and record_id = ${id}::uuid
      order by version desc limit 1`);
    return result.rows[0];
  },
  async internalReviewOverview(actor: string) {
    const result = await db.execute<{ openRecords: number; missingOriginal: number }>(sql`
      with latest as (
        select distinct on (record_id) event from public.founder_follow_up_versions
        where owner_clerk_user_id = ${actor}
        order by record_id, version desc
      )
      select count(*)::int as "openRecords",
        count(*) filter (where jsonb_typeof(event#>'{data,notice}') = 'object'
          and jsonb_typeof(event#>'{data,notice,document}') is distinct from 'object')::int as "missingOriginal"
      from latest where event#>>'{data,status}' in ('pending','active','blocked')
        and event#>>'{data,notice,phase}' is distinct from 'completed'`);
    return result.rows[0];
  },
  async summary(actor: string, id: string) {
    const result = await db.execute<Pick<FollowUpVersion, "id" | "version" | "approval" | "at">>(sql`
      select record_id::text as id, version, event->>'approval' as approval, event->>'at' as at
      from public.founder_follow_up_versions
      where owner_clerk_user_id = ${actor} and record_id = ${id}::uuid
      order by version desc limit 1`);
    return result.rows[0];
  },
  async list(actor: string) {
    const result = await db.execute<{ event: FollowUpVersion }>(sql`
      select event from (select distinct on (record_id) event, created_at
        from public.founder_follow_up_versions where owner_clerk_user_id = ${actor}
        order by record_id, version desc) latest order by created_at desc`);
    return result.rows.map(({ event: { previous: _, ...event } }) => event);
  },
  async history(actor: string, id: string) {
    const result = await db.execute<{ event: FollowUpVersion }>(sql`select event from public.founder_follow_up_versions
      where owner_clerk_user_id = ${actor} and record_id = ${id}::uuid order by version desc`);
    return result.rows.map(({ event }) => event);
  },
  save: (actor: string, input: FollowUpSave) => change(actor, input.id ?? randomUUID(), { save: input }),
  decide: (actor: string, id: string, input: FollowUpDecision) => change(actor, id, { decision: input }),
};
