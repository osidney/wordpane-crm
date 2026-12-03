CREATE TABLE IF NOT EXISTS settings_module (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 module text NOT NULL,
 activated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id, module)
);
