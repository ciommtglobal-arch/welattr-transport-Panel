import { describe, expect, it } from "vitest";
import {
  canReadStoreDraft,
  canWriteStoreDraft,
  createStoreDraft,
  updateStoreDraft,
  type StoreDraftRecord,
  type StoreDraftScope,
} from "./welattrStoreOwnershipDraft";

const tenantAScope: StoreDraftScope = {
  userId: "mock-user-a",
  tenantId: 10,
  companyId: 100,
  profileStatus: "verified",
  membershipStatus: "active",
  role: "owner",
  areas: ["store"],
};

const tenantAStore: StoreDraftRecord = {
  id: 101,
  tenantId: 10,
  companyId: 100,
  storeCode: "A-STORE",
  name: "Mock tenant A store",
  status: "active",
  createdByUserId: "mock-user-a",
};

const tenantBStore: StoreDraftRecord = {
  id: 202,
  tenantId: 20,
  companyId: 200,
  storeCode: "B-STORE",
  name: "Mock tenant B store",
  status: "active",
  createdByUserId: "mock-user-b",
};

describe("WelatTR store ownership draft (pure offline policy)", () => {
  it("denies missing, unverified, or inactive membership scopes", () => {
    expect(canReadStoreDraft(null, tenantAStore)).toBe(false);
    expect(canWriteStoreDraft(null, tenantAStore)).toBe(false);
    expect(canReadStoreDraft({ ...tenantAScope, profileStatus: "pending" }, tenantAStore)).toBe(false);
    expect(canWriteStoreDraft({ ...tenantAScope, membershipStatus: "revoked" }, tenantAStore)).toBe(false);
  });

  it("denies cross-tenant reads and writes, including a foreign object ID", () => {
    expect(canReadStoreDraft(tenantAScope, tenantBStore)).toBe(false);
    expect(canWriteStoreDraft(tenantAScope, tenantBStore)).toBe(false);
    expect(updateStoreDraft(tenantAScope, tenantBStore, { status: "suspended" })).toBeNull();
    expect(tenantBStore.status).toBe("active");
  });

  it("denies a mismatched company binding even when the tenant ID matches", () => {
    const otherCompanyStore = { ...tenantAStore, companyId: 200 };
    expect(canReadStoreDraft(tenantAScope, otherCompanyStore)).toBe(false);
    expect(canWriteStoreDraft(tenantAScope, otherCompanyStore)).toBe(false);
    expect(updateStoreDraft(tenantAScope, otherCompanyStore, { status: "suspended" })).toBeNull();
  });

  it("allows an owner to access only their own verified tenant store", () => {
    expect(canReadStoreDraft(tenantAScope, tenantAStore)).toBe(true);
    expect(canWriteStoreDraft(tenantAScope, tenantAStore)).toBe(true);
  });

  it("limits manager writes to an explicit store area", () => {
    const logisticsManager = { ...tenantAScope, role: "manager" as const, areas: ["logistics"] };
    const storeManager = { ...tenantAScope, role: "manager" as const, areas: ["store"] };
    expect(canReadStoreDraft(logisticsManager, tenantAStore)).toBe(true);
    expect(canWriteStoreDraft(logisticsManager, tenantAStore)).toBe(false);
    expect(canWriteStoreDraft(storeManager, tenantAStore)).toBe(true);
  });

  it("derives tenant and creator from the validated scope and rejects client ownership fields", () => {
    expect(createStoreDraft(tenantAScope, {
      storeCode: " a-shop ",
      name: " Independent shop ",
    })).toEqual({
      tenantId: 10,
      companyId: 100,
      storeCode: "A-SHOP",
      name: "Independent shop",
      status: "draft",
      createdByUserId: "mock-user-a",
    });
    expect(createStoreDraft(tenantAScope, {
      storeCode: "B-SHOP",
      name: "Attempted reassignment",
      tenantId: 20,
      companyId: 200,
      createdByUserId: "mock-user-b",
    })).toBeNull();
  });

  it("rejects tenant reassignment and preserves object ownership on update", () => {
    expect(updateStoreDraft(tenantAScope, tenantAStore, {
      status: "suspended",
      tenantId: 20,
      companyId: 200,
    })).toBeNull();
    expect(updateStoreDraft(tenantAScope, tenantAStore, {
      status: "suspended",
    })).toEqual({ ...tenantAStore, status: "suspended" });
    expect(tenantAStore.status).toBe("active");
  });

  it("rejects member writes even when the member can read the tenant record", () => {
    const memberScope = { ...tenantAScope, role: "member" as const };
    expect(canReadStoreDraft(memberScope, tenantAStore)).toBe(true);
    expect(canWriteStoreDraft(memberScope, tenantAStore)).toBe(false);
    expect(createStoreDraft(memberScope, { storeCode: "NOPE", name: "No write" })).toBeNull();
  });
});
