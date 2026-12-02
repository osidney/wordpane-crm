CREATE TABLE "asaas_connection" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"environment" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"api_key" jsonb NOT NULL,
	"webhook_token" jsonb NOT NULL
);

--> statement-breakpoint
CREATE TABLE "asaas_customer" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"provider_id" text
);

--> statement-breakpoint
CREATE TABLE "asaas_charge" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"lead_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"environment" text NOT NULL,
	"fingerprint" text NOT NULL,
	"payer_key" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"description" text NOT NULL,
	"due_date" text NOT NULL,
	"billing_type" text NOT NULL,
	"payer" jsonb,
	"customer_id" text,
	"create_state" text DEFAULT 'draft' NOT NULL,
	"provider_id" text,
	"invoice_url" text,
	"payment_status" text,
	"delivery" text DEFAULT 'pending' NOT NULL,
	"message_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "asaas_charge_amount_check" CHECK ("asaas_charge"."amount_cents" > 0)
);

--> statement-breakpoint
ALTER TABLE "asaas_connection" ADD CONSTRAINT "asaas_connection_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "asaas_customer" ADD CONSTRAINT "asaas_customer_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "asaas_charge" ADD CONSTRAINT "asaas_charge_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "asaas_connection_org_environment_uq" ON "asaas_connection" USING btree ("organization_id","environment");
--> statement-breakpoint
CREATE UNIQUE INDEX "asaas_connection_active" ON "asaas_connection" USING btree ("organization_id") WHERE "asaas_connection"."active";
--> statement-breakpoint
CREATE UNIQUE INDEX "asaas_charge_offer_uq" ON "asaas_charge" USING btree ("organization_id","lead_id","environment","fingerprint");
--> statement-breakpoint
CREATE UNIQUE INDEX "asaas_charge_provider_uq" ON "asaas_charge" USING btree ("organization_id","environment","provider_id");
