# WelatTR store tenant ownership — local design draft

This document and its adjacent unit tests are an offline proposal only. They do
not add a runtime route, export a Drizzle schema, create a migration, seed data,
or change any MMT/Shopify records.

## Existing boundaries

- `b2b_business_profiles.id` is the tenant ID for the current fleet slice.
- `b2b_company_members` records the Clerk user, active/revoked membership,
  role, and work areas. Fleet access requires one verified profile and one
  active matching membership; the founder allowlist is not a tenant grant.
- `b2b_fleet_assets` already references a business-profile tenant and is
  separate from MMT carrier-capacity records. Its API scopes reads and writes
  by that verified tenant. It has no document upload/path field.
- MMT Shopify/Nexus intake records are keyed by shop domain/order and currently
  have no WelatTR tenant or company-membership binding. Do not infer a WelatTR
  owner or copy MMT data into a new tenant.

## Proposed store schema, not executable SQL

Reuse a verified business-profile ID as the store's tenant key for this
first isolated slice. Keep the existing owner/membership records as the
identity source; do not store a client-selected owner as authority.

```text
b2b_stores
  id                 primary key
  tenant_id          required -> b2b_business_profiles.id, RESTRICT delete
  store_code         required, unique within tenant
  display_name       required
  status             draft | active | suspended
  created_by_user_id required audit identity
  created_at / updated_at
  unique (tenant_id, id)       -- composite parent key

b2b_store_items
  id                 primary key
  tenant_id          required
  store_id           required
  item_code          required, unique within tenant/store
  status             draft | active | archived
  created_by_user_id required audit identity
  created_at / updated_at
  foreign key (tenant_id, store_id) -> b2b_stores(tenant_id, id)

b2b_store_documents (later, only after storage review)
  tenant_id + store_id required
  private object reference and uploader audit
  no public URL; read requires the same verified active membership
```

## Required request policy

1. Resolve the signed-in Clerk subject server-side.
2. Require a verified business profile and exactly one active membership for
   the requested tenant; reject missing, duplicate, revoked, or ambiguous rows.
3. Derive tenant and audit identity from that validated scope, never from body
   ownership fields. Every item query uses both `tenant_id` and `store_id`.
4. Permit writes only to owners/admins, or managers explicitly assigned the
   `store` area. Keep members read-only.
5. Reject cross-tenant object IDs and tenant reassignment before mutation.
6. Keep current MMT operational records, carrier capacity, global Shopify
   catalog, and Nexus intake outside this proposed store schema.

## Gaps and non-goals

- No tenant-scoped store or item table/API/UI currently exists.
- `b2b_business_profiles` currently has a unique owner ID, so one Clerk owner
  cannot create multiple profiles through the current path. Multi-company
  ownership needs a separately reviewed relationship model; do not remove the
  uniqueness rule or migrate existing profiles in this draft.
- `b2b_listings.business_profile_id` is nullable. Its legacy/public listing
  flow is not a substitute for a tenant-owned store catalog.
- No new fleet behavior is proposed here. Existing fleet negative tests remain
  the evidence for fleet authorization; they were not rerun as part of this
  store-only draft.
- Real Clerk sessions, databases, Shopify, storage, migrations, and publishing
  are outside this offline work.
