import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  db, b2bBusinessProfilesTable as profiles, b2bCompanyMembersTable as members,
  b2bCompanyTasksTable as tasks, b2bCompanyTaskReportsTable as reports,
  workflowNotificationsTable as notifications, workflowApprovalsTable as approvals,
  geminiWorkspaceTurnsTable as turns, memoryStore,
} from "@workspace/db";
import type { z } from "zod/v4";
import { GetCommunicationDeskResponse } from "@workspace/api-zod";
import { isLogisticsFounder } from "./logisticsListingAuth";
import { saveMemoryInTransaction } from "./memoryService";
import { DESK_AGENT, DESK_SESSION, DeskError, assertDeskDecision, assertDeskRate, assertDeskTransition, deskHash,
  metaHandoffInput, type DeskInput, type DeskDecision, type MetaHandoffInput } from "./communicationDeskPolicy";
import { DESK_AI_AGENT, deskAiModels, type DeskProvider, type DeskUsage } from "./deskAiProviders";
import { assertDeskWriteGate, getDeskWriteGate } from "./communicationDeskWriteGate";

type Workspace = z.infer<typeof GetCommunicationDeskResponse>;
type Section = Workspace["sections"][number];
type Item = Section["items"][number];
type MetaHandoffRecord = Omit<DeskInput, "source"> & { kind: "message"; source: "MANUAL_META_HANDOFF" };
type AiProviderSource = "ChatGPT" | "Gemini · Replit Model Farm" | "Gemini · Google AI Studio" | "Meta Model API";
type AiDeskRecord = Omit<DeskInput, "source" | "kind"> & { kind: "ai_output"; source: AiProviderSource };
type DeskRecord = DeskInput | MetaHandoffRecord | AiDeskRecord;
export type DeskContext = {
  userId: string; owner: string; founder: boolean; profileId?: number;
  memberId?: number; teamAccess: boolean;
};
const LIMIT = 100;
const iso = (d: Date) => d.toISOString();

