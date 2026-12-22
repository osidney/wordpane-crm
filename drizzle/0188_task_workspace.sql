CREATE TABLE crm_task_workspace (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 member_id text PRIMARY KEY REFERENCES member(id) ON DELETE CASCADE,
 settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object'),
 revision int NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now()
);
