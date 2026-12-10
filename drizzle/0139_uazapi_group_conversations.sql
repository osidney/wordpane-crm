ALTER TABLE "uazapi_credentials" ADD COLUMN "groups_enabled" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "group_sender_name" text;
--> statement-breakpoint
CREATE FUNCTION crm_uaz_group_visible(org text, channel text, identity text, uaz_on boolean)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT channel <> 'whatsapp' OR identity !~ '@g[.]us$' OR (uaz_on AND EXISTS (
    SELECT 1 FROM uazapi_credentials a
    WHERE a.organization_id = org AND a.active AND a.groups_enabled
      AND a.account_key = coalesce(substring(identity from '^uazacct:([a-zA-Z0-9_-]+):'), 'principal')
  ))
$$;
