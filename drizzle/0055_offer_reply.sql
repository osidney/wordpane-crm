ALTER TABLE message ADD COLUMN interactive_reply_id text;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION portal_receive() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settings clientfence_connection%ROWTYPE; current_case portal_case%ROWTYPE; answer text; accepted text;
BEGIN
 IF NEW.direction <> 'in' THEN RETURN NEW; END IF;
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
   IF current_case.state='ticketed' AND NEW.created_at-current_case.last_in > interval '24 hours' THEN
     UPDATE portal_case SET finished=now() WHERE id=current_case.id;
   ELSE
     UPDATE portal_case SET last_in=NEW.created_at,
       state=CASE WHEN asked AND state IN ('waiting','ask','asking') AND answer IN ('sim','sim, resolveu','resolveu','resolvido','sim resolveu') THEN 'resolved'
                  WHEN asked AND state IN ('waiting','ask','asking') AND answer IN ('não','nao','ainda preciso de ajuda','não resolveu','nao resolveu') THEN 'due' ELSE state END,
       finished=CASE WHEN asked AND state IN ('waiting','ask','asking') AND answer IN ('sim','sim, resolveu','resolveu','resolvido','sim resolveu') THEN now() ELSE finished END
     WHERE id=current_case.id;
     RETURN NEW;
   END IF;
 ELSIF FOUND THEN UPDATE portal_case SET finished=now() WHERE id=current_case.id;
 END IF;
 INSERT INTO portal_case(id,conversation_id,base_url,started,last_in) VALUES(NEW.id,NEW.conversation_id,settings.base_url,NEW.created_at,NEW.created_at);
 RETURN NEW;
END $$;
