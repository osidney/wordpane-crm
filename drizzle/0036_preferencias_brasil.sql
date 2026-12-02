-- Preserve o MXN implícito da versão anterior onde já existem valores comerciais.
-- Metadados livres ou malformados de outra aplicação não devem impedir o upgrade.
DO $$
DECLARE
  org record;
  meta jsonb;
  brand jsonb;
BEGIN
  FOR org IN SELECT o.id, o.metadata FROM organization o
    WHERE EXISTS (SELECT 1 FROM lead l WHERE l.organization_id = o.id AND l.amount_cents IS NOT NULL)
  LOOP
    meta := CASE WHEN org.metadata IS JSON OBJECT THEN org.metadata::jsonb ELSE '{}'::jsonb END;
    brand := CASE WHEN jsonb_typeof(meta->'branding') = 'object' THEN meta->'branding' ELSE '{}'::jsonb END;
    IF NULLIF(brand->>'currency','') IS NULL THEN
      IF org.metadata IS NULL OR org.metadata IS JSON OBJECT THEN
        UPDATE organization SET metadata = jsonb_set(meta, '{branding}', brand || '{"currency":"MXN"}')::text WHERE id = org.id;
      END IF;
      UPDATE lead SET currency = 'MXN' WHERE organization_id = org.id AND amount_cents IS NOT NULL AND currency IS NULL;
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
-- Somente o funil inicial completo e sem negócios recebe os rótulos traduzidos.
WITH originais AS (
  SELECT organization_id
  FROM pipeline_stage
  GROUP BY organization_id
  HAVING array_agg(name ORDER BY position) = ARRAY['Nuevo','En conversación','Interesado','Cliente','Perdido']
     AND array_agg(kind ORDER BY position) = ARRAY['open','open','open','won','lost']
     AND array_agg(position ORDER BY position) = ARRAY[0,1,2,3,4]
)
UPDATE pipeline_stage stage SET name = trad.nome
FROM originais, (VALUES (0,'Novo'),(1,'Em conversa'),(2,'Interessado')) AS trad(pos,nome)
WHERE stage.organization_id = originais.organization_id AND stage.position = trad.pos
  AND NOT EXISTS (SELECT 1 FROM lead WHERE organization_id = stage.organization_id);
--> statement-breakpoint
ALTER TABLE calendar_settings ALTER COLUMN timezone SET DEFAULT 'America/Sao_Paulo';
