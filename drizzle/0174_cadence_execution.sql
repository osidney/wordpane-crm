CREATE TABLE prospect_cadence_execution (
 id uuid PRIMARY KEY, organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 company_id uuid NOT NULL, started_at timestamptz NOT NULL, due timestamptz NOT NULL,
 channel text NOT NULL CHECK(channel IN ('email','whatsapp','call')),
 actor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organization_id,company_id,started_at,due),
 FOREIGN KEY(organization_id,company_id) REFERENCES prospect_company(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE wa_campaign_job ADD COLUMN prospect_cadence boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE crm_mail_message ADD COLUMN prospect_cadence boolean NOT NULL DEFAULT false;

--> statement-breakpoint
ALTER FUNCTION crm_cadence_stop(prospect_company) RENAME TO crm_cadence_company_stop;
--> statement-breakpoint
CREATE FUNCTION crm_cadence_stop(c prospect_company) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT coalesce(crm_cadence_company_stop(c),CASE WHEN EXISTS (
    SELECT 1 FROM prospect_cadence_execution e JOIN wa_campaign_job j
    ON j.organization_id=e.organization_id AND j.campaign_id=e.id
    WHERE e.organization_id=c.organization_id AND e.company_id=c.id AND e.started_at=c.cadence_started_at
    AND e.channel='whatsapp' AND j.prospect_cadence AND j.replied>=e.started_at
 ) THEN 'Resposta recebida' END)
$$;