/** Same ownership/active-membership rules, without requireMyCompany's lazy insert. */
export async function getDeskContext(userId: string): Promise<DeskContext> {
  const founder = isLogisticsFounder(userId);
  const [owned] = await db.select().from(profiles).where(eq(profiles.ownerClerkUserId, userId)).limit(1);
  const [membership] = await db.select().from(members).where(and(
    eq(members.clerkUserId, userId),
    ...(owned ? [eq(members.businessProfileId, owned.id)] : [eq(members.status, "active")]),
  )).limit(1);
  if (membership && membership.status !== "active") throw new DeskError(403, "Firma üyeliği etkin değil.");
  const profile = owned ?? (membership ? (await db.select().from(profiles).where(eq(profiles.id, membership.businessProfileId)).limit(1))[0] : undefined);
  if (!profile && !founder) throw new DeskError(403, "Etkin firma üyeliği veya mevcut kurucu yetkisi gerekiyor.");
  return {
    userId, founder, owner: profile?.ownerClerkUserId ?? userId,
    profileId: profile?.id, memberId: membership?.id,
    teamAccess: founder || Boolean(profile && profile.ownerClerkUserId === userId) ||
      Boolean(membership && ["admin", "manager"].includes(membership.role) && !membership.isPilotAssistant),
  };
}
function taskScope(ctx: DeskContext) {
  return and(eq(tasks.businessProfileId, ctx.profileId ?? -1),
    ...(ctx.teamAccess ? [] : [eq(tasks.assigneeMemberId, ctx.memberId ?? -1)]));
}
export async function validateTask(ctx: DeskContext, taskId?: number) {
  if (taskId === undefined) return;
  const [row] = await db.select({ id: tasks.id }).from(tasks).where(and(taskScope(ctx), eq(tasks.id, taskId))).limit(1);
  if (!row) throw new DeskError(403, "Göreve erişim doğrulanamadı.");
}
function unavailable(key: Section["key"], message: string): Section {
  return { key, state: "unavailable", message, items: [], limited: false };
}
async function section(key: Section["key"], load: () => Promise<Item[]>, message = ""): Promise<Section> {
  try {
    const items = await load();
    return { key, state: "ready", message, items: items.slice(0, LIMIT), limited: items.length > LIMIT };
  } catch {
    return unavailable(key, "Kayıtlar okunamadı. Bu bir boş liste değildir; mevcut şema/bağlantı doğrulanmalıdır.");
  }
}
export type RecordState = {
  record: DeskRecord; submittedBy: string; inputHash: string; contentHash: string;
  status: string; event: { actor: string; action: string; at: string; note?: string; previousId?: string; replyToId?: string };
  statusTransitions?: Array<{ from: string | null; to: string; actor: string; at: string; reason?: string }>;
  metaHandoff?: {
    protocol: "MANUAL_META_HANDOFF"; attribution: "user_supplied_unverified";
    targetProvider: DeskProvider; reviewStatus: "awaiting_explicit_provider_action"; connectorStatus: "disabled";
  };
  ai?: {
    provider: DeskProvider; model: string; status: string; instruction: string; usage: DeskUsage;
    responseId?: string; errorCode?: string; legacyGeminiTurnId?: string; contextHash: string;
    sender?: DeskProvider; recipient?: "cio_review"; reviewRound?: number; reviewRoundsUsed?: number;
    parentResponseId?: string;
    attemptCount?: number; retryCount?: number;
    retryHistory?: Array<{ attempt: number; statusCode: 429; delayMs: number; at: string }>;
    replyTo?: { recordId: string; version: number; hash: string; provider: DeskProvider };
  };
};
export function recordState(row: typeof memoryStore.$inferSelect): RecordState | null {
  const s = row.stateData as Partial<RecordState> | null;
  if (!s || !s.record || !s.event || typeof s.record.title !== "string" ||
      typeof s.record.body !== "string" || typeof s.contentHash !== "string" ||
      typeof s.event.actor !== "string" || typeof s.status !== "string") return null;
  const replyTo = s.ai?.replyTo;
  if (replyTo && (typeof replyTo.recordId !== "string" || !Number.isSafeInteger(replyTo.version) ||
      typeof replyTo.hash !== "string" || !/^[a-f0-9]{64}$/.test(replyTo.hash) ||
       !["openai", "gemini", "google_ai_studio_gemini", "meta"].includes(replyTo.provider))) return null;
  if (s.ai && (
    (s.ai.sender !== undefined && s.ai.sender !== s.ai.provider) ||
    (s.ai.recipient !== undefined && s.ai.recipient !== "cio_review") ||
    (s.ai.reviewRound !== undefined && (!Number.isSafeInteger(s.ai.reviewRound) || s.ai.reviewRound < 0 || s.ai.reviewRound > 3)) ||
    (s.ai.reviewRoundsUsed !== undefined && (!Number.isSafeInteger(s.ai.reviewRoundsUsed) || s.ai.reviewRoundsUsed < 0 || s.ai.reviewRoundsUsed > 3)) ||
    (s.ai.attemptCount !== undefined && (!Number.isSafeInteger(s.ai.attemptCount) || s.ai.attemptCount < 1 || s.ai.attemptCount > 4)) ||
    (s.ai.retryCount !== undefined && (!Number.isSafeInteger(s.ai.retryCount) || s.ai.retryCount < 0 || s.ai.retryCount > 3))
  )) return null;
  if (s.statusTransitions !== undefined && (!Array.isArray(s.statusTransitions) ||
      s.statusTransitions.some(t => !t || typeof t.to !== "string" || !t.to || typeof t.actor !== "string" ||
        !t.actor || typeof t.at !== "string" || !t.at.endsWith("Z") || !Number.isFinite(Date.parse(t.at)) ||
        (t.from !== null && typeof t.from !== "string")))) return null;
  if (s.ai?.retryHistory !== undefined && (!Array.isArray(s.ai.retryHistory) || s.ai.retryHistory.length > 3 ||
      s.ai.retryHistory.some(r => !r || !Number.isSafeInteger(r.attempt) || r.attempt < 1 ||
        r.statusCode !== 429 || !Number.isSafeInteger(r.delayMs) || r.delayMs < 0 ||
        r.delayMs > 2000 || typeof r.at !== "string" || !r.at.endsWith("Z") || !Number.isFinite(Date.parse(r.at))))) return null;
  if (s.ai?.retryCount !== undefined && s.ai.retryHistory !== undefined && s.ai.retryCount !== s.ai.retryHistory.length) return null;
  if (s.ai?.retryCount !== undefined &&
      (s.ai.retryCount > (s.ai.attemptCount ?? 1) - 1 || !s.ai.retryHistory || s.ai.retryCount !== s.ai.retryHistory.length)) return null;
  if (s.ai?.parentResponseId !== undefined &&
      (!s.ai.replyTo || s.ai.parentResponseId !== s.ai.replyTo.recordId)) return null;
  if (s.metaHandoff && (s.metaHandoff.protocol !== "MANUAL_META_HANDOFF" ||
      s.metaHandoff.attribution !== "user_supplied_unverified" ||
       !["openai", "gemini", "google_ai_studio_gemini", "meta"].includes(s.metaHandoff.targetProvider) ||
      s.metaHandoff.reviewStatus !== "awaiting_explicit_provider_action" ||
      s.metaHandoff.connectorStatus !== "disabled" || s.record.source !== "MANUAL_META_HANDOFF" ||
      s.record.kind !== "message" || s.status !== "awaiting_provider_action" || s.ai)) return null;
  if (s.record.source === "MANUAL_META_HANDOFF" && !s.metaHandoff) return null;
  return s as RecordState;
}
export function deskRecordHash(s: Pick<RecordState, "record" | "submittedBy" | "ai" | "metaHandoff">) {
  return deskHash({ record: s.record, submittedBy: s.submittedBy,
    ...(s.ai ? { ai: s.ai } : {}), ...(s.metaHandoff ? { metaHandoff: s.metaHandoff } : {}) });
}
export function memoryItem(row: typeof memoryStore.$inferSelect, s: RecordState): Item {
  const stale = s.status === "processing" && Date.now() - row.createdAt.getTime() > 120_000;
  return {
    id: row.id, title: s.record.title, body: stale ? "Yanıt teslimi doğrulanamadı; otomatik tekrar yapılmaz." : s.record.body,
    status: stale ? "delivery_unconfirmed" : s.status,
    source: s.metaHandoff ? "MANUAL_META_HANDOFF · kullanıcı tarafından aktarıldı; kaynak doğrulanmadı"
      : s.ai ? `${s.record.source} · sunucu sağlayıcı kaydı` : `${s.record.source} · elle eklenen kaynak etiketi`, at: iso(row.createdAt),
    messageId: row.id, version: row.version, hash: s.contentHash, actor: s.event.actor,
    correlationId: row.topic, ...(s.record.taskId ? { taskId: s.record.taskId } : {}),
    ...(s.record.conversationId ? { conversationId: s.record.conversationId } : {}),
    ...(s.statusTransitions ? { statusTransitions: s.statusTransitions } : {}),
    ...(s.metaHandoff ? { metaHandoff: s.metaHandoff } : {}),
    ...(s.ai ? { provider: s.ai.provider, model: s.ai.model, instruction: s.ai.instruction,
      providerStatus: stale ? "delivery_unconfirmed" : s.ai.status, ...s.ai.usage,
      ...(s.ai.sender ? { sender: s.ai.sender } : {}),
      ...(s.ai.recipient ? { recipient: s.ai.recipient } : {}),
      ...(s.ai.replyTo ? { parentResponseId: s.ai.replyTo.recordId } : {}),
      ...(s.ai.reviewRound !== undefined ? { reviewRound: s.ai.reviewRound } : {}),
      ...(s.ai.reviewRoundsUsed !== undefined ? { reviewRoundsUsed: s.ai.reviewRoundsUsed } : {}),
      ...(s.ai.attemptCount !== undefined ? { attemptCount: s.ai.attemptCount } : {}),
      ...(s.ai.retryCount !== undefined ? { retryCount: s.ai.retryCount } : {}),
      ...(s.ai.retryHistory ? { retryHistory: s.ai.retryHistory } : {}),
      ...(s.ai.errorCode ? { errorCode: s.ai.errorCode } : {}),
      ...(s.ai.legacyGeminiTurnId ? { legacyGeminiTurnId: s.ai.legacyGeminiTurnId } : {}),
      ...(s.ai.replyTo ? { replyTo: s.ai.replyTo } : {}) } : {}),
  };
}

