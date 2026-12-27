CREATE TABLE ai_mission_control(
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 paused boolean NOT NULL DEFAULT false
);
--> statement-breakpoint
CREATE TABLE ai_mission(
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 member_id text NOT NULL,
 plan jsonb NOT NULL,
 active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1,
 next_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,id)
);
--> statement-breakpoint
CREATE INDEX ai_mission_due ON ai_mission(next_at) WHERE active;
--> statement-breakpoint
CREATE TABLE ai_mission_decision(
 organization_id text NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 mission_id uuid NOT NULL,
 revision integer NOT NULL,
 finding jsonb NOT NULL,
 fingerprint text NOT NULL,
 agent text NOT NULL,
 state text NOT NULL CHECK(state IN ('pending','done','dismissed','observed','blocked','undone')),
 reason text NOT NULL,
 effect jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 changed_at timestamptz NOT NULL DEFAULT now(),
 executed_at timestamptz,
 PRIMARY KEY(organization_id,id),
 FOREIGN KEY(organization_id,mission_id) REFERENCES ai_mission(organization_id,id) ON DELETE CASCADE,
 UNIQUE(organization_id,mission_id,revision,fingerprint)
);
--> statement-breakpoint
CREATE UNIQUE INDEX ai_mission_effect ON ai_mission_decision(organization_id,fingerprint) WHERE state='done';
--> statement-breakpoint
CREATE INDEX ai_mission_recent ON ai_mission_decision(organization_id,changed_at DESC);
