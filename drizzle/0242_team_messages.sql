ALTER TABLE "member" ADD CONSTRAINT "member_org_id" UNIQUE("organization_id","id");
--> statement-breakpoint
CREATE TABLE "team_message" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"sender_id" text NOT NULL,
	"recipient_id" text NOT NULL,
	"client_id" uuid NOT NULL,
	"body" jsonb NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL,
	"read_at" timestamp,
	CONSTRAINT "team_message_retry" UNIQUE("organization_id","sender_id","recipient_id","client_id"),
	CONSTRAINT "team_message_distinct" CHECK ("team_message"."sender_id" <> "team_message"."recipient_id")
);
--> statement-breakpoint
ALTER TABLE "team_message" ADD CONSTRAINT "team_message_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "team_message" ADD CONSTRAINT "team_message_sender" FOREIGN KEY ("organization_id","sender_id") REFERENCES "public"."member"("organization_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "team_message" ADD CONSTRAINT "team_message_recipient" FOREIGN KEY ("organization_id","recipient_id") REFERENCES "public"."member"("organization_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "team_message_thread" ON "team_message" USING btree ("organization_id","sender_id","recipient_id","id" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX "team_message_unread" ON "team_message" USING btree ("organization_id","recipient_id","sender_id") WHERE "team_message"."read_at" is null;