export async function getCommunicationDesk(ctx: DeskContext): Promise<Workspace> {
  const taskSection = ctx.profileId ? await section("tasks", async () =>
    (await db.select().from(tasks).where(taskScope(ctx)).orderBy(desc(tasks.updatedAt)).limit(LIMIT + 1))
      .map(t => ({ id: String(t.id), taskId: t.id, title: t.title, body: t.description,
        status: t.status, source: "Şirket görevleri", at: iso(t.updatedAt),
        mine: t.assigneeMemberId === ctx.memberId || t.createdByClerkUserId === ctx.userId })),
  ) : unavailable("tasks", "Bu hesap için mevcut firma kaydı bulunamadı; otomatik firma/üyelik oluşturulmadı.");
  const reportSection = ctx.profileId ? await section("reports", async () =>
    (await db.select({ r: reports, title: tasks.title }).from(reports).innerJoin(tasks, eq(reports.taskId, tasks.id))
      .where(taskScope(ctx)).orderBy(desc(reports.createdAt)).limit(LIMIT + 1))
      .map(({ r, title }) => ({ id: `report:${r.id}`, title, body: r.content, status: "recorded",
        source: "Görev raporu", at: iso(r.createdAt), taskId: r.taskId, actor: `Üye #${r.authorMemberId}` })),
  ) : unavailable("reports", "Firma kaydı olmadan görev raporları okunamaz.");
  const notificationSection = await section("notifications", async () =>
    (await db.select().from(notifications).where(eq(notifications.recipientClerkUserId, ctx.userId))
      .orderBy(desc(notifications.createdAt)).limit(LIMIT + 1))
      .map(n => ({ id: String(n.id), title: n.title, body: n.body, status: n.readAt ? "read" : "unread",
        source: n.type, at: iso(n.createdAt) })),
  );
  const approvalSection = ctx.founder && ctx.profileId ? await section("approvals", async () =>
    (await db.select().from(approvals).where(and(eq(approvals.businessProfileId, ctx.profileId!), eq(approvals.ownerClerkUserId, ctx.userId)))
      .orderBy(desc(approvals.updatedAt)).limit(LIMIT + 1))
      .map(a => ({ id: `workflow:${a.id}`, title: a.title, body: a.summary, status: a.status,
        source: "Mevcut iş akışı · bu masada salt okunur", at: iso(a.updatedAt) })),
    "Mevcut iş akışı kayıtları salt okunur. Bu ekran otomatik onay veya iş yürütmez.",
  ) : unavailable("approvals", "Mevcut iş akışı onayları için kurucu ve bağlı firma gerekir.");
  const aiSection = ctx.founder ? await section("ai", async () =>
    (await db.select().from(turns).where(eq(turns.ownerClerkUserId, ctx.userId)).orderBy(desc(turns.createdAt)).limit(LIMIT + 1))
      .map(t => ({ id: `gemini:${t.id}`, title: t.instruction.slice(0, 160), body: t.reply ?? t.failureMessage ?? "Yanıt henüz yok.",
        status: t.status, source: "Mevcut Gemini geçmişi · yeni model çağrısı yapılmadı", at: iso(t.createdAt) })),
  ) : unavailable("ai", "Kurucunun özel Gemini geçmişi ekip üyelerine açılmaz.");

  const memorySection = await section("memory", async () => {
    const rows = await db.select().from(memoryStore).where(and(eq(memoryStore.ownerClerkUserId, ctx.owner),
      eq(memoryStore.sessionKey, DESK_SESSION), inArray(memoryStore.agentName, [DESK_AGENT, DESK_AI_AGENT])))
      .orderBy(desc(memoryStore.createdAt), desc(memoryStore.version)).limit(LIMIT + 1);
    return rows.flatMap(row => {
      const state = recordState(row);
      if (!state) throw new Error("Invalid stored desk record");
      // Ordinary/pilot members do not acquire access to other members' records.
      if (!ctx.teamAccess && state.submittedBy !== ctx.userId) return [];
      const item = memoryItem(row, state);
      return [{ ...item, body: `${state.event.action}${state.event.note ? `: ${state.event.note}` : ""}\n${state.record.evidence ? `Kanıt referansı: ${state.record.evidence}\n` : ""}${item.body}` }];
    });
  }, "Yalnız bu masanın ortak kayıt sürümleri. Diğer özel hafıza oturumları paylaşılmaz.");
  const history = { ...memorySection, key: "history" as const, message: "Kaydedilmiş sürüm/aktör/karar geçmişi; bütün sistemin değiştirilemez audit günlüğü değildir." };
  const latest = new Map<string, Item>();
  for (const item of memorySection.items) if (item.correlationId && !latest.has(item.correlationId)) latest.set(item.correlationId, item);
  const messages: Section = { ...memorySection, key: "messages", items: [...latest.values()], message: "Ortak elle eklenen mesaj, rapor ve AI çıktıları. Kaynak etiketi ajan kimliğini doğrulamaz." };
  const providerItems = [...latest.values()].filter(i => i.provider);
  if (providerItems.length) aiSection.items = [...providerItems, ...aiSection.items];
  if (ctx.founder && memorySection.state !== "ready") aiSection.message += " Ortak AI kayıtları okunamadı; yalnız erişilebilen eski Gemini geçmişi gösterilir.";
  if (ctx.founder && memorySection.state === "ready") {
    const recordedApprovals = [...latest.values()].filter(i => ["pending_review", "approved", "rejected", "revision_requested"].includes(i.status));
    if (approvalSection.state === "ready") approvalSection.items = [...recordedApprovals, ...approvalSection.items];
    else if (recordedApprovals.length) {
      approvalSection.message += " Ortak masa karar kayıtları ayrıca gösteriliyor.";
      // Keep legacy unavailable status honest; UI still renders known records.
      approvalSection.items = recordedApprovals;
    }
  }
  // Legacy history remains read-only. Do not resume the superseded memory writer.
  const writeGate = getDeskWriteGate();
  return { isFounder: ctx.founder, writesAvailable: writeGate.available, aiModels: deskAiModels(),
    writeBlockReason: writeGate.reason,
    sections: [taskSection, reportSection, notificationSection, approvalSection, aiSection, memorySection, history, messages] };
}

