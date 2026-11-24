import { sql } from "drizzle-orm";
import { pgTable, uuid, text, jsonb, integer, timestamp, index, check } from "drizzle-orm/pg-core";

// Existing shared-memory queue contract; no provider is started by these definitions.
export const aiTasks = pgTable("ai_tasks", {
  taskId: uuid("task_id").primaryKey(),
  source: text("source").notNull(),
  assignedAgent: text("assigned_agent").notNull().default("gemini"),
  taskType: text("task_type").notNull(),
  prompt: text("prompt").notNull(),
  context: jsonb("context").notNull().default({}),
  status: text("status").notNull().default("QUEUED"),
  result: text("result"),
  errorCode: text("error_code"),
  attemptCount: integer("attempt_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  index("ai_tasks_queue_idx").on(t.assignedAgent, t.status, t.createdAt),
  index("ai_tasks_created_at_idx").on(t.createdAt.desc()),
  check("ai_tasks_status_check", sql`${t.status} IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED')`),
  check("ai_tasks_attempt_count_check", sql`${t.attemptCount} >= 0`),
]);

export const aiTaskEvents = pgTable("ai_task_events", {
  eventId: uuid("event_id").primaryKey(),
  taskId: uuid("task_id").notNull().references(() => aiTasks.taskId),
  actor: text("actor").notNull(),
  eventType: text("event_type").notNull(),
  details: jsonb("details").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("ai_task_events_task_idx").on(t.taskId, t.createdAt)]);
