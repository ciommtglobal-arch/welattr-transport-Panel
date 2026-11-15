import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { DeskError } from "../communicationDeskPolicy";

export type WorkspaceMode = "company" | "personal";
/** Created from the authenticated session, never accepted from a request body. */
export type WorkspaceScope = Readonly<{ actorId: string; ownerId: string; mode: WorkspaceMode }>;
export type PilotTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const PILOT_TARGET = Object.freeze({
  projectId: "morning-scene-30979390", branchId: "br-winter-shape-baantsdq", database: "neondb",
});
export const PILOT_BLOCKER = "Neon pilot bağlantısı, sahiplik eşlemesi ve kuyruk tüketicileri doğrulanmadı. Kalıcı kayıt ve model çağrısı kapalı.";

/**
 * Server-side opt-in only. Exact values are required; request data cannot open
 * this gate. Production/deployed runtimes always remain blocked.
 */
export function requireVerifiedPilot(): void {
  const enabled =
    process.env.PILOT_MODE === "true" &&
    process.env.VERIFIED_PILOT === "true" &&
    (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") &&
    process.env.REPLIT_DEPLOYMENT === undefined;

  if (!enabled) throw new DeskError(503, PILOT_BLOCKER);
}

function scopeJson(scope: WorkspaceScope) {
  if (!scope.actorId || !scope.ownerId || (scope.mode === "personal" && scope.actorId !== scope.ownerId)) {
    throw new DeskError(403, "Çalışma alanı sahipliği doğrulanamadı.");
  }
  return { ownerId: scope.ownerId, mode: scope.mode, contract: "mmt-shared-v1" };
}
function uuid(value: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new DeskError(400, "AI görev/mesaj kimliği UUID olmalıdır; şirket görev numarası ayrı tutulur.");
  }
  return value;
}

/**
 * SQL preparation against the supplied pilot schema. This class is deliberately
 * not instantiated by any application route until requireVerifiedPilot is replaced.
 * No DDL, no QUEUED insertion, no model, no external dispatch.
 * Existing rows lacking the trusted workspace contract remain inaccessible.
 */
export class PilotRepository {
  constructor(private readonly tx: PilotTransaction, private readonly scope: WorkspaceScope) {
    scopeJson(scope);
    requireVerifiedPilot();
  }
  private identity() { return JSON.stringify(scopeJson(this.scope)); }