export async function createDeskRecord(ctx: DeskContext, input: DeskInput): Promise<Item> {
  if (!ctx.founder && ["CIO", "WelatTR"].includes(input.source)) throw new DeskError(403, "Kurucu kaynak etiketi yalnız kurucu tarafından kullanılabilir.");
  assertDeskWriteGate();
  await validateTask(ctx, input.taskId);
  return db.transaction(async tx => {
    if (input.conversationId) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`desk-conversation:${ctx.owner}:${input.conversationId}`}, 0))`);
      const [first] = await tx.select().from(memoryStore).where(and(
        eq(memoryStore.ownerClerkUserId, ctx.owner), eq(memoryStore.sessionKey, DESK_SESSION),
        sql`${memoryStore.stateData}->'record'->>'conversationId' = ${input.conversationId}`,
      )).limit(1);
      if (first) {
        const state = recordState(first);
        if (!state || (state.record.taskId ?? null) !== (input.taskId ?? null)) throw new DeskError(409, "Konuşmanın görev bağı değiştirilemez.");
      }
    }
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${ctx.owner}:${DESK_SESSION}:${input.requestId}`}, 0))`);
    const [previous] = await tx.select().from(memoryStore).where(and(
      eq(memoryStore.ownerClerkUserId, ctx.owner), eq(memoryStore.sessionKey, DESK_SESSION),
      eq(memoryStore.agentName, DESK_AGENT), eq(memoryStore.topic, input.requestId),
    )).orderBy(desc(memoryStore.version)).limit(1);
    const inputHash = deskHash({ input, actor: ctx.userId });
    if (previous) {
      const state = recordState(previous);
      if (!state || state.inputHash !== inputHash) throw new DeskError(409, "Aynı istek kimliği farklı içerikle kullanılamaz.");
      return memoryItem(previous, state);
    }
    const at = new Date().toISOString();
    const status = input.kind === "message" ? "recorded" : "pending_review";
    assertDeskTransition(null, status, "requester");
    const state: RecordState = {
      record: input, submittedBy: ctx.userId, inputHash,
      contentHash: deskHash({ record: input, submittedBy: ctx.userId }),
      status,
      event: { actor: ctx.userId, action: "record_created", at },
      statusTransitions: [{ from: null, to: status, actor: ctx.userId, at }],
    };
    const row = await saveMemoryInTransaction(tx, {
      ownerClerkUserId: ctx.owner, sessionKey: DESK_SESSION, agentName: DESK_AGENT,
      topic: input.requestId, stateData: state, sourceOrigin: "manual_desk",
      agentIdentity: ctx.userId, verificationStatus: "raw_import",
    });
    return memoryItem(row, state);
  });
}

/** Records pasted Meta AI text as untrusted data; it never dispatches the selected provider. */
export async function createManualMetaHandoff(ctx: DeskContext, input: MetaHandoffInput): Promise<Item> {
  if (!ctx.founder || ctx.owner !== ctx.userId) throw new DeskError(403, "Meta metin aktarımını yalnız kurucu kendi çalışma alanında başlatabilir.");
  assertDeskWriteGate();
  const safeInput = metaHandoffInput.parse(input);
  await validateTask(ctx, safeInput.taskId);
  const record: MetaHandoffRecord = {
    requestId: safeInput.requestId, conversationId: safeInput.conversationId, taskId: safeInput.taskId,
    kind: "message", source: "MANUAL_META_HANDOFF", title: safeInput.title, body: safeInput.text,
  };
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`desk-conversation:${ctx.owner}:${safeInput.conversationId}`}, 0))`);
    const own = and(eq(memoryStore.ownerClerkUserId, ctx.owner), eq(memoryStore.sessionKey, DESK_SESSION));
    const [first] = await tx.select().from(memoryStore).where(and(own,
      sql`${memoryStore.stateData}->'record'->>'conversationId' = ${safeInput.conversationId}`,
    )).limit(1);
    if (first) {
      const firstState = recordState(first);
      if (!firstState || (firstState.record.taskId ?? null) !== (safeInput.taskId ?? null)) {
        throw new DeskError(409, "Konuşmanın görev bağı değiştirilemez.");
      }
    }
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${ctx.owner}:${DESK_SESSION}:${safeInput.requestId}`}, 0))`);
    const [previous] = await tx.select().from(memoryStore).where(and(
      own, eq(memoryStore.agentName, DESK_AGENT), eq(memoryStore.topic, safeInput.requestId),
    )).orderBy(desc(memoryStore.version)).limit(1);
    const requestHash = deskHash({ input: safeInput, actor: ctx.userId });
    if (previous) {
      const previousState = recordState(previous);
      if (!previousState || previousState.inputHash !== requestHash) {
        throw new DeskError(409, "Aynı aktarım isteği kimliği farklı içerikle kullanılamaz.");
      }
      return memoryItem(previous, previousState);
    }
    const now = Date.now();
    const recent = await tx.select({ at: memoryStore.createdAt }).from(memoryStore).where(and(
      own, eq(memoryStore.agentName, DESK_AGENT), eq(memoryStore.agentIdentity, ctx.userId),
      eq(memoryStore.version, 1), gte(memoryStore.createdAt, new Date(now - 3_600_000)),
      sql`${memoryStore.stateData}->'metaHandoff' IS NOT NULL`,
    )).orderBy(desc(memoryStore.createdAt)).limit(21);
    assertDeskRate(recent.map(row => row.at), 1, now);

    const at = new Date(now).toISOString();
    assertDeskTransition(null, "awaiting_provider_action", "requester");
    const state: RecordState = {
      record, submittedBy: ctx.userId, inputHash: requestHash, contentHash: "",
      status: "awaiting_provider_action",
      event: { actor: ctx.userId, action: "manual_meta_handoff_created", at },
      statusTransitions: [{ from: null, to: "awaiting_provider_action", actor: ctx.userId, at }],
      metaHandoff: {
        protocol: "MANUAL_META_HANDOFF", attribution: "user_supplied_unverified",
        targetProvider: safeInput.targetProvider, reviewStatus: "awaiting_explicit_provider_action",
        connectorStatus: "disabled",
      },
    };
    state.contentHash = deskRecordHash(state);
    const row = await saveMemoryInTransaction(tx, {
      ownerClerkUserId: ctx.owner, sessionKey: DESK_SESSION, agentName: DESK_AGENT,
      topic: safeInput.requestId, stateData: state, sourceOrigin: "manual_meta_handoff",
      agentIdentity: ctx.userId, verificationStatus: "raw_import",
    });
    return memoryItem(row, state);
  });
}

