CREATE TABLE inbox_social_state (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id text NOT NULL,
 simulation boolean NOT NULL,
 seen boolean NOT NULL DEFAULT false,
 archived boolean NOT NULL DEFAULT false,
 history jsonb NOT NULL DEFAULT '[]',
 PRIMARY KEY (organization_id,id,simulation)
);
