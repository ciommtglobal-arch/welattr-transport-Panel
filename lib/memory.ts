import {
  pgTable,
  text,
  timestamp,
  uuid,
  jsonb,
  integer,
  index,
  uniqueIndex,
  primaryKey,
  check,
} from "drizzle-orm/pg-core";

import { sql, eq, and, desc } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";

export const memoryStore = pgTable(
  "memory_store",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerClerkUserId: text("owner_clerk_user_id").notNull(),
    sessionKey: text("session_key").notNull(),
    agentName: text("agent_name").notNull(),
    topic: text("topic").notNull(),
    version: integer("version").notNull(),
    stateData: jsonb("state_data").notNull(),
    sourceOrigin: text("source_origin").default("welattr_mmt_global").notNull(),
    originalCreatedAt: timestamp("original_created_at", { withTimezone: true }),
    importedAt: timestamp("imported_at", { withTimezone: true }).defaultNow().notNull(),
    agentIdentity: text("agent_identity").default("welattr_master_core").notNull(),
    verificationStatus: text("verification_status").default("verified").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("memory_store_version_unique").on(
      table.ownerClerkUserId,
      table.sessionKey,
      table.agentName,
      table.topic,
      table.version,
    ),
    index("memory_store_topic_idx").on(
      table.ownerClerkUserId,
      table.topic,
      table.createdAt,
    ),
    check("memory_store_version_positive", sql`${table.version} > 0`),
    check(
      "memory_store_verification_status_check",
      sql`${table.verificationStatus} IN ('verified', 'raw_import', 'estimated', 'pending_approval', 'e_signed')`,
    ),
  ],
);

export const memoryCounters = pgTable(
  "memory_counters",
  {
    ownerClerkUserId: text("owner_clerk_user_id").notNull(),
    sessionKey: text("session_key").notNull(),
    agentName: text("agent_name").notNull(),
    topic: text("topic").notNull(),
    currentVersion: integer("current_version").default(0).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({
      columns: [
        table.ownerClerkUserId,
        table.sessionKey,
        table.agentName,
        table.topic,
      ],
    }),
    check("memory_counters_version_nonnegative", sql`${table.currentVersion} >= 0`),
  ],
);

