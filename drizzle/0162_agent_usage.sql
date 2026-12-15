CREATE TABLE agent_usage (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id text NOT NULL,
 agent text NOT NULL,
 channel text NOT NULL,
 kind text NOT NULL,
 provider text NOT NULL,
 model text NOT NULL,
 estimate numeric NOT NULL CHECK (estimate >= 0),
 reconciled_by text,
 reconciled_at timestamptz,
 cost numeric CHECK (cost >= 0),
 input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
 output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
 state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','done','failed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id,id)
);
--> statement-breakpoint
CREATE INDEX agent_usage_recent ON agent_usage(organization_id,created_at DESC);
--> statement-breakpoint
CREATE INDEX agent_usage_turn ON agent_usage(organization_id, (substring(id from '^turn:(.+):[^:]+$'))) WHERE id LIKE 'turn:%';
--> statement-breakpoint
CREATE VIEW agent_usage_history AS
 SELECT organization_id,id,agent,channel,kind,provider,model,estimate,cost,input_tokens,output_tokens,state,created_at,reconciled_by,reconciled_at
 FROM agent_usage
 UNION ALL
 SELECT t.organization_id,'legacy:'||t.id,t.agent,t.channel,'legacy','legacy',coalesce(t.result->>'model',''),t.cost,nullif(t.cost,0),
 coalesce((t.result#>>'{usage,input}')::int,0),coalesce((t.result#>>'{usage,output}')::int,0),
 CASE WHEN t.state='failed' THEN 'failed' ELSE 'done' END,t.created_at,null::text,null::timestamptz
 FROM agent_turn t
 WHERE t.agent IS NOT NULL AND (t.cost>0 OR (t.result#>>'{usage,calls}')::int>0)
 AND NOT EXISTS (
 SELECT 1 FROM agent_usage u WHERE u.organization_id=t.organization_id AND u.id LIKE 'turn:%'
 AND substring(u.id from '^turn:(.+):[^:]+$')=t.id
 );
