import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema });

export * from "./schema";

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

import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";

// 1. Kalıcı çalışma hafızası ve sürüm geçmişi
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

    sourceOrigin: text("source_origin")
      .default("mmt_internal")
      .notNull(),

    originalCreatedAt: timestamp("original_created_at", {
      withTimezone: true,
    }),

    importedAt: timestamp("imported_at", {
      withTimezone: true,
    }).defaultNow().notNull(),

    agentIdentity: text("agent_identity")
      .default("system")
      .notNull(),

    verificationStatus: text("verification_status")
      .default("raw_import")
      .notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).defaultNow().notNull(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    }).defaultNow().notNull(),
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

    check(
      "memory_store_version_positive",
      sql`${table.version} > 0`,
    ),

    check(
      "memory_store_verification_status_check",
      sql`${table.verificationStatus} IN ('verified', 'raw_import', 'estimated')`,
    ),
  ],
);

// 2. Atomik sürüm sayaçları
export const memoryCounters = pgTable(
  "memory_counters",
  {
    ownerClerkUserId: text("owner_clerk_user_id").notNull(),
    sessionKey: text("session_key").notNull(),
    agentName: text("agent_name").notNull(),
    topic: text("topic").notNull(),

    currentVersion: integer("current_version")
      .default(0)
      .notNull(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    }).defaultNow().notNull(),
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

    check(
      "memory_counters_version_nonnegative",
      sql`${table.currentVersion} >= 0`,
    ),
  ],
);

// 3. Tekrar saldırısı koruması
// Burada ham nonce değil SHA-256 hash saklanır.
export const nonceStore = pgTable(
  "nonce_store",
  {
    nonceHash: text("nonce_hash").primaryKey(),

    ownerClerkUserId: text("owner_clerk_user_id").notNull(),

    clientTimestamp: timestamp("client_timestamp", {
      withTimezone: true,
    }).notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).defaultNow().notNull(),

    expiresAt: timestamp("expires_at", {
      withTimezone: true,
    }).notNull(),
  },
  (table) => [
    index("nonce_store_expiry_idx").on(table.expiresAt),
    index("nonce_store_owner_idx").on(table.ownerClerkUserId),

    check(
      "nonce_store_expiry_after_creation",
      sql`${table.expiresAt} > ${table.createdAt}`,
    ),
  ],
);

// 4. Eski konuşmaların ham tarihsel arşivi
export const memoryArchive = pgTable(
  "memory_archive",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    ownerClerkUserId: text("owner_clerk_user_id").notNull(),

    sourceOrigin: text("source_origin").notNull(),

    sourceRecordId: text("source_record_id"),

    agentIdentity: text("agent_identity").notNull(),

    originalCreatedAt: timestamp("original_created_at", {
      withTimezone: true,
    }),

    importedAt: timestamp("imported_at", {
      withTimezone: true,
    }).defaultNow().notNull(),

    rawContent: text("raw_content").notNull(),

    // SHA-256 içerik özeti; servis katmanında hesaplanır.
    contentHash: text("content_hash").notNull(),

    verificationStatus: text("verification_status")
      .default("raw_import")
      .notNull(),

    metadata: jsonb("metadata"),
  },
  (table) => [
    uniqueIndex("memory_archive_content_unique").on(
      table.ownerClerkUserId,
      table.sourceOrigin,
      table.contentHash,
    ),

    uniqueIndex("memory_archive_source_record_unique")
      .on(
        table.ownerClerkUserId,
        table.sourceOrigin,
        table.sourceRecordId,
      )
      .where(sql`${table.sourceRecordId} IS NOT NULL`),

    index("memory_archive_date_idx").on(
      table.ownerClerkUserId,
      table.originalCreatedAt,
    ),

    index("memory_archive_source_idx").on(
      table.ownerClerkUserId,
      table.sourceOrigin,
    ),

    check(
      "memory_archive_verification_status_check",
      sql`${table.verificationStatus} IN ('verified', 'raw_import', 'estimated')`,
    ),
  ],
);

// 5. Tarihsel içe aktarma işlemlerinin takibi
export const memoryImportBatches = pgTable(
  "memory_import_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    ownerClerkUserId: text("owner_clerk_user_id").notNull(),

    sourceOrigin: text("source_origin").notNull(),

    fileName: text("file_name"),

    status: text("status").default("pending").notNull(),

    totalRecords: integer("total_records").default(0).notNull(),

    importedRecords: integer("imported_records")
      .default(0)
      .notNull(),

    skippedRecords: integer("skipped_records")
      .default(0)
      .notNull(),

    failedRecords: integer("failed_records")
      .default(0)
      .notNull(),

    metadata: jsonb("metadata"),

    startedAt: timestamp("started_at", {
      withTimezone: true,
    }),

    completedAt: timestamp("completed_at", {
      withTimezone: true,
    }),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    }).defaultNow().notNull(),
  },
  (table) => [
    index("memory_import_owner_idx").on(
      table.ownerClerkUserId,
      table.createdAt,
    ),

    check(
      "memory_import_status_check",
      sql`${table.status} IN ('pending', 'processing', 'completed', 'partial', 'failed')`,
    ),

    check(
      "memory_import_counts_nonnegative",
      sql`${table.totalRecords} >= 0 AND ${table.importedRecords} >= 0 AND ${table.skippedRecords} >= 0 AND ${table.failedRecords} >= 0`,
    ),
  ],
);

// Zod insert doğrulama şemaları
export const insertMemoryStoreSchema =
  createInsertSchema(memoryStore);

export const insertMemoryCounterSchema =
  createInsertSchema(memoryCounters);

export const insertNonceStoreSchema =
  createInsertSchema(nonceStore);

export const insertMemoryArchiveSchema =
  createInsertSchema(memoryArchive);

export const insertMemoryImportBatchSchema =
  createInsertSchema(memoryImportBatches);

// TypeScript tipleri
export type MemoryStore =
  typeof memoryStore.$inferSelect;

export type NewMemoryStore =
  typeof memoryStore.$inferInsert;

export type MemoryCounter =
  typeof memoryCounters.$inferSelect;

export type NewMemoryCounter =
  typeof memoryCounters.$inferInsert;

export type NonceRecord =
  typeof nonceStore.$inferSelect;

export type NewNonceRecord =
  typeof nonceStore.$inferInsert;

export type MemoryArchive =
  typeof memoryArchive.$inferSelect;

export type NewMemoryArchive =
  typeof memoryArchive.$inferInsert;

export type MemoryImportBatch =
  typeof memoryImportBatches.$inferSelect;

export type NewMemoryImportBatch =
  typeof memoryImportBatches.$inferInsert;
export * from "./schema";