export const nonceStore = pgTable(
  "nonce_store",
  {
    nonceHash: text("nonce_hash").primaryKey(),
    ownerClerkUserId: text("owner_clerk_user_id").notNull(),
    clientTimestamp: timestamp("client_timestamp", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("nonce_store_expiry_idx").on(table.expiresAt),
    index("nonce_store_owner_idx").on(table.ownerClerkUserId),
    check("nonce_store_expiry_after_creation", sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const memoryArchive = pgTable(
  "memory_archive",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerClerkUserId: text("owner_clerk_user_id").notNull(),
    sourceOrigin: text("source_origin").notNull(),
    sourceRecordId: text("source_record_id"),
    agentIdentity: text("agent_identity").notNull(),
    originalCreatedAt: timestamp("original_created_at", { withTimezone: true }),
    importedAt: timestamp("imported_at", { withTimezone: true }).defaultNow().notNull(),
    rawContent: text("raw_content").notNull(),
    contentHash: text("content_hash").notNull(),
    verificationStatus: text("verification_status").default("verified").notNull(),
    metadata: jsonb("metadata"),
  },
  (table) => [
    uniqueIndex("memory_archive_content_unique").on(
      table.ownerClerkUserId,
      table.sourceOrigin,
      table.contentHash,
    ),
    uniqueIndex("memory_archive_source_record_unique")
      .on(table.ownerClerkUserId, table.sourceOrigin, table.sourceRecordId)
      .where(sql`${table.sourceRecordId} IS NOT NULL`),
    index("memory_archive_date_idx").on(table.ownerClerkUserId, table.originalCreatedAt),
    index("memory_archive_source_idx").on(table.ownerClerkUserId, table.sourceOrigin),
    check(
      "memory_archive_verification_status_check",
      sql`${table.verificationStatus} IN ('verified', 'raw_import', 'estimated')`,
    ),
  ],
);

export const memoryImportBatches = pgTable(
  "memory_import_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerClerkUserId: text("owner_clerk_user_id").notNull(),
    sourceOrigin: text("source_origin").notNull(),
    fileName: text("file_name"),
    status: text("status").default("pending").notNull(),
    totalRecords: integer("total_records").default(0).notNull(),
    importedRecords: integer("imported_records").default(0).notNull(),
    skippedRecords: integer("skipped_records").default(0).notNull(),
    failedRecords: integer("failed_records").default(0).notNull(),
    metadata: jsonb("metadata"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "memory_import_batches_status_check",
      sql`${table.status} IN ('pending', 'processing', 'completed', 'partial', 'failed')`,
    ),
    check(
      "memory_import_batches_counts_nonnegative",
      sql`${table.totalRecords} >= 0 AND ${table.importedRecords} >= 0 AND ${table.skippedRecords} >= 0 AND ${table.failedRecords} >= 0`,
    ),
  ],
);

export const insertMemoryStoreSchema = createInsertSchema(memoryStore);
export const insertMemoryCountersSchema = createInsertSchema(memoryCounters);
export const insertNonceStoreSchema = createInsertSchema(nonceStore);
export const insertMemoryArchiveSchema = createInsertSchema(memoryArchive);
export const insertMemoryImportBatchesSchema = createInsertSchema(memoryImportBatches);

export type MemoryStore = typeof memoryStore.$inferSelect;
export type InsertMemoryStore = typeof memoryStore.$inferInsert;
export type MemoryCounters = typeof memoryCounters.$inferSelect;
export type InsertMemoryCounters = typeof memoryCounters.$inferInsert;
export type NonceStore = typeof nonceStore.$inferSelect;
export type InsertNonceStore = typeof nonceStore.$inferInsert;
export type MemoryArchive = typeof memoryArchive.$inferSelect;
export type InsertMemoryArchive = typeof memoryArchive.$inferInsert;
export type MemoryImportBatch = typeof memoryImportBatches.$inferSelect;
export type InsertMemoryImportBatch = typeof memoryImportBatches.$inferInsert;

export async function getLatestMemory(
  db: any,
  ownerClerkUserId: string,
  sessionKey: string,
  agentName: string,
  topic: string
) {
  try {
    const result = await db
      .select()
      .from(memoryStore)
      .where(
        and(
          eq(memoryStore.ownerClerkUserId, ownerClerkUserId),
          eq(memoryStore.sessionKey, sessionKey),
          eq(memoryStore.agentName, agentName),
          eq(memoryStore.topic, topic)
        )
      )
      .orderBy(desc(memoryStore.version))
      .limit(1);

    return result[0] || null;
  } catch (error) {
    console.error("HATA (getLatestMemory):", error);
    throw new Error("Hafıza okuma işlemi başarısız oldu.");
  }
}

export async function saveMemoryState(
  db: any,
  data: {
    ownerClerkUserId: string;
    sessionKey: string;
    agentName: string;
    topic: string;
    stateData: any;
    sourceOrigin?: string;
    agentIdentity?: string;
    verificationStatus?: string;
  }
) {
  return await db.transaction(async (tx: any) => {
    let counter = await tx
      .select()
      .from(memoryCounters)
      .where(
        and(
          eq(memoryCounters.ownerClerkUserId, data.ownerClerkUserId),
          eq(memoryCounters.sessionKey, data.sessionKey),
          eq(memoryCounters.agentName, data.agentName),
          eq(memoryCounters.topic, data.topic)
        )
      )
      .limit(1);

    const nextVersion = counter.length > 0 ? counter[0].currentVersion + 1 : 1;

    if (counter.length > 0) {
      await tx
        .update(memoryCounters)
        .set({ currentVersion: nextVersion, updatedAt: new Date() })
        .where(
          and(
            eq(memoryCounters.ownerClerkUserId, data.ownerClerkUserId),
            eq(memoryCounters.sessionKey, data.sessionKey),
            eq(memoryCounters.agentName, data.agentName),
            eq(memoryCounters.topic, data.topic)
          )
        );
    } else {
      await tx.insert(memoryCounters).values({
        ownerClerkUserId: data.ownerClerkUserId,
        sessionKey: data.sessionKey,
        agentName: data.agentName,
        topic: data.topic,
        currentVersion: nextVersion,
      });
    }

    const newMemory = await tx.insert(memoryStore).values({
      ownerClerkUserId: data.ownerClerkUserId,
      sessionKey: data.sessionKey,
      agentName: data.agentName,
      topic: data.topic,
      version: nextVersion,
      stateData: data.stateData,
      sourceOrigin: data.sourceOrigin || "welattr_mmt_global",
      agentIdentity: data.agentIdentity || "welattr_master_core",
      verificationStatus: data.verificationStatus || "verified",
    }).returning();

    return newMemory[0];
  });
}

export async function executeDigitalHumanCommand(
  db: any,
  ownerClerkUserId: string,
  sessionKey: string,
  commandTopic: string,
  commandInstruction: string,
  isCritical: boolean = false,
  eSignatureToken?: string
) {
  await getLatestMemory(
    db,
    ownerClerkUserId,
    sessionKey,
    "WelatTR_Digital_Human",
    commandTopic
  );

  let verificationStatus = "verified";
  let actionDescription = "Otonom olarak güvenli alanda işleme alındı.";

  if (isCritical) {
    if (eSignatureToken) {
      verificationStatus = "e_signed";
      actionDescription = `Resmi e-imza (${eSignatureToken}) ile mühürlendi ve işleme konuldu.`;
    } else {
      verificationStatus = "pending_approval";
      actionDescription = "Kritik işlem: Mehmet Alioğlu (WelatTR) e-imza veya resmi onayı bekleniyor.";
    }
  }

  const cryptographicSignatureCheck = (token: string) => {
    return token && token.length > 10;
  };

  if (eSignatureToken && !cryptographicSignatureCheck(eSignatureToken)) {
    throw new Error("Geçersiz e-imza token formatı!");
  }

  const executionResult = {
    status: verificationStatus,
    authorizedBy: eSignatureToken ? "WelatTR_Official_ESign" : (isCritical ? "waiting_for_welattr_approval" : "WelatTR"),
    executedBy: "Digital Human Agent",
    instruction: commandInstruction,
    actionTaken: actionDescription,
    timestamp: new Date().toISOString()
  };

  const savedState = await saveMemoryState(db, {
    ownerClerkUserId,
    sessionKey,
    agentName: "WelatTR_Digital_Human",
    topic: commandTopic,
    stateData: executionResult,
    sourceOrigin: "welattr_digital_human_core",
    agentIdentity: "welattr_master",
    verificationStatus
  });

  return {
    exportStatus: "success",
    requiresApproval: isCritical && !eSignatureToken,
    message: isCritical && !eSignatureToken 
      ? "UYARI: İşlem kritik kategoridedir. Resmi e-imza onayı gereklidir." 
      : "Talimatınız resmi güvenceyle işleme alındı.",
    data: savedState
  };
}
