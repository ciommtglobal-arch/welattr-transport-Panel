-- CIO-authorized development-only additive migration. Never run at app startup.
-- Apply in one transaction through the verified internal helium/heliumdb connection.
DO $$
BEGIN
  IF current_database() <> 'heliumdb' THEN
    RAISE EXCEPTION 'DEVELOPMENT_DATABASE_REQUIRED';
  END IF;
  IF to_regclass('public.founder_follow_up_versions') IS NULL THEN
    RAISE EXCEPTION 'FOLLOW_UP_SCHEMA_REQUIRED';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.ai_tasks (
  task_id UUID PRIMARY KEY,
  source TEXT NOT NULL,
  assigned_agent TEXT NOT NULL DEFAULT 'gemini',
  task_type TEXT NOT NULL,
  prompt TEXT NOT NULL,
  context JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'QUEUED'
    CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED')),
  result TEXT,
  error_code TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ai_tasks_queue_idx
  ON public.ai_tasks (assigned_agent, status, created_at);
CREATE INDEX IF NOT EXISTS ai_tasks_created_at_idx ON public.ai_tasks (created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_task_events (
  event_id UUID PRIMARY KEY,
  task_id UUID NOT NULL REFERENCES public.ai_tasks(task_id),
  actor TEXT NOT NULL,
  event_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ai_task_events_task_idx ON public.ai_task_events (task_id, created_at);
