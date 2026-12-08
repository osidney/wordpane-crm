CREATE TABLE legal_process (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  number text NOT NULL DEFAULT '',
  court text NOT NULL DEFAULT '',
  label text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('judicial','extrajudicial')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,case_id,id),
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX legal_process_case_number_idx ON legal_process(organization_id,case_id,number) WHERE number<>'';
INSERT INTO legal_process(organization_id,case_id,number,label,kind)
SELECT organization_id,id,regexp_replace(process_number,'[^0-9]','','g'),'Processo principal','judicial'
FROM legal_case WHERE regexp_replace(process_number,'[^0-9]','','g') ~ '^[0-9]{20}$';
--> statement-breakpoint
ALTER TABLE legal_event
  ADD COLUMN process_id uuid,
  ADD COLUMN assigned_id text REFERENCES member(id) ON DELETE SET NULL,
  ADD COLUMN deadline_source text,
  ADD COLUMN publication_at timestamptz,
  ADD COLUMN internal_due_at timestamptz,
  ADD COLUMN confirmed_by text REFERENCES "user"(id) ON DELETE SET NULL,
  ADD COLUMN confirmed_at timestamptz,
  ADD COLUMN second_review boolean NOT NULL DEFAULT false,
  ADD COLUMN reviewed_by text REFERENCES "user"(id) ON DELETE SET NULL,
  ADD COLUMN reviewed_at timestamptz,
  ADD FOREIGN KEY (organization_id,case_id,process_id) REFERENCES legal_process(organization_id,case_id,id);
CREATE INDEX legal_deadlines_queue_idx ON legal_event(organization_id,occurs_at)
WHERE kind='deadline' AND state IN ('pending','confirmed');
--> statement-breakpoint
CREATE TABLE legal_document_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  title text NOT NULL,
  instructions text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','received','correction','approved')),
  document_id uuid REFERENCES legal_document(id) ON DELETE SET NULL,
  review_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX legal_document_request_case_idx ON legal_document_request(organization_id,case_id,created_at);
--> statement-breakpoint
CREATE TABLE legal_case_entry (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('expense','time')),
  description text NOT NULL,
  amount_cents integer CHECK (amount_cents>0),
  minutes integer CHECK (minutes>0),
  reimbursable boolean NOT NULL DEFAULT false,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  actor_id text NOT NULL,
  CHECK ((kind='expense' AND amount_cents IS NOT NULL AND minutes IS NULL) OR
         (kind='time' AND minutes IS NOT NULL AND amount_cents IS NULL AND NOT reimbursable)),
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX legal_case_entry_case_idx ON legal_case_entry(organization_id,case_id,recorded_at DESC);
--> statement-breakpoint
CREATE TABLE legal_integration (
  organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  datajud_key jsonb,
  signature_token jsonb,
  signature_sandbox boolean NOT NULL DEFAULT true
);
CREATE TABLE legal_process_movement (
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  process_id uuid NOT NULL,
  source_key text NOT NULL,
  title text NOT NULL,
  occurred_at timestamptz NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (process_id,source_key),
  FOREIGN KEY (organization_id,case_id,process_id) REFERENCES legal_process(organization_id,case_id,id) ON DELETE CASCADE
);
CREATE TABLE legal_signature (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  document_id uuid NOT NULL REFERENCES legal_document(id) ON DELETE CASCADE,
  signed_document_id uuid REFERENCES legal_document(id) ON DELETE SET NULL,
  provider_id text,
  state text NOT NULL CHECK (state IN ('sending','pending','signed','rejected','uncertain','archived')),
  sandbox boolean NOT NULL DEFAULT true,
  evidence jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id,document_id),
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
