CREATE TABLE group_booking_share (
 id uuid PRIMARY KEY,
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 title text NOT NULL,
 expires_at timestamptz NOT NULL
);
