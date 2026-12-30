-- A identidade da instalação pode chegar antes do cadastro da organização.
-- A linha também serializa a edição local com a troca de controle pelo painel.
CREATE TABLE "crm_platform_branding" (
  "singleton" boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  "installation_id" uuid,
  "revision" bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  "payload_hash" text,
  "identity" jsonb,
  "logo" bytea,
  "favicon" bytea
);
--> statement-breakpoint
INSERT INTO "crm_platform_branding" ("singleton") VALUES (true);
