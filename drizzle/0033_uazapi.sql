CREATE TABLE "uazapi_credentials" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"base_url" text NOT NULL,
	"instance_id" text NOT NULL,
	"instance_name" text NOT NULL,
	"token_cipher" text NOT NULL,
	"token_iv" text NOT NULL,
	"token_tag" text NOT NULL,
	"connected" boolean DEFAULT false NOT NULL
);

--> statement-breakpoint
CREATE TABLE "uazapi_receipt" (
	"organization_id" text NOT NULL,
	"message_id" text NOT NULL,
	"rank" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "uazapi_receipt_organization_id_message_id_pk" PRIMARY KEY("organization_id","message_id")
);

--> statement-breakpoint
ALTER TABLE "uazapi_credentials" ADD CONSTRAINT "uazapi_credentials_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "uazapi_receipt" ADD CONSTRAINT "uazapi_receipt_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "uazapi_instance_idx" ON "uazapi_credentials" USING btree ("base_url","instance_id");
