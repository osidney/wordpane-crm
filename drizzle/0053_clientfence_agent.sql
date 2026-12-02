ALTER TABLE clientfence_connection ADD COLUMN agent_tools jsonb NOT NULL DEFAULT '[]'::jsonb;
