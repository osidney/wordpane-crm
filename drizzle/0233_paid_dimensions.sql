ALTER TABLE marketing_daily ADD COLUMN IF NOT EXISTS ad_group_id text,
 ADD COLUMN IF NOT EXISTS ad_group_name text,
 ADD COLUMN IF NOT EXISTS audience_name text;
