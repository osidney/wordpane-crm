-- Apenas o vínculo. Chamados e respostas permanecem na Área de Clientes.
CREATE TABLE "platform_support_destination" (
  "organization_id" text PRIMARY KEY REFERENCES "organization"("id") ON DELETE CASCADE,
  "installation_id" uuid NOT NULL,
  "origin" text NOT NULL,
  "grant_id" uuid NOT NULL,
  "owner_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "owner_fingerprint" text NOT NULL,
  "issued_at" timestamp NOT NULL
);
