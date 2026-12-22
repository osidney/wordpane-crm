CREATE TABLE management_space (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 paused boolean NOT NULL DEFAULT true,
 last_scan timestamptz,
 briefs jsonb NOT NULL DEFAULT '{}',
 brief_at timestamptz
);
--> statement-breakpoint
CREATE TABLE management_policy (
 organization_id text NOT NULL REFERENCES management_space(organization_id) ON DELETE CASCADE,
 manager text NOT NULL, member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
 settings jsonb NOT NULL, last_brief timestamptz, next_run timestamptz, PRIMARY KEY(organization_id,manager)
);
--> statement-breakpoint
CREATE INDEX management_due ON management_policy(next_run) WHERE next_run IS NOT NULL;
--> statement-breakpoint
CREATE TABLE management_item (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id text NOT NULL REFERENCES management_space(organization_id) ON DELETE CASCADE,
 manager text NOT NULL, fingerprint text NOT NULL, finding jsonb NOT NULL,
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','done','dismissed','resolved','undone','failed')),
 note text NOT NULL DEFAULT '', feedback integer NOT NULL DEFAULT 0 CHECK(feedback BETWEEN -1 AND 1),
 effect jsonb, created_at timestamptz NOT NULL DEFAULT now(), changed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,manager,fingerprint)
);
--> statement-breakpoint
CREATE INDEX management_queue ON management_item(organization_id,status,changed_at DESC);
--> statement-breakpoint
CREATE TABLE management_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, organization_id text NOT NULL REFERENCES management_space(organization_id) ON DELETE CASCADE,
 manager text NOT NULL, actor text NOT NULL, label text NOT NULL, item_id uuid, executed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX management_log_org ON management_log(organization_id,created_at DESC);
