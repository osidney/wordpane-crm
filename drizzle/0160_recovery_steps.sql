-- O cliente postgres-js podia serializar novamente o JSON já convertido em texto.
-- Corrige apenas sequências reconhecíveis. Não reativa envios antigos.
DO $$
DECLARE
  item record;
  decoded jsonb;
BEGIN
  FOR item IN
    SELECT organization_id, id, steps, true AS is_rule FROM followup_rule WHERE jsonb_typeof(steps)='string'
    UNION ALL
    SELECT organization_id, id, steps, false FROM followup_run WHERE jsonb_typeof(steps)='string'
  LOOP
    BEGIN
      decoded := (item.steps #>> '{}')::jsonb;
    EXCEPTION WHEN invalid_text_representation THEN
      CONTINUE;
    END;
    IF jsonb_typeof(decoded) IS DISTINCT FROM 'array' THEN CONTINUE; END IF;
    IF jsonb_array_length(decoded) NOT BETWEEN 1 AND 3 OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(decoded) step
      WHERE COALESCE(step->>'mode','') NOT IN ('manual','review','automatic','message')
        OR COALESCE(step->>'hours','') !~ '^[1-9][0-9]{0,2}$'
    ) THEN CONTINUE; END IF;
    IF item.is_rule THEN
      UPDATE followup_rule SET steps=decoded, starts_at=now()
        WHERE organization_id=item.organization_id AND id=item.id AND steps=item.steps;
    ELSE
      UPDATE followup_run SET steps=decoded
        WHERE organization_id=item.organization_id AND id=item.id AND steps=item.steps;
    END IF;
  END LOOP;
END $$;
