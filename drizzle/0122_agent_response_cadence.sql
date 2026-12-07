ALTER TABLE "agent_profile" ADD COLUMN "response_cadence" text DEFAULT 'natural' NOT NULL;
--> statement-breakpoint
ALTER TABLE "agent_profile" ADD CONSTRAINT "agent_profile_response_cadence_check" CHECK ("response_cadence" IN ('natural', 'immediate'));
