ALTER TABLE clientfence_connection ADD COLUMN resolution_delay_minutes integer
  CHECK (resolution_delay_minutes BETWEEN 5 AND 120);
--> statement-breakpoint
ALTER TABLE portal_case ADD COLUMN resolution_asked_at timestamp, ADD COLUMN resolution_reply_id text;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION portal_receive() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settings clientfence_connection%ROWTYPE; current_case portal_case%ROWTYPE; answer text; accepted text; resolution_answer text;
BEGIN
 IF NEW.direction <> 'in' OR coalesce(NEW.interactive_reply_id,'') LIKE 'wp-csat-%' THEN RETURN NEW; END IF;
 SELECT f.* INTO settings FROM conversation c JOIN clientfence_connection f ON f.organization_id=c.organization_id
 WHERE c.id=NEW.conversation_id AND c.channel='whatsapp' AND NOT c.is_test AND f.enabled AND (f.helpdesk_id IS NOT NULL OR f.sale_products <> '[]');
 IF NOT FOUND THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.conversation_id,0));
 answer:=lower(trim(regexp_replace(coalesce(NEW.text,''),'[.!?]+$','','g')));
 IF NEW.interactive_reply_id ~ '^wp-offer-[a-f0-9]{12}$' THEN
   answer:='confirmar '||substr(NEW.interactive_reply_id,10);
 END IF;
 IF answer ~ '^confirmar [a-f0-9]{12}$' THEN
   UPDATE portal_offer SET state='accepted' WHERE conversation_id=NEW.conversation_id AND base_url=settings.base_url AND state='offered'
   AND code=split_part(answer,' ',2) AND created > now()-interval '30 minutes' AND settings.sale_products @> to_jsonb(ARRAY[product_id]) RETURNING code INTO accepted;
   RETURN NEW;
 END IF;
 IF settings.helpdesk_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO current_case FROM portal_case WHERE conversation_id=NEW.conversation_id AND finished IS NULL FOR UPDATE;
 IF FOUND AND current_case.base_url=settings.base_url THEN
   IF (current_case.state IN ('waiting','ask','asking','due','needs_link') AND EXISTS (
     SELECT 1 FROM conversation c WHERE c.id=NEW.conversation_id
       AND (c.archived OR c.assignee_id IS NOT NULL OR c.handoff_at IS NOT NULL OR c.last_team_out_at>=current_case.started)
   )) OR (current_case.state='ticketed' AND NEW.created_at-current_case.last_in > interval '24 hours') THEN
     UPDATE portal_case SET finished=now() WHERE id=current_case.id;
   ELSE
     IF current_case.asked AND current_case.state IN ('waiting','ask','asking')
          AND current_case.resolution_reply_id IS NULL AND settings.resolution_delay_minutes IS NOT NULL THEN
       resolution_answer:=CASE WHEN answer IN ('sim, resolveu','sim resolveu') THEN 'yes'
                              WHEN answer IN ('ainda preciso de ajuda','não resolveu','nao resolveu') THEN 'no' END;
     END IF;
     UPDATE portal_case SET last_in=NEW.created_at,
       state=CASE WHEN resolution_answer='yes' THEN 'resolved'
                  WHEN resolution_answer='no' THEN 'due'
                  WHEN NOT asked AND state='ask' THEN 'waiting' ELSE state END,
       finished=CASE WHEN resolution_answer='yes' THEN now() ELSE finished END,
       resolution_reply_id=CASE WHEN resolution_answer IS NOT NULL THEN NEW.id ELSE resolution_reply_id END
     WHERE id=current_case.id;
     RETURN NEW;
   END IF;
 ELSIF FOUND THEN UPDATE portal_case SET finished=now() WHERE id=current_case.id;
 END IF;
 INSERT INTO portal_case(id,conversation_id,base_url,started,last_in) VALUES(NEW.id,NEW.conversation_id,settings.base_url,NEW.created_at,NEW.created_at);
 RETURN NEW;
END $$;
