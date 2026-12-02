CREATE TABLE "zernio_inbox_account" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"account_id" text NOT NULL,
	"platform" text NOT NULL,
	"display_name" text NOT NULL,
	"token_cipher" text NOT NULL,
	"token_iv" text NOT NULL,
	"token_tag" text NOT NULL
);

--> statement-breakpoint
ALTER TABLE "zernio_inbox_account" ADD CONSTRAINT "zernio_inbox_account_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "zernio_inbox_account_org_ref" ON "zernio_inbox_account" USING btree ("organization_id","account_id");
