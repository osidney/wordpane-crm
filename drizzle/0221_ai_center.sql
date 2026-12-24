CREATE TABLE "ai_center" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"settings" jsonb NOT NULL
);

--> statement-breakpoint
ALTER TABLE "ai_center" ADD CONSTRAINT "ai_center_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
