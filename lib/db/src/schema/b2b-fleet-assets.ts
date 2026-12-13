import {
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { b2bBusinessProfilesTable } from "./b2b-business-profiles";

export const b2bFleetAssetStatusEnum = pgEnum("b2b_fleet_asset_status", [
  "active",
  "maintenance",
  "inactive",
]);

// A verified B2B business profile ID is the tenant boundary. These records
// are separate from the shared MMT logistics carrier-capacity records.
export const b2bFleetAssetsTable = pgTable(
  "b2b_fleet_assets",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id")
      .notNull()
      .references(() => b2bBusinessProfilesTable.id, { onDelete: "restrict" }),
    assetCode: text("asset_code").notNull(),
    assetType: text("asset_type").notNull(),
    registrationReference: text("registration_reference"),
    makeModel: text("make_model"),
    registeredCountry: text("registered_country"),
    payloadCapacityKg: numeric("payload_capacity_kg", {
      precision: 14,
      scale: 2,
      mode: "number",
    }),
    volumeCapacityM3: numeric("volume_capacity_m3", {
      precision: 14,
      scale: 3,
      mode: "number",
    }),
    status: b2bFleetAssetStatusEnum("status").notNull().default("active"),
    notes: text("notes"),
    version: integer("version").notNull().default(1),
    createdByClerkUserId: text("created_by_clerk_user_id").notNull(),
    updatedByClerkUserId: text("updated_by_clerk_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("b2b_fleet_assets_tenant_code_idx").on(
      table.tenantId,
      table.assetCode,
    ),
    index("b2b_fleet_assets_tenant_created_idx").on(
      table.tenantId,
      table.createdAt,
    ),
  ],
);

export const insertB2BFleetAssetSchema = createInsertSchema(
  b2bFleetAssetsTable,
).omit({
  id: true,
  tenantId: true,
  status: true,
  version: true,
  createdByClerkUserId: true,
  updatedByClerkUserId: true,
  createdAt: true,
  updatedAt: true,
});

export type B2BFleetAsset = typeof b2bFleetAssetsTable.$inferSelect;
export type InsertB2BFleetAsset = z.infer<typeof insertB2BFleetAssetSchema>;
