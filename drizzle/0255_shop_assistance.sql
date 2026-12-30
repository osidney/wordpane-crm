CREATE TABLE shop_favorite (
 organization_id text NOT NULL,
 user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 item_id uuid NOT NULL,
 PRIMARY KEY (organization_id,user_id,item_id),
 FOREIGN KEY (organization_id,item_id) REFERENCES shop_catalog_item(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE shop_share (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id text NOT NULL,
 user_id text REFERENCES "user"(id) ON DELETE SET NULL,
 conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
 item_id uuid NOT NULL,
 title text NOT NULL,
 target text NOT NULL,
 public_key uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 price numeric,
 currency text,
 created_at timestamptz NOT NULL DEFAULT now(),
 claimed_at timestamptz,
 sent_at timestamptz,
 message_id text UNIQUE REFERENCES message(id) ON DELETE CASCADE,
 first_click timestamptz,
 lead_id text,
 ai boolean NOT NULL DEFAULT false,
 FOREIGN KEY (organization_id,item_id) REFERENCES shop_catalog_item(organization_id,id) ON DELETE CASCADE,
 FOREIGN KEY (organization_id,contact_id,lead_id) REFERENCES lead(organization_id,contact_id,id) ON DELETE SET NULL (lead_id),
 CHECK ((message_id IS NULL)=(sent_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX shop_share_inbox ON shop_share(organization_id,conversation_id,sent_at DESC) WHERE sent_at IS NOT NULL;
--> statement-breakpoint
CREATE INDEX shop_share_contact ON shop_share(organization_id,contact_id,sent_at DESC) WHERE sent_at IS NOT NULL;
--> statement-breakpoint
CREATE INDEX shop_share_catalog ON shop_share(organization_id,item_id,sent_at) WHERE sent_at IS NOT NULL;
--> statement-breakpoint
CREATE INDEX shop_share_expired ON shop_share(created_at) WHERE sent_at IS NULL;
--> statement-breakpoint
-- One paid order can be attributed at most once. Do not sum an order for each line or each offer.
CREATE VIEW shop_assisted_purchase AS
 SELECT o.organization_id,o.connection_id,o.external_id,o.contact_id,o.placed_at,
   o.data->>'currency' AS currency, (o.data->>'amount')::numeric AS amount, chosen.id AS share_id
 FROM shop_order o
 CROSS JOIN LATERAL (
   SELECT sh.id FROM shop_share sh
   JOIN shop_catalog_item item ON item.organization_id=sh.organization_id AND item.id=sh.item_id
   JOIN message msg ON msg.organization_id=sh.organization_id AND msg.id=sh.message_id AND msg.status<>'failed'
   WHERE sh.organization_id=o.organization_id AND sh.contact_id=o.contact_id AND item.connection_id=o.connection_id
     AND sh.sent_at BETWEEN o.placed_at - interval '7 days' AND o.placed_at
     AND EXISTS (SELECT 1 FROM jsonb_array_elements(o.data->'items') line
          WHERE line->>'productId'=item.data->>'productId'
          AND (line->>'catalogId' IS NULL OR item.external_id=line->>'catalogId'))
   ORDER BY sh.sent_at DESC,sh.id LIMIT 1
 ) chosen
 WHERE o.contact_id IS NOT NULL AND o.data->>'payment'='Pago'
   AND coalesce(o.data->>'status','') NOT IN ('Cancelado','Reembolsado','Estornado','Falhou','Parcialmente reembolsado','Em contestação');

--> statement-breakpoint
-- Rules run on the first paid transition, never on a periodic re-sync of a paid order.
CREATE FUNCTION crm_shop_label() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE rule record; body text; task_id uuid;
BEGIN
 IF NEW.contact_id IS NULL OR NEW.data->>'payment' IS DISTINCT FROM 'Pago'
 OR coalesce(NEW.data->>'status','') IN ('Cancelado','Reembolsado','Estornado','Falhou','Parcialmente reembolsado','Em contestação')
 OR NEW.placed_at IS NULL OR NEW.placed_at < now()-interval '7 days'
 OR (tg_op='UPDATE' AND OLD.contact_id IS NOT DISTINCT FROM NEW.contact_id AND OLD.data->>'payment'='Pago')
 OR NOT EXISTS (SELECT 1 FROM settings_module WHERE organization_id=NEW.organization_id AND module='shop_orders')
 OR NOT EXISTS (SELECT 1 FROM contact WHERE organization_id=NEW.organization_id AND id=NEW.contact_id AND archived_at IS NULL AND coalesce(wa_identity,'') NOT LIKE '%@g.us')
 OR EXISTS (SELECT 1 FROM conversation WHERE organization_id=NEW.organization_id AND contact_id=NEW.contact_id AND (crm_confidential OR is_test))
 THEN RETURN NEW; END IF;
 SELECT concat_ws(' ',s.name,s.provider,(select string_agg(item->>'name',' ') from jsonb_array_elements(NEW.data->'items') item))
 INTO body FROM shop_order_connection s WHERE s.organization_id=NEW.organization_id AND s.id=NEW.connection_id;
 FOR rule IN SELECT r.*,l.name FROM crm_label_rule r
   JOIN crm_label l ON l.organization_id=r.organization_id AND l.id=r.label_id
   JOIN member m ON m.organization_id=r.organization_id AND m.id=r.owner_id AND m.role IN ('owner','admin') AND (m.role='owner' OR m.crm_policy IS NULL)
   WHERE r.organization_id=NEW.organization_id AND r.event='shop' AND NOT l.archived
   AND EXISTS (SELECT 1 FROM unnest(r.terms) term WHERE strpos(lower(body),lower(term))>0) ORDER BY r.label_id,r.id LOOP
   IF crm_apply_label(NEW.organization_id,NEW.contact_id,rule.label_id,NOT rule.remove,'rule:shop') AND rule.hours>0 THEN
     task_id:=gen_random_uuid();
     INSERT INTO crm_task(organization_id,creator_id,assignee_id,participant_ids,title,due_at,links,request_id,request_hash)
     VALUES(NEW.organization_id,rule.owner_id,rule.owner_id,array[]::text[],'Acompanhar · '||rule.name,now()+make_interval(hours=>rule.hours),jsonb_build_array(jsonb_build_object('kind','contact','id',NEW.contact_id)),task_id,repeat('0',64));
   END IF;
 END LOOP;
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'Falha na automação de etiquetas das lojas %',SQLSTATE;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER crm_order_paid_label AFTER INSERT OR UPDATE OF data,contact_id ON shop_order FOR EACH ROW EXECUTE FUNCTION crm_shop_label();
