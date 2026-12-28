-- A primeira negociação continua no cadastro original para as integrações existentes.
CREATE TABLE prospect_deal (
  organization_id text NOT NULL,
  company_id uuid NOT NULL,
  contact_id text NOT NULL,
  lead_id text NOT NULL,
  search_id uuid,
  service text NOT NULL CHECK (btrim(service) <> ''),
  converted_at timestamptz NOT NULL DEFAULT now(),
  actor_id text REFERENCES "user"(id) ON DELETE SET NULL,
  PRIMARY KEY (organization_id, lead_id),
  FOREIGN KEY (organization_id, company_id) REFERENCES prospect_company(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, contact_id, lead_id) REFERENCES lead(organization_id,contact_id,id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (organization_id, search_id, company_id) REFERENCES prospect_discovery(organization_id,search_id,company_id) ON DELETE SET NULL (search_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX prospect_deal_company_service ON prospect_deal
  (organization_id, company_id, lower(btrim(service)));
--> statement-breakpoint
CREATE INDEX prospect_deal_search ON prospect_deal (organization_id, search_id, converted_at);
--> statement-breakpoint
INSERT INTO prospect_deal (organization_id, company_id, contact_id, lead_id, search_id, service, converted_at)
SELECT p.organization_id, p.id, p.contact_id, p.lead_id, d.search_id,
       coalesce(nullif(btrim(l.service_name),''),nullif(btrim(d.service),''),'Negociação principal'),
       coalesce(p.converted_at,p.updated_at)
  FROM prospect_company p
  JOIN lead l ON l.organization_id=p.organization_id AND l.contact_id=p.contact_id AND l.id=p.lead_id
  LEFT JOIN LATERAL (
    SELECT service, search_id FROM prospect_discovery
     WHERE organization_id=p.organization_id AND company_id=p.id
       AND (nullif(btrim(l.service_name),'') IS NULL OR lower(btrim(service))=lower(btrim(l.service_name)))
     ORDER BY found_at, search_id LIMIT 1
  ) d ON true;
--> statement-breakpoint
CREATE TABLE prospect_commercial_receipt (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  actor_id text REFERENCES "user"(id) ON DELETE SET NULL,
  fingerprint text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, request_id)
);
