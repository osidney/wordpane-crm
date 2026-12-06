-- Corrige nomes espanhóis herdados sem mudar a posição ou o tipo das etapas.
UPDATE pipeline_stage AS etapa
SET name = idioma.pt
FROM (VALUES
  ('Nuevo', 'Novo'),
  ('En conversación', 'Em conversa'),
  ('Interesado', 'Interessado'),
  ('Ganado', 'Ganho')
) AS idioma(es, pt)
WHERE etapa.name = idioma.es;
--> statement-breakpoint
UPDATE lead_stage_event
SET
  from_stage_name = CASE from_stage_name
    WHEN 'Nuevo' THEN 'Novo'
    WHEN 'En conversación' THEN 'Em conversa'
    WHEN 'Interesado' THEN 'Interessado'
    WHEN 'Ganado' THEN 'Ganho'
    ELSE from_stage_name
  END,
  to_stage_name = CASE to_stage_name
    WHEN 'Nuevo' THEN 'Novo'
    WHEN 'En conversación' THEN 'Em conversa'
    WHEN 'Interesado' THEN 'Interessado'
    WHEN 'Ganado' THEN 'Ganho'
    ELSE to_stage_name
  END
WHERE from_stage_name IN ('Nuevo', 'En conversación', 'Interesado', 'Ganado')
   OR to_stage_name IN ('Nuevo', 'En conversación', 'Interesado', 'Ganado');
