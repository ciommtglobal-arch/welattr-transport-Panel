-- Development only; guarded application route does not accept deployed runtimes.
CREATE TABLE IF NOT EXISTS public.founder_follow_up_versions (
  owner_clerk_user_id text NOT NULL,
  record_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  event jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_clerk_user_id, record_id, version)
);
