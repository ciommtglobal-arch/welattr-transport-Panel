-- Apply only to the verified Development database, not production.
CREATE TABLE IF NOT EXISTS public.founder_gmail_intake (
  owner_id text NOT NULL,
  mailbox_key text NOT NULL,
  message_id text NOT NULL,
  sender text NOT NULL,
  subject text NOT NULL,
  received_at timestamptz NOT NULL,
  case_id uuid,
  status text NOT NULL DEFAULT 'pending_manual',
  audit jsonb NOT NULL,
  PRIMARY KEY (owner_id, mailbox_key, message_id),
  CHECK (status = 'pending_manual')
);
CREATE INDEX IF NOT EXISTS founder_gmail_intake_received_idx
  ON public.founder_gmail_intake (owner_id, mailbox_key, received_at DESC);
