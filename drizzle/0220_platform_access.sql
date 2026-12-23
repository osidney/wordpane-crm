CREATE TABLE "platform_access" (
	"org" text PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"email" text NOT NULL,
	"subject" text,
	"pairing" text,
	"pairing_until" timestamp,
	"ticket" text,
	"ticket_until" timestamp,
	"origin" text,
	"linked_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "platform_access" ADD CONSTRAINT "platform_access_org_organization_id_fk" FOREIGN KEY ("org") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "platform_access" ADD CONSTRAINT "platform_access_owner_user_id_fk" FOREIGN KEY ("owner") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
