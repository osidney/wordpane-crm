ALTER TABLE "agent_profile" ALTER COLUMN "name" SET DEFAULT 'Elo';
--> statement-breakpoint
UPDATE "agent_profile"
SET "name" = 'Elo',
    "greeting" = regexp_replace("greeting", '\mnea\M', 'Elo', 'gi'),
    "instructions" = regexp_replace("instructions", '\mnea\M', 'Elo', 'gi'),
    "updated_at" = now()
WHERE lower(btrim("name")) = 'nea';
--> statement-breakpoint
UPDATE "agent_profile"
SET "name" = 'Elo', "updated_at" = now()
WHERE "name" = 'Assistente'
  AND "greeting" IS NULL
  AND "instructions" IS NULL
  AND "tone" IS NULL
  AND "escalation_rules" IS NULL;
