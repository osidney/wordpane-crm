-- Banco local de demonstração com negociação e dois funis. Não persiste alterações.
BEGIN;
DO $$
DECLARE
  deal lead%ROWTYPE;
  original uuid;
  same_stage text;
  other_stage text;
BEGIN
  SELECT * INTO STRICT deal FROM lead WHERE removed_from_funnel_at IS NULL LIMIT 1;
  SELECT b.id INTO STRICT same_stage FROM pipeline_stage a JOIN pipeline_stage b
    ON a.organization_id=b.organization_id AND a.funnel_id=b.funnel_id AND a.id<>b.id
    WHERE a.id=deal.stage_id AND a.organization_id=deal.organization_id LIMIT 1;
  SELECT b.id INTO STRICT other_stage FROM pipeline_stage a JOIN pipeline_stage b
    ON a.organization_id=b.organization_id AND a.funnel_id<>b.funnel_id
    WHERE a.id=deal.stage_id AND a.organization_id=deal.organization_id LIMIT 1;
  UPDATE lead SET removed_from_funnel_at=now() WHERE id=deal.id;
  ASSERT NOT EXISTS(SELECT 1 FROM funnel_notice WHERE lead_id=deal.id);
  UPDATE lead SET removed_from_funnel_at=NULL WHERE id=deal.id;
  SELECT id INTO STRICT original FROM funnel_notice WHERE lead_id=deal.id;
  UPDATE funnel_notice SET seen_by=ARRAY['demo'] WHERE id=original;
  UPDATE lead SET stage_id=same_stage WHERE id=deal.id;
  ASSERT EXISTS(SELECT 1 FROM funnel_notice WHERE id=original AND 'demo'=ANY(seen_by));
  UPDATE lead SET stage_id=other_stage WHERE id=deal.id;
  ASSERT EXISTS(SELECT 1 FROM funnel_notice WHERE lead_id=deal.id AND id<>original AND cardinality(seen_by)=0);
END $$;
ROLLBACK;
