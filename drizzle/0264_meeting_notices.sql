CREATE TABLE "meeting_notice" (
	"organization_id" text NOT NULL,
	"booking_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"scheduled_at" timestamp NOT NULL,
	"kind" text NOT NULL,
	"channel" text NOT NULL,
	"minutes" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"detail" text,
	"due" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_notice_organization_id_booking_id_sequence_kind_channel_minutes_pk" PRIMARY KEY("organization_id","booking_id","sequence","kind","channel","minutes")
);
--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "notice_context" jsonb;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "notice_ready" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "rescheduled_at" timestamp;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "notice_sequence" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "notice_inline" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calendar_settings" ADD COLUMN "meeting_notices" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_notice" ADD CONSTRAINT "meeting_notice_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_notice" ADD CONSTRAINT "meeting_notice_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_notice_due_idx" ON "meeting_notice" USING btree ("status","due");
--> statement-breakpoint
-- Existing invitations keep the old queue. New ones have a single owner per channel.
DROP TRIGGER booked_share_message ON booking;
--> statement-breakpoint
CREATE TRIGGER booked_share_message AFTER UPDATE OF meeting_link ON booking FOR EACH ROW
 WHEN (NEW.notice_context IS NULL AND NEW.meeting_link IS NOT NULL AND OLD.meeting_link IS NULL)
 EXECUTE FUNCTION send_booked_share();
--> statement-breakpoint
-- The booking already exists here. Commit its change and its outbox together.
CREATE FUNCTION queue_meeting_notice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  event_kind text;
  prefs jsonb;
  inline_chat boolean := NEW.notice_inline;
BEGIN
  NEW.notice_inline := false;
  IF NEW.scheduled_at <> OLD.scheduled_at THEN NEW.rescheduled_at := now(); END IF;
  IF NEW.is_test OR NEW.kind <> 'session' OR NEW.contact_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.status = 'cancelada' AND OLD.status = 'agendada' THEN event_kind := 'cancelled';
  ELSIF NEW.status = 'realizada' AND OLD.status = 'agendada' THEN event_kind := 'attended';
  ELSIF NEW.status <> 'agendada' THEN RETURN NEW;
  ELSIF NEW.scheduled_at <> OLD.scheduled_at THEN event_kind := 'rescheduled';
  ELSIF NEW.notice_ready AND NOT OLD.notice_ready THEN event_kind := 'confirmed';
  ELSIF OLD.link_pending AND NOT NEW.link_pending AND NEW.meeting_link IS NOT NULL THEN event_kind := 'invitation';
  ELSIF NEW.attendance = 'confirmed' AND OLD.attendance IS DISTINCT FROM 'confirmed' THEN event_kind := 'attendance';
  ELSE RETURN NEW;
  END IF;
  IF event_kind IN ('rescheduled','cancelled','invitation') THEN
    NEW.notice_sequence := OLD.notice_sequence + 1;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contact WHERE id=NEW.contact_id AND organization_id=NEW.organization_id
    AND archived_at IS NULL AND wa_identity NOT LIKE '%@g.us') THEN RETURN NEW; END IF;
  SELECT meeting_notices INTO prefs FROM calendar_settings WHERE organization_id=NEW.organization_id;
  prefs := coalesce(prefs,'{}');
  IF event_kind IN ('attendance','attended') THEN
    IF NEW.lead_id IS NOT NULL AND coalesce(prefs->>(CASE WHEN event_kind='attendance' THEN 'confirmedStage' ELSE 'attendedStage' END),'') <> '' THEN
      INSERT INTO meeting_notice(organization_id,booking_id,sequence,scheduled_at,kind,channel)
        VALUES(NEW.organization_id,NEW.id,NEW.notice_sequence,NEW.scheduled_at,event_kind,'pipeline') ON CONFLICT DO NOTHING;
    END IF;
    IF event_kind='attended' THEN RETURN NEW; END IF;
  END IF;
  IF NEW.notice_context IS NULL OR NEW.scheduled_at <= now() OR NOT NEW.notice_ready THEN RETURN NEW; END IF;
  INSERT INTO meeting_notice(organization_id,booking_id,sequence,scheduled_at,kind,channel,status,detail,due)
    SELECT NEW.organization_id,NEW.id,NEW.notice_sequence,NEW.scheduled_at,event_kind,c,
      CASE WHEN inline_chat AND c='chat' THEN 'sending' ELSE 'pending' END,
      CASE WHEN inline_chat AND c='chat' THEN 'inline' END,
      CASE WHEN inline_chat AND c='email' THEN now()+interval '8 seconds' ELSE now() END
    FROM (VALUES ('chat'), ('email'), ('team')) channels(c)
    WHERE CASE WHEN c='team' THEN coalesce(prefs->>'notifyTeam','true')='true' AND event_kind<>'invitation'
      ELSE event_kind<>'attendance' AND (event_kind NOT IN ('rescheduled','cancelled') OR coalesce(prefs->>'changes','true')='true')
        AND coalesce(prefs->>c,'true')='true' AND (c<>'chat' OR NEW.conversation_id IS NOT NULL) END
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER booking_notices BEFORE UPDATE OF notice_ready,meeting_link,scheduled_at,status,attendance ON booking
 FOR EACH ROW EXECUTE FUNCTION queue_meeting_notice();