export async function decideDeskRecord(ctx: DeskContext, id: string, input: DeskDecision): Promise<Item> {
  if (!ctx.founder || ctx.owner !== ctx.userId) throw new DeskError(403, "CIO kararı yalnız kurucunun kendi çalışma alanında verilebilir.");
  assertDeskWriteGate();
  return db.transaction(async tx => {
    const scope = and(eq(memoryStore.ownerClerkUserId, ctx.owner),
      eq(memoryStore.sessionKey, DESK_SESSION), inArray(memoryStore.agentName, [DESK_AGENT, DESK_AI_AGENT]));
    const [target] = await tx.select().from(memoryStore).where(and(scope, eq(memoryStore.id, id))).limit(1);
    if (!target) throw new DeskError(404, "İncelenecek kayıt bulunamadı.");
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${ctx.owner}:${DESK_SESSION}:${target.topic}`}, 0))`);
    const [latest] = await tx.select().from(memoryStore).where(and(scope, eq(memoryStore.topic, target.topic)))
      .orderBy(desc(memoryStore.version)).limit(1);
    const old = latest && recordState(latest);
    if (!old || latest.id !== id) throw new DeskError(409, "Güncel sürümü yeniden açın.");
    const recomputed = deskRecordHash(old);
    if (recomputed !== old.contentHash) throw new DeskError(409, "İçerik bütünlüğü doğrulanamadı.");
    assertDeskDecision(ctx.founder, { version: latest.version, hash: recomputed, status: old.status }, input);
    assertDeskTransition(old.status, input.decision, "cio");
    const at = new Date().toISOString();
    const next: RecordState = {
      ...old, status: input.decision,
      event: { actor: ctx.userId, action: input.decision, at, note: input.note, previousId: latest.id },
      statusTransitions: [
        ...(old.statusTransitions ?? []),
        { from: old.status, to: input.decision, actor: ctx.userId, at, ...(input.note ? { reason: input.note } : {}) },
      ],
    };
    const saved = await saveMemoryInTransaction(tx, {
      ownerClerkUserId: ctx.owner, sessionKey: DESK_SESSION, agentName: latest.agentName, topic: target.topic,
      stateData: next, sourceOrigin: "manual_desk", agentIdentity: ctx.userId, verificationStatus: "raw_import",
    });
    return memoryItem(saved, next);
  });
}
