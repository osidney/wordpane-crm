CREATE TABLE commerce_template (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL, body text NOT NULL, revision integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id,id)
);
--> statement-breakpoint
CREATE TABLE commerce_plan (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  data jsonb NOT NULL, published boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id,id)
);
--> statement-breakpoint
CREATE TABLE commerce_contract (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE RESTRICT,
  plan_id text NOT NULL, external_id text,
  state text NOT NULL CHECK (state IN ('requested','pending','accepted','active','cancelled','ended')),
  starts_on date NOT NULL, ends_on date NOT NULL, minimum_until date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz,
  body text NOT NULL, body_hash text NOT NULL, snapshot jsonb NOT NULL,
  evidence jsonb, parent_id text, is_renewal boolean NOT NULL DEFAULT false,
  CHECK (starts_on<=minimum_until AND minimum_until<=ends_on),
  CHECK ((accepted_at IS NULL)=(evidence IS NULL)),
  CHECK (state NOT IN ('active','accepted') OR accepted_at IS NOT NULL),
  UNIQUE(organization_id,id),
  FOREIGN KEY(organization_id,plan_id) REFERENCES commerce_plan(organization_id,id),
  FOREIGN KEY(organization_id,parent_id) REFERENCES commerce_contract(organization_id,id)
);
--> statement-breakpoint
CREATE INDEX commerce_by_contact ON commerce_contract(organization_id,contact_id,created_at DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX commerce_pending_plan ON commerce_contract(organization_id,contact_id,plan_id) WHERE state IN ('requested','pending') AND external_id IS NULL AND parent_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX commerce_existing_order ON commerce_contract(organization_id,contact_id,external_id) WHERE state NOT IN ('ended','cancelled') AND external_id IS NOT NULL AND parent_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX commerce_single_renewal ON commerce_contract(organization_id,parent_id) WHERE is_renewal;
--> statement-breakpoint
CREATE TABLE commerce_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id text NOT NULL, contract_id text NOT NULL, state text NOT NULL, actor text, at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(organization_id,contract_id) REFERENCES commerce_contract(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX commerce_history_events ON commerce_history(organization_id,contract_id,id);
--> statement-breakpoint
CREATE FUNCTION commerce_track() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.accepted_at IS NOT NULL AND
    (to_jsonb(OLD)-'state') IS DISTINCT FROM (to_jsonb(NEW)-'state') THEN
   RAISE EXCEPTION 'O conteúdo de um contrato aceito é imutável';
 END IF;
 IF TG_OP='INSERT' OR OLD.state IS DISTINCT FROM NEW.state THEN
   INSERT INTO commerce_history(organization_id,contract_id,state,actor)
     VALUES (NEW.organization_id,NEW.id,NEW.state,nullif(current_setting('commerce.actor',true),''));
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER commerce_audit AFTER INSERT OR UPDATE ON commerce_contract FOR EACH ROW EXECUTE FUNCTION commerce_track();