  async tasks() {
    return this.tx.execute(sql`SELECT task_id, source, assigned_agent, task_type, prompt,
      context, status, result, error_code, created_at, updated_at
      FROM public.ai_tasks WHERE context->'workspace' = ${this.identity()}::jsonb
      ORDER BY created_at DESC LIMIT 100`);
  }
  async requireTask(aiTaskId: string) {
    const result = await this.tx.execute(sql`SELECT task_id, context FROM public.ai_tasks
      WHERE task_id = ${uuid(aiTaskId)}::uuid AND context->'workspace' = ${this.identity()}::jsonb FOR UPDATE`);
    if (!result.rows.length) throw new DeskError(403, "AI görevi bu çalışma alanına ait değil veya sahipliği eşlenmemiş.");
    return result.rows[0];
  }
  async messages(aiTaskId: string) {
    await this.requireTask(aiTaskId);
    // Correlation is a conversation identifier, NOT a task FK. Explicit mapping
    // resides in the creation event; a future physical FK may replace this join.
    return this.tx.execute(sql`SELECT m.* FROM public.ai_messages m WHERE EXISTS (
      SELECT 1 FROM public.ai_message_events e WHERE e.message_id = m.message_id
      AND e.event_type = 'MESSAGE_CREATED'
      AND e.details->'workspace' = ${this.identity()}::jsonb
      AND e.details->>'aiTaskId' = ${aiTaskId}
    ) ORDER BY m.created_at ASC LIMIT 100`);
  }
  async taskEvents(aiTaskId: string) {
    await this.requireTask(aiTaskId);
    return this.tx.execute(sql`SELECT event_id, task_id, actor, event_type, details, created_at
      FROM public.ai_task_events WHERE task_id = ${aiTaskId}::uuid
      AND details->'workspace' = ${this.identity()}::jsonb ORDER BY created_at DESC LIMIT 100`);
  }
  async messageEvents(aiTaskId: string) {
    await this.requireTask(aiTaskId);
    return this.tx.execute(sql`SELECT e.event_id, e.message_id, e.actor, e.event_type, e.details, e.created_at
      FROM public.ai_message_events e WHERE EXISTS (
        SELECT 1 FROM public.ai_message_events mapping WHERE mapping.message_id = e.message_id
        AND mapping.event_type = 'MESSAGE_CREATED'
        AND mapping.details->'workspace' = ${this.identity()}::jsonb
        AND mapping.details->>'aiTaskId' = ${aiTaskId}
      ) ORDER BY e.created_at DESC LIMIT 100`);
  }
  async appendProviderResponse(input: {
    aiTaskId: string; conversationId: string; requestId: string;
    source: "chatgpt" | "gemini"; model: string; content: string;
    usage: Record<string, number>; inReplyTo?: string;
  }) {
    await this.requireTask(input.aiTaskId);
    let depth = 1;
    if (input.inReplyTo) {
      const parent = await this.tx.execute(sql`SELECT m.message_id, m.depth FROM public.ai_messages m WHERE
        m.message_id = ${uuid(input.inReplyTo)}::uuid AND m.correlation_id = ${uuid(input.conversationId)}::uuid
        AND EXISTS (SELECT 1 FROM public.ai_message_events e WHERE e.message_id=m.message_id
          AND e.event_type='MESSAGE_CREATED' AND e.details->'workspace'=${this.identity()}::jsonb
          AND e.details->>'aiTaskId'=${input.aiTaskId})`);
      if (!parent.rows.length) throw new DeskError(403, "Yanıtlanan mesaj aynı göreve ve çalışma alanına ait değil.");
      depth = Number(parent.rows[0].depth) + 1;
      if (!Number.isInteger(depth) || depth < 2 || depth > 10) throw new DeskError(409, "Yanıt derinliği sınırı aşıldı.");
    }
    const messageId = randomUUID();
    // Cannot execute until consumer review and the closed constructor gate are
    // explicitly resolved. ACKNOWLEDGED must not be used to evade a queue consumer.
    await this.tx.execute(sql`INSERT INTO public.ai_messages
      (message_id, source, target, correlation_id, in_reply_to, source_record_id,
       message_type, subject, content, depth, classification, approval_status, status, created_at)
      VALUES (${messageId}::uuid, ${input.source}, 'welattr', ${uuid(input.conversationId)}::uuid,
       ${input.inReplyTo ?? null}::uuid, ${`${this.scope.mode}:${this.scope.ownerId}:${uuid(input.requestId)}`},
       'CONVERSATION', 'AI taslağı', ${input.content}, ${depth}, 'ESTIMATE', 'PENDING', 'QUEUED', now())`);
    await this.tx.execute(sql`INSERT INTO public.ai_message_events
      (event_id, message_id, actor, event_type, details, created_at)
      VALUES (${randomUUID()}::uuid, ${messageId}::uuid, ${this.scope.actorId}, 'MESSAGE_CREATED',
      ${JSON.stringify({ workspace: scopeJson(this.scope), aiTaskId: input.aiTaskId,
        conversationId: input.conversationId, provider: input.source, model: input.model,
        usage: input.usage, contentHash: createHash("sha256").update(JSON.stringify({
          messageId, source: input.source, model: input.model, content: input.content,
          aiTaskId: input.aiTaskId, conversationId: input.conversationId,
        })).digest("hex"), version: 1, execution: "draft_only" })}::jsonb, now())`);
    return messageId;
  }
  async memory() {
    return this.tx.execute(sql`SELECT memory_id, source, source_record_id, record_type,
      subject, content, metadata, recorded_at, created_at FROM public.ai_memory_entries
      WHERE metadata->'workspace' = ${this.identity()}::jsonb ORDER BY created_at DESC LIMIT 100`);
  }
  async appendMemory(input: { requestId: string; subject: string; content: string; aiTaskId?: string }) {
    if (input.aiTaskId) await this.requireTask(input.aiTaskId);
    const sourceRecordId = `shared:${this.scope.mode}:${this.scope.ownerId}:${uuid(input.requestId)}`;
    // Callers must check replay payload equality under a transaction lock before
    // using this primitive; conflict is an explicit error, never silent success.
    return this.tx.execute(sql`INSERT INTO public.ai_memory_entries
      (memory_id, source, source_record_id, record_type, subject, content, metadata, recorded_at, created_at)
      VALUES (${randomUUID()}::uuid, 'welattr', ${sourceRecordId}, 'WORKSPACE_DRAFT',
      ${input.subject}, ${input.content},
      ${JSON.stringify({ workspace: scopeJson(this.scope), aiTaskId: input.aiTaskId ?? null,
        actorId: this.scope.actorId, approvalStatus: "PENDING", execution: "not_executed" })}::jsonb,
      now(), now()) RETURNING memory_id`);
  }
}
