ALTER TABLE sales_funnel ADD COLUMN is_default boolean NOT NULL DEFAULT false;
--> statement-breakpoint
UPDATE sales_funnel SET is_default=true WHERE id='principal';
--> statement-breakpoint
CREATE UNIQUE INDEX sales_funnel_one_default ON sales_funnel(organization_id) WHERE is_default;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION seed_main_funnel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO sales_funnel(organization_id,id,name,is_default) VALUES(NEW.id,'principal','Principal',true);
  RETURN NEW;
END $$;
