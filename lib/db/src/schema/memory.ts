// Canonical schema extracted from the existing DB entrypoint, without DDL changes.
// The standalone lib/memory.ts is legacy code; do not import its command executor.
import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, uuid, jsonb, integer, index, uniqueIndex, primaryKey, check } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const memoryStore = pgTable("memory_store", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerClerkUserId: text("owner_clerk_user_id").notNull(),
  sessionKey: text("session_key").notNull(),
  agentName: text("agent_name").notNull(),
  topic: text("topic").notNull(),
  version: integer("version").notNull(),
  stateData: jsonb("state_data").notNull(),
  sourceOrigin: text("source_origin").default("mmt_internal").notNull(),
  originalCreatedAt: timestamp("original_created_at", { withTimezone: true }),
  importedAt: timestamp("imported_at", { withTimezone: true }).defaultNow().notNull(),
  agentIdentity: text("agent_identity").default("system").notNull(),
  verificationStatus: text("verification_status").default("raw_import").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  uniqueIndex("memory_store_version_unique").on(t.ownerClerkUserId, t.sessionKey, t.agentName, t.topic, t.version),
  index("memory_store_topic_idx").on(t.ownerClerkUserId, t.topic, t.createdAt),
  check("memory_store_version_positive", sql`${t.version} > 0`),
  check("memory_store_verification_status_check", sql`${t.verificationStatus} IN ('verified', 'raw_import', 'estimated')`),
]);
export const memoryCounters = pgTable("memory_counters", {
  ownerClerkUserId: text("owner_clerk_user_id").notNull(),
  sessionKey: text("session_key").notNull(),
  agentName: text("agent_name").notNull(),
  topic: text("topic").notNull(),
  currentVersion: integer("current_version").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  primaryKey({ columns: [t.ownerClerkUserId, t.sessionKey, t.agentName, t.topic] }),
  check("memory_counters_version_nonnegative", sql`${t.currentVersion} >= 0`),
]);
export const nonceStore = pgTable("nonce_store", {
  nonceHash: text("nonce_hash").primaryKey(),
  ownerClerkUserId: text("owner_clerk_user_id").notNull(),
  clientTimestamp: timestamp("client_timestamp", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [
  index("nonce_store_expiry_idx").on(t.expiresAt),
  index("nonce_store_owner_idx").on(t.ownerClerkUserId),
  check("nonce_store_expiry_after_creation", sql`${t.expiresAt} > ${t.createdAt}`),
]);
export const memoryArchive = pgTable("memory_archive", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerClerkUserId: text("owner_clerk_user_id").notNull(),
  sourceOrigin: text("source_origin").notNull(),
  sourceRecordId: text("source_record_id"),
  agentIdentity: text("agent_identity").notNull(),
  originalCreatedAt: timestamp("original_created_at", { withTimezone: true }),
  importedAt: timestamp("imported_at", { withTimezone: true }).defaultNow().notNull(),
  rawContent: text("raw_content").notNull(),
  contentHash: text("content_hash").notNull(),
  verificationStatus: text("verification_status").default("raw_import").notNull(),
  metadata: jsonb("metadata"),
}, t => [
  uniqueIndex("memory_archive_content_unique").on(t.ownerClerkUserId, t.sourceOrigin, t.contentHash),
  uniqueIndex("memory_archive_source_record_unique").on(t.ownerClerkUserId, t.sourceOrigin, t.sourceRecordId).where(sql`${t.sourceRecordId} IS NOT NULL`),
  index("memory_archive_date_idx").on(t.ownerClerkUserId, t.originalCreatedAt),
  index("memory_archive_source_idx").on(t.ownerClerkUserId, t.sourceOrigin),
  check("memory_archive_verification_status_check", sql`${t.verificationStatus} IN ('verified', 'raw_import', 'estimated')`),
]);
export const memoryImportBatches = pgTable("memory_import_batches", {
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
}, t => [
  index("memory_import_owner_idx").on(t.ownerClerkUserId, t.createdAt),
  check("memory_import_status_check", sql`${t.status} IN ('pending', 'processing', 'completed', 'partial', 'failed')`),
  check("memory_import_counts_nonnegative", sql`${t.totalRecords} >= 0 AND ${t.importedRecords} >= 0 AND ${t.skippedRecords} >= 0 AND ${t.failedRecords} >= 0`),
]);
export const insertMemoryStoreSchema = createInsertSchema(memoryStore);
export const insertMemoryCounterSchema = createInsertSchema(memoryCounters);
export const insertNonceStoreSchema = createInsertSchema(nonceStore);
export const insertMemoryArchiveSchema = createInsertSchema(memoryArchive);
export const insertMemoryImportBatchSchema = createInsertSchema(memoryImportBatches);
export type MemoryStore = typeof memoryStore.$inferSelect;
export type NewMemoryStore = typeof memoryStore.$inferInsert;
export type MemoryCounter = typeof memoryCounters.$inferSelect;
export type NewMemoryCounter = typeof memoryCounters.$inferInsert;
export type NonceRecord = typeof nonceStore.$inferSelect;
export type NewNonceRecord = typeof nonceStore.$inferInsert;
export type MemoryArchive = typeof memoryArchive.$inferSelect;
export type NewMemoryArchive = typeof memoryArchive.$inferInsert;
export type MemoryImportBatch = typeof memoryImportBatches.$inferSelect;
export type NewMemoryImportBatch = typeof memoryImportBatches.$inferInsert;
