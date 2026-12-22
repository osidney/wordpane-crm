CREATE TABLE marketing_conversion_receipt (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 event_id text NOT NULL,
 lead_id text NOT NULL REFERENCES lead(id) ON DELETE CASCADE,
 event_name text NOT NULL,
 provider text NOT NULL,
 account_id text NOT NULL,
 destination text NOT NULL,
 approved_by text NOT NULL,
 consent_ref text NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL CHECK(state in ('sending','accepted','refused','uncertain','simulated')),
 PRIMARY KEY(organization_id,event_id)
);
