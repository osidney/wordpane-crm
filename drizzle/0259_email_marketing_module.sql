-- Apenas empresas que já configuraram ou utilizaram o recurso antes da modularização.
INSERT INTO settings_module (organization_id, module)
SELECT organization_id, 'email_marketing' FROM (
  SELECT organization_id FROM email_marketing_settings
  UNION SELECT organization_id FROM email_marketing_campaigns
  UNION SELECT organization_id FROM email_marketing_templates
  UNION SELECT organization_id FROM email_marketing_lists
  UNION SELECT organization_id FROM email_marketing_consents
  UNION SELECT organization_id FROM email_marketing_suppressions
  UNION SELECT organization_id FROM email_marketing_journeys
) used
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Preserva permissões personalizadas anteriores sem acoplar usos futuros ao WhatsApp.
UPDATE member m SET crm_policy = jsonb_set(
  jsonb_set(m.crm_policy, '{modules,emailMarketing}', '"operate"'::jsonb),
  '{actions}', (m.crm_policy->'actions') || '["createEmailCampaigns","editEmailCampaigns","sendEmailCampaigns","analyzeEmailCampaigns"]'::jsonb
)
WHERE m.crm_policy IS NOT NULL
  AND NOT (m.crm_policy->'modules' ? 'emailMarketing')
  AND m.crm_policy->>'scope'='all' AND m.crm_policy->>'triage'='true'
  AND m.crm_policy#>>'{modules,contacts}'='operate' AND m.crm_policy#>>'{modules,campaigns}'='operate'
  AND m.crm_policy->'actions' ? 'launchCampaigns'
  AND EXISTS (SELECT FROM settings_module sm WHERE sm.organization_id=m.organization_id AND sm.module='email_marketing');
--> statement-breakpoint
CREATE OR REPLACE FUNCTION email_marketing_capture_label() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.added OR NEW.actor LIKE 'merge:%' OR NEW.actor LIKE 'workflow:email:%' THEN RETURN NEW; END IF;
  INSERT INTO email_marketing_journey_runs(organization_id,journey_id,version,contact_id,once_only)
    SELECT j.organization_id,j.id,j.version,NEW.contact_id,(j.config->>'once')::boolean
    FROM email_marketing_journeys j
    JOIN settings_module sm ON sm.organization_id=j.organization_id AND sm.module='email_marketing'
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
