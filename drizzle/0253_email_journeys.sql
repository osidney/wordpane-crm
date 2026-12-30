CREATE TABLE email_marketing_journeys (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id text NOT NULL,
  name text NOT NULL,
  config jsonb NOT NULL,
  active boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id, id)
);
--> statement-breakpoint
CREATE INDEX email_journey_source_label
  ON email_marketing_journeys(organization_id, (config->>'tag')) WHERE active;
--> statement-breakpoint
CREATE TABLE email_marketing_journey_runs (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  journey_id uuid NOT NULL,
  version integer NOT NULL,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  job_id text,
  state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','waiting','done','skipped','error')),
  summary text NOT NULL DEFAULT 'Aguardando envio',
  attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  once_only boolean NOT NULL,
  PRIMARY KEY(organization_id,id),
  FOREIGN KEY(organization_id,journey_id) REFERENCES email_marketing_journeys(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX email_journey_once
  ON email_marketing_journey_runs(organization_id,journey_id,contact_id)
  WHERE once_only AND state NOT IN ('skipped','error');
--> statement-breakpoint
CREATE INDEX email_journey_history
  ON email_marketing_journey_runs(organization_id,journey_id,created_at DESC);
--> statement-breakpoint
CREATE INDEX email_journey_queue
  ON email_marketing_journey_runs(next_at) WHERE state IN ('queued','waiting');
--> statement-breakpoint
-- Apenas novas aplicações. Não inicia fluxos por migração de etiqueta
-- ou pelo ramo de saída de outra automação de e-mail.
CREATE FUNCTION email_marketing_capture_label() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.added OR NEW.actor LIKE 'merge:%' OR NEW.actor LIKE 'workflow:email:%' THEN RETURN NEW; END IF;
  INSERT INTO email_marketing_journey_runs(organization_id,journey_id,version,contact_id,once_only)
    SELECT j.organization_id,j.id,j.version,NEW.contact_id,(j.config->>'once')::boolean
    FROM email_marketing_journeys j
    JOIN contact c ON c.organization_id=j.organization_id AND c.id=NEW.contact_id
    WHERE j.organization_id=NEW.organization_id AND j.active AND j.config->>'tag'=NEW.label_id::text
      AND c.archived_at IS NULL
      AND (j.config->>'once'='false' OR NOT EXISTS(
        SELECT FROM email_marketing_journey_runs r WHERE r.organization_id=j.organization_id
          AND r.journey_id=j.id AND r.contact_id=NEW.contact_id AND r.state NOT IN ('skipped','error')
      ))
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER email_marketing_trigger AFTER INSERT ON crm_label_history
  FOR EACH ROW EXECUTE FUNCTION email_marketing_capture_label();
