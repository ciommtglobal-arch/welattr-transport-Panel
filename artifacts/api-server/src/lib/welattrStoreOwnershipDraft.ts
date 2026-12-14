/**
 * Offline-only ownership policy draft for a future tenant-owned WelatTR store.
 * No route imports this module and it performs no Clerk, database, or network
 * access. Keep it separate until the schema and production route are approved.
 */
export type StoreDraftRole = "owner" | "admin" | "manager" | "member";

export type StoreDraftScope = {
  userId: string;
  tenantId: number;
  companyId: number;
  profileStatus: string;
  membershipStatus: string;
  role: StoreDraftRole;
  areas: readonly string[];
};

export type StoreDraftRecord = {
  id: number;
  /** Independent store workspace identity; never accepted from request bodies. */
  tenantId: number;
  /** Owning verified business-profile identity from active membership. */
  companyId: number;
  storeCode: string;
  name: string;
  status: "draft" | "active" | "suspended";
  createdByUserId: string;
};

export type StoreDraftInput = Record<string, unknown>;

const CREATE_FIELDS = new Set(["storeCode", "name"]);
const UPDATE_FIELDS = new Set(["name", "status"]);
const STORE_STATUSES = new Set(["draft", "active", "suspended"]);

function hasVerifiedActiveScope(scope: StoreDraftScope | null): scope is StoreDraftScope {
  return Boolean(
    scope &&
      scope.userId.trim() &&
      Number.isSafeInteger(scope.tenantId) &&
      scope.tenantId > 0 &&
      Number.isSafeInteger(scope.companyId) &&
      scope.companyId > 0 &&
      scope.profileStatus === "verified" &&
      scope.membershipStatus === "active",
  );
}

function canManageStores(scope: StoreDraftScope): boolean {
  return scope.role === "owner" ||
    scope.role === "admin" ||
    (scope.role === "manager" && scope.areas.includes("store"));
}

export function canReadStoreDraft(
  scope: StoreDraftScope | null,
  record: StoreDraftRecord,
): boolean {
  return hasVerifiedActiveScope(scope) &&
    record.tenantId === scope.tenantId &&
    record.companyId === scope.companyId;
}

export function canWriteStoreDraft(
  scope: StoreDraftScope | null,
  record: StoreDraftRecord,
): boolean {
  return canReadStoreDraft(scope, record) && canManageStores(scope!);
}

/**
 * Returns a proposed record only when the tenant and creator come from the
 * already-validated server scope. Client-supplied ownership fields are rejected.
 */
export function createStoreDraft(
  scope: StoreDraftScope | null,
  input: StoreDraftInput,
): Omit<StoreDraftRecord, "id"> | null {
  if (!hasVerifiedActiveScope(scope) || !canManageStores(scope)) return null;
  if (Object.keys(input).some((key) => !CREATE_FIELDS.has(key))) return null;

  const storeCode = typeof input.storeCode === "string" ? input.storeCode.trim() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!storeCode || storeCode.length > 64 || !name || name.length > 160) return null;

  return {
    tenantId: scope.tenantId,
    companyId: scope.companyId,
    storeCode: storeCode.toUpperCase(),
    name,
    status: "draft",
    createdByUserId: scope.userId,
  };
}

/**
 * Mock policy for future updates: object tenant must match the validated
 * membership, and tenant/creator identifiers are never mutable from a patch.
 */
export function updateStoreDraft(
  scope: StoreDraftScope | null,
  record: StoreDraftRecord,
  patch: StoreDraftInput,
): StoreDraftRecord | null {
  if (!canWriteStoreDraft(scope, record)) return null;
  if (Object.keys(patch).length === 0 || Object.keys(patch).some((key) => !UPDATE_FIELDS.has(key))) {
    return null;
  }

  const nextName = patch.name === undefined
    ? record.name
    : typeof patch.name === "string" ? patch.name.trim() : "";
  const nextStatus = patch.status === undefined ? record.status : patch.status;
  if (!nextName || nextName.length > 160 || typeof nextStatus !== "string" || !STORE_STATUSES.has(nextStatus)) {
    return null;
  }

  return { ...record, name: nextName, status: nextStatus as StoreDraftRecord["status"] };
}
