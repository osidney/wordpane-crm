CREATE TABLE sales_funnel (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE, id text NOT NULL,
 name text NOT NULL, qualified_stage text REFERENCES pipeline_stage(id) ON DELETE SET NULL,
 purchase_trigger text NOT NULL DEFAULT 'won' CHECK(purchase_trigger IN ('won','paid')),
 google_enabled boolean NOT NULL DEFAULT false, meta_enabled boolean NOT NULL DEFAULT false,
 customer_id text, qualification_action text, purchase_action text, google_secret jsonb,
 dataset_id text, waba_id text, meta_secret jsonb,
 PRIMARY KEY(organization_id,id), UNIQUE(organization_id,name)
);
--> statement-breakpoint
INSERT INTO sales_funnel(organization_id,id,name) SELECT id,'principal','Principal' FROM organization;
--> statement-breakpoint
CREATE FUNCTION seed_main_funnel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN INSERT INTO sales_funnel(organization_id,id,name) VALUES(NEW.id,'principal','Principal'); RETURN NEW; END $$;
--> statement-breakpoint
CREATE TRIGGER organization_main_funnel AFTER INSERT ON organization FOR EACH ROW EXECUTE FUNCTION seed_main_funnel();
--> statement-breakpoint
ALTER TABLE pipeline_stage ADD COLUMN funnel_id text NOT NULL DEFAULT 'principal',
 ADD FOREIGN KEY(organization_id,funnel_id) REFERENCES sales_funnel(organization_id,id);
--> statement-breakpoint
ALTER TABLE form_hook ADD COLUMN entry_stage text REFERENCES pipeline_stage(id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE lead ADD COLUMN ad_origin jsonb;
--> statement-breakpoint
CREATE TABLE funnel_conversion (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 lead_id text NOT NULL REFERENCES lead(id) ON DELETE CASCADE, funnel_id text NOT NULL,
 provider text NOT NULL, event text NOT NULL, amount_cents integer, currency text,
 occurred timestamp NOT NULL DEFAULT now(), state text NOT NULL DEFAULT 'pending', detail text,
 attempts integer NOT NULL DEFAULT 0, available timestamp NOT NULL DEFAULT now(),
 UNIQUE(organization_id,lead_id,provider,event)
);
--> statement-breakpoint
CREATE INDEX funnel_pending ON funnel_conversion(available) WHERE state IN ('pending','sending');
--> statement-breakpoint
CREATE FUNCTION queue_funnel_conversion() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l lead; f sales_funnel; milestone text; amount integer; curr text;
BEGIN
 SELECT * INTO l FROM lead WHERE id=NEW.lead_id AND organization_id=NEW.organization_id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 SELECT sf.* INTO f FROM sales_funnel sf JOIN pipeline_stage s ON s.organization_id=sf.organization_id AND s.funnel_id=sf.id WHERE s.id=l.stage_id;
 IF NOT (f.google_enabled OR f.meta_enabled) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='asaas_charge' THEN
   IF NEW.environment<>'production' OR NEW.payment_status IS NULL OR NEW.payment_status NOT IN ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH') OR f.purchase_trigger<>'paid' THEN RETURN NEW; END IF;
   milestone:='purchase'; amount:=NEW.amount_cents; curr:='BRL';
 ELSE
   IF NEW.approximate THEN RETURN NEW; END IF;
   IF NEW.to_stage_kind='won' AND f.purchase_trigger='won' THEN milestone:='purchase';
   ELSIF NEW.to_stage_id=f.qualified_stage THEN milestone:='qualified';
   ELSE RETURN NEW; END IF;
   amount:=l.amount_cents; curr:=l.currency;
 END IF;
 INSERT INTO funnel_conversion(organization_id,lead_id,funnel_id,provider,event,amount_cents,currency)
 SELECT l.organization_id,l.id,f.id,p,milestone,amount,curr FROM unnest(ARRAY['google','meta']) p
 WHERE (p='google' AND f.google_enabled) OR (p='meta' AND f.meta_enabled)
 ON CONFLICT(organization_id,lead_id,provider,event) DO NOTHING;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER funnel_stage_conversion AFTER INSERT ON lead_stage_event FOR EACH ROW EXECUTE FUNCTION queue_funnel_conversion();
--> statement-breakpoint
CREATE TRIGGER funnel_paid_conversion AFTER INSERT OR UPDATE OF payment_status ON asaas_charge FOR EACH ROW EXECUTE FUNCTION queue_funnel_conversion();
