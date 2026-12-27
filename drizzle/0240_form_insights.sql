-- A versão 1 de um formulário já publicado é o primeiro estado conhecido.
-- Não atribuímos a ela eventos anteriores nem uma data de publicação fictícia.
CREATE TABLE form_publication (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  hook_id text NOT NULL REFERENCES form_hook(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  design jsonb NOT NULL,
  published_at timestamp,
  PRIMARY KEY (organization_id, hook_id, version)
);
--> statement-breakpoint
INSERT INTO form_publication (organization_id, hook_id, version, design)
SELECT organization_id, id, 1, published FROM form_hook WHERE published IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION capture_form_publication() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  prior form_publication%ROWTYPE;
BEGIN
  SELECT * INTO prior FROM form_publication
    WHERE organization_id = NEW.organization_id AND hook_id = NEW.id
    ORDER BY version DESC LIMIT 1;
  IF prior.design IS DISTINCT FROM NEW.published THEN
    INSERT INTO form_publication (organization_id, hook_id, version, design, published_at)
    VALUES (NEW.organization_id, NEW.id, coalesce(prior.version, 0) + 1, NEW.published, now());
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER form_publication_changed
AFTER INSERT OR UPDATE OF published ON form_hook
FOR EACH ROW WHEN (NEW.published IS NOT NULL)
EXECUTE FUNCTION capture_form_publication();
--> statement-breakpoint
-- Contagens sem identificação de visitante. A origem é uma categoria fechada.
CREATE TABLE form_view_counts (
  organization_id text NOT NULL,
  hook_id text NOT NULL,
  version integer NOT NULL,
  source varchar(24) NOT NULL,
  views bigint NOT NULL CHECK (views > 0),
  PRIMARY KEY (organization_id, hook_id, version, source),
  FOREIGN KEY (organization_id, hook_id, version)
    REFERENCES form_publication(organization_id, hook_id, version) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE form_answer
  ADD COLUMN traffic_source varchar(24),
  ADD COLUMN form_version integer,
  ADD FOREIGN KEY (organization_id, hook_id, form_version)
    REFERENCES form_publication(organization_id, hook_id, version) ON DELETE CASCADE;
