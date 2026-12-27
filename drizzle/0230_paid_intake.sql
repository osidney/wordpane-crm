CREATE TABLE IF NOT EXISTS paid_intake (
  id uuid PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  hook_id text NOT NULL REFERENCES form_hook(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google','meta','tiktok','site')),
  page_id text NOT NULL DEFAULT '',
  form_id text NOT NULL DEFAULT '',
  credentials jsonb NOT NULL,
  last_seen_at timestamptz,
  last_result text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,hook_id,provider,page_id,form_id)
);
