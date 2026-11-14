
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { memoryCounters, memoryStore } from "@workspace/db/schema";

export type MemoryVerificationStatus =
  | "verified"
  | "raw_import"
  | "estimated";

export interface SaveMemoryInput {
  ownerClerkUserId: string;
  sessionKey: string;
  agentName: string;
  topic: string;
  stateData: Record<string, unknown>;
  sourceOrigin: string;
  agentIdentity: string;
  verificationStatus?: MemoryVerificationStatus;
  originalCreatedAt?: Date;
}

export async function saveMemory(input: SaveMemoryInput) {
  return db.transaction(tx => saveMemoryInTransaction(tx, input));
}

/** Reuse the existing version counter within a caller's atomic audit operation. */
export async function saveMemoryInTransaction(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  input: SaveMemoryInput,
) {
  if (!input.ownerClerkUserId || !input.sessionKey || !input.topic) {
    throw new Error("Memory owner, session and topic are required.");
  }

  const now = new Date();

    const [counter] = await tx
      .insert(memoryCounters)
      .values({
        ownerClerkUserId: input.ownerClerkUserId,
        sessionKey: input.sessionKey,
        agentName: input.agentName,
        topic: input.topic,
        currentVersion: 1,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          memoryCounters.ownerClerkUserId,
          memoryCounters.sessionKey,
          memoryCounters.agentName,
          memoryCounters.topic,
        ],
        set: {
          currentVersion: sql`${memoryCounters.currentVersion} + 1`,
          updatedAt: now,
        },
      })
      .returning({
        version: memoryCounters.currentVersion,
      });

    if (!counter) {
      throw new Error("Memory version could not be created.");
    }

    const [saved] = await tx
      .insert(memoryStore)
      .values({
        id: randomUUID(),
        ownerClerkUserId: input.ownerClerkUserId,
        sessionKey: input.sessionKey,
        agentName: input.agentName,
        topic: input.topic,
        version: counter.version,
        stateData: input.stateData,
        sourceOrigin: input.sourceOrigin,
        originalCreatedAt: input.originalCreatedAt ?? now,
        importedAt: now,
        agentIdentity: input.agentIdentity,
        verificationStatus: input.verificationStatus ?? "raw_import",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return saved;
}

export async function getLatestMemory(input: {
  ownerClerkUserId: string;
  sessionKey: string;
  agentName: string;
  topic: string;
}) {
  const [record] = await db
    .select()
    .from(memoryStore)
    .where(
      and(
        eq(memoryStore.ownerClerkUserId, input.ownerClerkUserId),
        eq(memoryStore.sessionKey, input.sessionKey),
        eq(memoryStore.agentName, input.agentName),
        eq(memoryStore.topic, input.topic),
      ),
    )
    .orderBy(desc(memoryStore.version))
    .limit(1);

  return record ?? null;
}
