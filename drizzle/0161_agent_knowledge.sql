CREATE TABLE agent_knowledge (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 revision integer NOT NULL DEFAULT 1,
 version integer NOT NULL DEFAULT 1,
 scope text NOT NULL CHECK(scope IN ('company','department','agent')),
 target text NOT NULL DEFAULT '',
 active boolean NOT NULL DEFAULT true,
 frequency integer NOT NULL DEFAULT 0 CHECK(frequency IN (0,1,7,30)),
 next_check timestamptz,
 content jsonb NOT NULL,
 PRIMARY KEY (organization_id,id)
);
--> statement-breakpoint
CREATE INDEX agent_knowledge_schedule ON agent_knowledge(next_check) WHERE active AND frequency>0;
