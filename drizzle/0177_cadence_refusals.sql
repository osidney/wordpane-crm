-- Refusals outlive a conversation, a mailbox and the original prospect record.
CREATE TABLE prospect_cadence_refusal (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 channel text NOT NULL CHECK(channel IN ('whatsapp','email','call')),
 destination text NOT NULL,
 refused_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 actor text, source text NOT NULL,
 released_at timestamptz, released_by text, evidence text
);
--> statement-breakpoint
CREATE INDEX cadence_refusal_lookup ON prospect_cadence_refusal(organization_id,channel,destination,refused_at DESC);
--> statement-breakpoint
-- Same Brazilian mobile aliases as whatsappNumbers. Landlines stay distinct.
CREATE FUNCTION crm_cadence_number(raw text) RETURNS text IMMUTABLE STRICT LANGUAGE sql AS $$
 SELECT regexp_replace(crm_prospect_phone(raw),'^(55[1-9][0-9])([6-9][0-9]{7})$','\19\2')
$$;
--> statement-breakpoint
CREATE FUNCTION crm_cadence_destination(c prospect_company, medium text) RETURNS text IMMUTABLE LANGUAGE sql AS $$
 SELECT CASE medium WHEN 'email' THEN nullif(lower(btrim(c.email)),'')
 WHEN 'whatsapp' THEN crm_cadence_number(coalesce(nullif(c.whatsapp,''),c.phone))
 WHEN 'call' THEN crm_cadence_number(c.phone) END
$$;
--> statement-breakpoint
CREATE FUNCTION crm_cadence_refusals(c prospect_company)
 RETURNS TABLE(channel text,refused_at timestamptz) STABLE LANGUAGE sql AS $$
 SELECT r.channel,max(r.refused_at) FROM prospect_cadence_refusal r
 WHERE r.organization_id=c.organization_id AND r.released_at IS NULL
 AND r.destination=crm_cadence_destination(c,r.channel)
 GROUP BY r.channel
$$;
--> statement-breakpoint
-- Only explicit standalone commands. A question, objection or quoted text is not a permanent opt-out.
CREATE FUNCTION crm_cadence_optout(body text) RETURNS boolean IMMUTABLE STRICT LANGUAGE sql AS $$
 SELECT length(body)<=256 AND regexp_replace(
   translate(lower(btrim(body,E' \t\r\n.!')), 'ãáàêéíóôõúç','aaaeeiooouc'),
   '[[:space:]]+', ' ', 'g') IN
 ('pare','parar','sair','stop','descadastrar','descadastre','unsubscribe','remova meu contato',
  'remova meu numero','remova meu email','remova meu e-mail','nao me contacte','nao me contate',
  'nao me envie mensagens','nao quero receber mensagens','nao quero mais receber mensagens',
  'nao quero mais receber emails','nao quero mais receber e-mails','nao me ligue mais')
$$;
--> statement-breakpoint
CREATE FUNCTION crm_capture_cadence_refusal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE org text; medium text; target text;
BEGIN
 IF TG_TABLE_NAME='message' THEN
   medium := 'whatsapp';
   SELECT t.organization_id,crm_cadence_number(p.phone) INTO org,target
   FROM conversation t JOIN contact p ON p.id=t.contact_id AND p.organization_id=t.organization_id
   WHERE t.organization_id=NEW.organization_id AND t.id=NEW.conversation_id
     AND NOT t.is_test AND t.channel='whatsapp' AND p.wa_identity NOT LIKE '%@g.us';
 ELSE
   medium := 'email';
   SELECT organization_id,nullif(lower(btrim(NEW.sender)),'') INTO org,target
   FROM crm_mailbox WHERE id=NEW.mailbox_id;
 END IF;
 IF target IS NOT NULL AND length(target)<=320 AND EXISTS (
   SELECT 1 FROM settings_module WHERE organization_id=org AND module='prospecting'
 ) THEN
   INSERT INTO prospect_cadence_refusal(organization_id,channel,destination,source)
   VALUES(org,medium,target,'Comando explícito recebido');
 END IF;
 RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER cadence_wa_refusal AFTER INSERT ON message FOR EACH ROW
 WHEN (NEW.direction='in' AND crm_cadence_optout(NEW.text)) EXECUTE FUNCTION crm_capture_cadence_refusal();
--> statement-breakpoint
CREATE TRIGGER cadence_mail_refusal AFTER INSERT ON crm_mail_message FOR EACH ROW
 WHEN (NOT NEW.outgoing AND NEW.state='received' AND crm_cadence_optout(NEW.body)) EXECUTE FUNCTION crm_capture_cadence_refusal();
--> statement-breakpoint
CREATE INDEX cadence_contact_phone ON contact(organization_id,crm_cadence_number(phone))
 WHERE channel='whatsapp' AND wa_identity NOT LIKE '%@g.us';
--> statement-breakpoint
CREATE INDEX cadence_mail_sender ON crm_mail_message(mailbox_id,lower(btrim(sender)),created_at)
 WHERE NOT outgoing AND state='received' AND length(sender)<=320;
--> statement-breakpoint
CREATE INDEX cadence_wa_veto ON wa_marketing_permission(organization_id,crm_cadence_number(phone)) WHERE NOT allowed;
--> statement-breakpoint
ALTER FUNCTION crm_cadence_stop(prospect_company) RENAME TO crm_cadence_linked_stop;
--> statement-breakpoint
CREATE FUNCTION crm_cadence_stop(c prospect_company) RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE previous text := crm_cadence_linked_stop(c);
 wa text := crm_cadence_destination(c,'whatsapp');
 mail text := crm_cadence_destination(c,'email');
BEGIN
 IF previous IS NOT NULL AND previous<>'Resposta recebida' THEN RETURN previous; END IF;
 IF EXISTS(SELECT 1 FROM crm_cadence_refusals(c))
   OR EXISTS(SELECT 1 FROM wa_marketing_permission p WHERE p.organization_id=c.organization_id
        AND NOT p.allowed AND crm_cadence_number(p.phone)=wa)
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(c.permissions) p WHERE p->>'channel'='whatsapp'
        AND p->>'allowed'='false' AND crm_cadence_number(p->>'destination')=wa)
 THEN RETURN 'Permissão revogada'; END IF;
 IF previous IS NOT NULL OR c.cadence_started_at IS NULL THEN RETURN previous; END IF;
 -- A new consent cannot restart an older plan, including other records for this destination.
 IF EXISTS(SELECT 1 FROM prospect_cadence_refusal r WHERE r.organization_id=c.organization_id
    AND r.destination=crm_cadence_destination(c,r.channel) AND r.released_at>=c.cadence_started_at)
 THEN RETURN 'Revisar plano após novo consentimento'; END IF;
 IF EXISTS(SELECT 1 FROM contact p JOIN conversation t ON t.organization_id=p.organization_id AND t.contact_id=p.id
   WHERE p.organization_id=c.organization_id AND p.channel='whatsapp' AND p.wa_identity NOT LIKE '%@g.us'
   AND crm_cadence_number(p.phone)=wa AND NOT t.is_test AND t.channel='whatsapp' AND t.last_inbound_at>=c.cadence_started_at)
 OR EXISTS(SELECT 1 FROM crm_mailbox b JOIN crm_mail_message m ON m.mailbox_id=b.id
   WHERE b.organization_id=c.organization_id AND NOT m.outgoing AND m.state='received' AND length(m.sender)<=320
   AND lower(btrim(m.sender))=mail AND m.created_at>=c.cadence_started_at)
 THEN RETURN 'Resposta recebida'; END IF;
 RETURN NULL;
END
$$;
