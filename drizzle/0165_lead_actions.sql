CREATE TABLE lead_pending_action (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  lead_id text NOT NULL REFERENCES lead(id) ON DELETE CASCADE,
  title text NOT NULL,
  due timestamp,
  owner_id text REFERENCES member(id) ON DELETE SET NULL,
  reminder_minutes integer,
  seen boolean NOT NULL DEFAULT false
);
--> statement-breakpoint
CREATE INDEX pending_lead_due ON lead_pending_action(organization_id, lead_id, due);
--> statement-breakpoint
CREATE INDEX pending_owner_due ON lead_pending_action(organization_id, owner_id, due);
--> statement-breakpoint
CREATE VIEW lead_open_action AS
SELECT id, id AS lead_id, organization_id, contact_id, next_action, next_due, next_owner,
       reminder_minutes, next_version, reminder_seen_version
FROM lead WHERE removed_from_funnel_at IS NULL AND next_action IS NOT NULL
UNION ALL
SELECT a.id, l.id, l.organization_id, l.contact_id, a.title, a.due, a.owner_id,
       a.reminder_minutes, l.next_version, CASE WHEN a.seen THEN l.next_version END
FROM lead_pending_action a JOIN lead l ON l.id=a.lead_id AND l.organization_id=a.organization_id
WHERE l.removed_from_funnel_at IS NULL;
