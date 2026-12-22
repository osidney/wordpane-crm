CREATE TABLE intelligence_goal (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 metric text NOT NULL CHECK (metric IN ('revenue','wins','clients','recovered')),
 currency text NOT NULL,
 starts date NOT NULL,
 ends date NOT NULL CHECK (ends >= starts AND ends - starts < 366),
 allocations jsonb NOT NULL,
 guidance boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 archived_at timestamptz
);
--> statement-breakpoint
CREATE INDEX intelligence_goal_org ON intelligence_goal(organization_id, archived_at, ends);
