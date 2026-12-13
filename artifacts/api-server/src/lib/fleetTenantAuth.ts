import { and, eq } from "drizzle-orm";
import {
  b2bBusinessProfilesTable,
  b2bCompanyMembersTable,
  db,
} from "@workspace/db";
import type { Request, Response } from "express";
import { requireUser } from "./staffAuth";

export type FleetTenantRole = "owner" | "admin" | "manager";

export type FleetTenantMember = {
  businessProfileId: number;
  clerkUserId: string | null;
  role: string;
  status: string;
  areas: string[];
};

export type FleetTenantProfile = {
  id: number;
  status: string;
};

/**
 * Existing B2B business-profile IDs are tenant IDs for this first isolated
 * fleet slice. Access is based on an already verified profile and an explicit
 * active membership; this helper never lazily creates or reactivates members.
 */
export function resolveFleetTenantRole(
  userId: string,
  tenantId: number,
  profile: FleetTenantProfile | undefined,
  memberships: FleetTenantMember[],
): FleetTenantRole | null {
  if (!profile || profile.id !== tenantId || profile.status !== "verified") {
    return null;
  }

  const activeMemberships = memberships.filter(
    (member) =>
      member.businessProfileId === tenantId &&
      member.clerkUserId === userId &&
      member.status === "active",
  );

  // Duplicate identities/roles are ambiguous; default deny.
  if (activeMemberships.length !== 1) return null;

  const [member] = activeMemberships;
  if (member.role === "owner" || member.role === "admin") return member.role;
  if (member.role === "manager" && member.areas.includes("logistics")) {
    return "manager";
  }
  return null;
}

export async function requireFleetTenantAccess(
  req: Request,
  res: Response,
  tenantId: number,
): Promise<{ userId: string; tenantId: number; role: FleetTenantRole } | null> {
  const userId = requireUser(req, res);
  if (!userId) return null;

  const [profile] = await db
    .select({
      id: b2bBusinessProfilesTable.id,
      status: b2bBusinessProfilesTable.status,
    })
    .from(b2bBusinessProfilesTable)
    .where(eq(b2bBusinessProfilesTable.id, tenantId))
    .limit(1);

  if (!profile || profile.status !== "verified") {
    res.status(404).json({ error: "İşletme veya erişim bulunamadı." });
    return null;
  }

  const memberships = await db
    .select({
      businessProfileId: b2bCompanyMembersTable.businessProfileId,
      clerkUserId: b2bCompanyMembersTable.clerkUserId,
      role: b2bCompanyMembersTable.role,
      status: b2bCompanyMembersTable.status,
      areas: b2bCompanyMembersTable.areas,
    })
    .from(b2bCompanyMembersTable)
    .where(
      and(
        eq(b2bCompanyMembersTable.businessProfileId, tenantId),
        eq(b2bCompanyMembersTable.clerkUserId, userId),
        eq(b2bCompanyMembersTable.status, "active"),
      ),
    )
    .limit(2);

  const role = resolveFleetTenantRole(userId, tenantId, profile, memberships);
  if (!role) {
    // No founder allowlist override: internal MMT authority is not tenant
    // membership in a separate WelatTR business.
    res.status(404).json({ error: "İşletme veya erişim bulunamadı." });
    return null;
  }

  return { userId, tenantId, role };
}

export function isFleetTenantWriter(role: FleetTenantRole) {
  return role === "owner" || role === "admin" || role === "manager";
}
