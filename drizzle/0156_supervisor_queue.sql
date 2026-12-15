CREATE TABLE supervisor_config (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 revision integer NOT NULL,
 config jsonb NOT NULL,
 usage_day text NOT NULL DEFAULT '',
 used integer NOT NULL DEFAULT 0,
 spent integer NOT NULL DEFAULT 0,
 available_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE supervisor_queue (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 turn_id text NOT NULL,
 attempts integer NOT NULL DEFAULT 0,
 state text NOT NULL DEFAULT 'waiting',
 ready_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id, turn_id),
 FOREIGN KEY (organization_id,turn_id) REFERENCES agent_turn(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX supervisor_queue_due ON supervisor_queue(organization_id,state,ready_at);
--> statement-breakpoint
CREATE FUNCTION enqueue_supervisor() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.agent IS NOT NULL AND NEW.state IN ('sent','observed','human','failed','rejected') THEN
   INSERT INTO supervisor_queue(organization_id,turn_id)
    SELECT NEW.organization_id,NEW.id FROM supervisor_config s
     WHERE s.organization_id=NEW.organization_id AND s.config->>'enabled'='true'
       AND s.config->'channels' ? NEW.channel AND s.config->'agents' ? NEW.agent
       AND abs(hashtext(NEW.organization_id||':'||NEW.id)::bigint)%100 < (s.config->>'sample')::integer
       AND EXISTS (SELECT 1 FROM conversation c JOIN message m ON m.organization_id=c.organization_id AND m.conversation_id=c.id WHERE c.organization_id=NEW.organization_id AND c.id=NEW.conversation_id AND NOT c.is_test AND m.id=NEW.message_id AND length(trim(m.text))>0)
    ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER agent_turn_supervisor AFTER INSERT OR UPDATE OF state ON agent_turn
 FOR EACH ROW EXECUTE FUNCTION enqueue_supervisor();
