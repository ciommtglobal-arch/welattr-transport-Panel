-- Review-only draft. Do not apply this file to any database from this task.
-- It adds an empty, business-profile-scoped fleet table; no legacy MMT
-- logistics records are migrated or assigned to a tenant.

CREATE TYPE b2b_fleet_asset_status AS ENUM (
  'active',
  'maintenance',
  'inactive'
);

CREATE TABLE b2b_fleet_assets (
  id serial PRIMARY KEY,
  tenant_id integer NOT NULL
    REFERENCES b2b_business_profiles(id) ON DELETE RESTRICT,
  asset_code text NOT NULL,
  asset_type text NOT NULL,
  registration_reference text,
  make_model text,
  registered_country text,
  payload_capacity_kg numeric(14, 2),
  volume_capacity_m3 numeric(14, 3),
  status b2b_fleet_asset_status NOT NULL DEFAULT 'active',
  notes text,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by_clerk_user_id text NOT NULL,
  updated_by_clerk_user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT b2b_fleet_assets_tenant_code_unique
    UNIQUE (tenant_id, asset_code)
);

CREATE INDEX b2b_fleet_assets_tenant_created_idx
  ON b2b_fleet_assets (tenant_id, created_at DESC);
