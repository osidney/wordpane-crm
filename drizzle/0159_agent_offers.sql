CREATE TABLE agent_complement (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 base_id uuid NOT NULL REFERENCES proposal_product(id) ON DELETE CASCADE,
 extra_id uuid NOT NULL REFERENCES proposal_product(id) ON DELETE CASCADE,
 reason text NOT NULL,
 PRIMARY KEY (organization_id,base_id,extra_id),
 CHECK (base_id<>extra_id)
);
--> statement-breakpoint
CREATE TABLE agent_declined_extra (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 extra_id uuid NOT NULL REFERENCES proposal_product(id) ON DELETE CASCADE,
 PRIMARY KEY (organization_id,conversation_id,extra_id)
);
--> statement-breakpoint
CREATE TABLE agent_offer_review (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 id uuid NOT NULL,
 fingerprint text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 approved_by text REFERENCES "user"(id) ON DELETE SET NULL,
 proposal_id uuid REFERENCES crm_proposal(id) ON DELETE SET NULL,
 PRIMARY KEY (organization_id,conversation_id,id)
);
