-- PREPARED ONLY. Never run by application startup, build, or deployment.
-- SUPERSEDED for the Neon shared workspace: that target uses existing ai_* tables.
-- Do not apply this file to activate the new pilot or personal assistant.
-- Review the target database and existing public schema before approving execution.
-- These are the two EXISTING canonical memory tables used by the desk, not a
-- second AI task system. JSONB holds provider/conversation metadata additively.
-- IF NOT EXISTS does not repair a different existing schema: stop on drift.
BEGIN;
CREATE TABLE IF NOT EXISTS public.memory_store (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_clerk_user_id text NOT NULL,
  session_key text NOT NULL,
  agent_name text NOT NULL,
  topic text NOT NULL,
  version integer NOT NULL,
  state_data jsonb NOT NULL,
  source_origin text NOT NULL DEFAULT 'mmt_internal',
  original_created_at timestamptz,
  imported_at timestamptz NOT NULL DEFAULT now(),
  agent_identity text NOT NULL DEFAULT 'system',
  verification_status text NOT NULL DEFAULT 'raw_import',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT memory_store_version_positive CHECK (version > 0),
  CONSTRAINT memory_store_verification_status_check CHECK (verification_status IN ('verified','raw_import','estimated'))
);
CREATE UNIQUE INDEX IF NOT EXISTS memory_store_version_unique
  ON public.memory_store (owner_clerk_user_id, session_key, agent_name, topic, version);
CREATE INDEX IF NOT EXISTS memory_store_topic_idx
  ON public.memory_store (owner_clerk_user_id, topic, created_at);
CREATE TABLE IF NOT EXISTS public.memory_counters (
  owner_clerk_user_id text NOT NULL,
  session_key text NOT NULL,
  agent_name text NOT NULL,
  topic text NOT NULL,
  current_version integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_clerk_user_id, session_key, agent_name, topic),
  CONSTRAINT memory_counters_version_nonnegative CHECK (current_version >= 0)
);
COMMIT;
