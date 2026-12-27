-- Compare the latest eligible touch across campaigns for each deal.
CREATE INDEX IF NOT EXISTS wa_campaign_last_touch
  ON wa_campaign_job (organization_id, lead_id, sent DESC, id DESC)
  WHERE state = 'sent' AND lead_id IS NOT NULL AND sent IS NOT NULL;
