CREATE TABLE "team_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"creator_id" text NOT NULL,
	"client_id" uuid NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "team_group_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "team_group_retry" UNIQUE("organization_id","creator_id","client_id")
);
--> statement-breakpoint
CREATE TABLE "team_group_member" (
	"organization_id" text NOT NULL,
	"group_id" uuid NOT NULL,
	"member_id" text NOT NULL,
	CONSTRAINT "team_group_member_pk" PRIMARY KEY("organization_id","group_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "team_group_message" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"group_id" uuid NOT NULL,
	"sender_id" text NOT NULL,
	"client_id" uuid NOT NULL,
	"body" jsonb NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "team_group_message_retry" UNIQUE("organization_id","group_id","sender_id","client_id"),
	CONSTRAINT "team_group_message_thread" UNIQUE("organization_id","group_id","id")
);
--> statement-breakpoint
CREATE TABLE "team_group_read" (
	"organization_id" text NOT NULL,
	"group_id" uuid NOT NULL,
	"message_id" bigint NOT NULL,
	"member_id" text NOT NULL,
	"read_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "team_group_read_pk" PRIMARY KEY("organization_id","group_id","message_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "team_group" ADD CONSTRAINT "team_group_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "team_group_member" ADD CONSTRAINT "team_group_member_group" FOREIGN KEY ("organization_id","group_id") REFERENCES "public"."team_group"("organization_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "team_group_member" ADD CONSTRAINT "team_group_member_member" FOREIGN KEY ("organization_id","member_id") REFERENCES "public"."member"("organization_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "team_group_message" ADD CONSTRAINT "team_group_message_sender" FOREIGN KEY ("organization_id","group_id","sender_id") REFERENCES "public"."team_group_member"("organization_id","group_id","member_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "team_group_read" ADD CONSTRAINT "team_group_read_message" FOREIGN KEY ("organization_id","group_id","message_id") REFERENCES "public"."team_group_message"("organization_id","group_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "team_group_read" ADD CONSTRAINT "team_group_read_member" FOREIGN KEY ("organization_id","group_id","member_id") REFERENCES "public"."team_group_member"("organization_id","group_id","member_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "team_group_member_groups" ON "team_group_member" USING btree ("organization_id","member_id","group_id");
--> statement-breakpoint
CREATE INDEX "team_group_read_by_member" ON "team_group_read" USING btree ("organization_id","member_id","group_id","message_id");
