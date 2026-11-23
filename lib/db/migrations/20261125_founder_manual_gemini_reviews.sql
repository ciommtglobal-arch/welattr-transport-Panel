-- Development only. No provider or Gmail API calls use this table.
DO $$ BEGIN
  IF current_database() <> 'heliumdb' THEN RAISE EXCEPTION 'Development database required'; END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.founder_manual_gemini_reviews (
  owner_id text NOT NULL,
  target_key text NOT NULL,
  review_id uuid NOT NULL,
  packet text NOT NULL CHECK (length(packet) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  response text CHECK (length(response) BETWEEN 1 AND 6000),
  responded_at timestamptz,
  decision text CHECK (decision IN ('approved', 'rejected', 'revision_requested')),
  decided_at timestamptz,
  decided_by text,
  PRIMARY KEY (owner_id, review_id),
  CHECK ((response IS NULL) = (responded_at IS NULL)),
  CHECK ((decision IS NULL AND decided_at IS NULL AND decided_by IS NULL) OR
         (decision IS NOT NULL AND decided_at IS NOT NULL AND decided_by IS NOT NULL AND decided_by = owner_id AND response IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS founder_manual_gemini_reviews_target_idx ON public.founder_manual_gemini_reviews (owner_id, target_key text_pattern_ops, created_at DESC);
