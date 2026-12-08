CREATE TABLE agro_property (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  municipality text NOT NULL DEFAULT '',
  crops text NOT NULL DEFAULT '',
  season text NOT NULL DEFAULT '',
  area_hectares numeric(12,2),
  notes text NOT NULL DEFAULT '',
  PRIMARY KEY (organization_id,id),
  CHECK (area_hectares >= 0)
);
--> statement-breakpoint
CREATE TABLE agro_property_contact (
  organization_id text NOT NULL,
  property_id uuid NOT NULL,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  PRIMARY KEY (organization_id,property_id,contact_id),
  FOREIGN KEY (organization_id,property_id) REFERENCES agro_property(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX agro_property_by_contact ON agro_property_contact(organization_id,contact_id);
--> statement-breakpoint
CREATE TABLE agro_catalog_item (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES proposal_product(id) ON DELETE CASCADE,
  sku text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  unit text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  share_on_whatsapp boolean NOT NULL DEFAULT false,
  PRIMARY KEY (organization_id,product_id)
);
--> statement-breakpoint
ALTER TABLE crm_proposal ADD COLUMN agro_property_id uuid,
  ADD CONSTRAINT crm_proposal_agro_property FOREIGN KEY (organization_id,agro_property_id)
    REFERENCES agro_property(organization_id,id);
--> statement-breakpoint
CREATE INDEX crm_proposal_agro ON crm_proposal(organization_id,agro_property_id,updated_at DESC) WHERE agro_property_id IS NOT NULL;
