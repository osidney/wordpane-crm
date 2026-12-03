ALTER TABLE clientfence_connection ADD COLUMN helpdesk_id integer, ADD COLUMN sale_products jsonb NOT NULL DEFAULT '[]';
--> statement-breakpoint
CREATE TABLE portal_case (
 id text PRIMARY KEY, conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 base_url text NOT NULL, started timestamp NOT NULL, last_in timestamp NOT NULL,
 state text NOT NULL DEFAULT 'waiting', asked boolean NOT NULL DEFAULT false,
 ticket_id integer, detail text, finished timestamp
);
--> statement-breakpoint
CREATE UNIQUE INDEX portal_case_current ON portal_case(conversation_id) WHERE finished IS NULL;
--> statement-breakpoint
CREATE TABLE portal_offer (
 code text PRIMARY KEY, conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 base_url text NOT NULL, client_id integer NOT NULL, product_id integer NOT NULL, item jsonb NOT NULL,
 terms jsonb NOT NULL, state text NOT NULL DEFAULT 'draft', created timestamp NOT NULL DEFAULT now(),
 order_ids jsonb, invoice_id integer, detail text
);
--> statement-breakpoint
CREATE UNIQUE INDEX portal_offer_current ON portal_offer(conversation_id) WHERE state IN ('draft','offered','accepted','processing','review');
--> statement-breakpoint
CREATE FUNCTION portal_receive() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE settings clientfence_connection%ROWTYPE; current_case portal_case%ROWTYPE; answer text; accepted text;
BEGIN
 IF NEW.direction <> 'in' THEN RETURN NEW; END IF;
 SELECT f.* INTO settings FROM conversation c JOIN clientfence_connection f ON f.organization_id=c.organization_id
 WHERE c.id=NEW.conversation_id AND c.channel='whatsapp' AND NOT c.is_test AND f.enabled AND (f.helpdesk_id IS NOT NULL OR f.sale_products <> '[]');
 IF NOT FOUND THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.conversation_id,0));
 answer:=lower(trim(regexp_replace(coalesce(NEW.text,''),'[.!?]+$','','g')));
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
--> statement-breakpoint
CREATE TRIGGER portal_inbound AFTER INSERT ON message FOR EACH ROW WHEN (NEW.direction='in') EXECUTE FUNCTION portal_receive();
--> statement-breakpoint
ALTER TABLE portal_case ADD COLUMN changed timestamp NOT NULL DEFAULT now();
--> statement-breakpoint
ALTER TABLE portal_offer ADD COLUMN changed timestamp NOT NULL DEFAULT now();
--> statement-breakpoint
CREATE FUNCTION portal_mark_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.changed=now(); RETURN NEW; END $$;
--> statement-breakpoint
CREATE TRIGGER portal_case_changed BEFORE UPDATE OF state ON portal_case FOR EACH ROW EXECUTE FUNCTION portal_mark_change();
--> statement-breakpoint
CREATE TRIGGER portal_offer_changed BEFORE UPDATE OF state ON portal_offer FOR EACH ROW EXECUTE FUNCTION portal_mark_change();
--> statement-breakpoint
CREATE FUNCTION portal_reconfigure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT NEW.enabled OR NEW.base_url<>OLD.base_url OR NEW.helpdesk_id IS NULL THEN
 UPDATE portal_case p SET state='disabled',finished=now() FROM conversation c WHERE c.id=p.conversation_id AND c.organization_id=NEW.organization_id AND p.state IN ('waiting','ask','asking','due','needs_link');
 END IF;
 UPDATE portal_offer o SET state='disabled' FROM conversation c WHERE c.id=o.conversation_id AND c.organization_id=NEW.organization_id AND o.state IN ('offered','accepted')
 AND (NOT NEW.enabled OR NEW.base_url<>OLD.base_url OR NOT NEW.sale_products @> to_jsonb(ARRAY[o.product_id]));
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER portal_settings_changed AFTER UPDATE ON clientfence_connection FOR EACH ROW EXECUTE FUNCTION portal_reconfigure();
