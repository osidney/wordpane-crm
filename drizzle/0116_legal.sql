CREATE TABLE legal_case (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE RESTRICT,
  creator_id text NOT NULL,
  responsible_id text REFERENCES member(id) ON DELETE SET NULL,
  conversation_id text REFERENCES conversation(id) ON DELETE SET NULL,
  lead_id text REFERENCES lead(id) ON DELETE SET NULL,
  mail_thread_id text REFERENCES crm_mail_thread(id) ON DELETE SET NULL,
  proposal_id uuid REFERENCES crm_proposal(id) ON DELETE SET NULL,
  title text NOT NULL,
  practice text NOT NULL,
  source text NOT NULL CHECK (source IN ('whatsapp','email','site','referral','phone','other')),
  stage text NOT NULL DEFAULT 'intake' CHECK (stage IN ('intake','review','consultation','engagement','active','closed','declined')),
  conflict_reviewed_at timestamptz,
  conflict_reviewed_by text,
  process_number text NOT NULL DEFAULT '',
  internal_summary text NOT NULL DEFAULT '',
  portal_title text NOT NULL DEFAULT '',
  portal_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,id)
);
CREATE INDEX legal_case_org_stage_idx ON legal_case(organization_id,stage,updated_at DESC);
CREATE INDEX legal_case_contact_idx ON legal_case(organization_id,contact_id);
CREATE UNIQUE INDEX legal_intake_conversation_idx ON legal_case(organization_id,conversation_id)
  WHERE conversation_id IS NOT NULL AND stage NOT IN ('closed','declined');
CREATE TABLE legal_case_access (
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  PRIMARY KEY (case_id,member_id),
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
CREATE TABLE legal_party (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  name text NOT NULL,
  name_key text NOT NULL,
  document_hash text,
  role text NOT NULL CHECK (role IN ('client','opposing','related')),
  UNIQUE(case_id, name_key, role),
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX legal_party_check_idx ON legal_party(organization_id,name_key);
CREATE INDEX legal_party_document_idx ON legal_party(organization_id,document_hash) WHERE document_hash IS NOT NULL;
CREATE TABLE legal_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('consultation','hearing','deadline','followup')),
  title text NOT NULL,
  occurs_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','confirmed','done','cancelled')),
  shared boolean NOT NULL DEFAULT false,
  task_id uuid REFERENCES crm_task(id) ON DELETE SET NULL,
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX legal_event_agenda_idx ON legal_event(organization_id,occurs_at) WHERE state='confirmed';
CREATE TABLE legal_update (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  body text NOT NULL,
  shared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
CREATE TABLE legal_document (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  filename text NOT NULL,
  content jsonb NOT NULL,
  uploaded_by text NOT NULL CHECK (uploaded_by IN ('staff','client')),
  shared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
CREATE TABLE legal_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id text NOT NULL,
  case_id uuid NOT NULL,
  actor text NOT NULL,
  action text NOT NULL,
  record_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,case_id) REFERENCES legal_case(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX legal_audit_case_idx ON legal_audit(case_id,id DESC);
--> statement-breakpoint
CREATE FUNCTION legal_can_read(item legal_case, viewer text, owner_override boolean)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT owner_override OR EXISTS (
    SELECT 1 FROM member m WHERE m.organization_id=item.organization_id AND m.user_id=viewer
      AND (item.creator_id=viewer OR item.responsible_id=m.id OR EXISTS (
        SELECT 1 FROM legal_case_access a WHERE a.organization_id=item.organization_id AND a.case_id=item.id AND a.member_id=m.id
      ))
  )
$$;
