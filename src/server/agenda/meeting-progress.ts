import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import type { MeetingHistory, MeetingStatus, MeetingSummary } from "@/lib/meeting-progress";
import { todayInTz } from "@/lib/time/slots";
import { nativeLinkFilter, nativeVisibility } from "@/server/access/scope";
import { DEFAULT_TIMEZONE } from "./settings";

// Somente estas orientações podem sair da API. Não repasse erros do provedor
// nem conteúdo de detail, mesmo para administradores da empresa.
const guidanceByReason = new Map<string, string>([
  ["missing_email", "O contato estava sem e-mail cadastrado."],
  ["billing_only", "Cadastre um e-mail para o participante. O endereço de cobrança é reservado ao Financeiro."],
  ["invalid_email", "O e-mail do contato era inválido. Confira o cadastro."],
  ["smtp_disabled", "O envio por e-mail estava desativado. Confira o SMTP da empresa."],
  ["invalid", "Confira os dados do convite e o e-mail do contato."],
  ["unavailable", "O servidor de e-mail estava indisponível. Confira a configuração SMTP."],
  ["rejected", "O servidor de e-mail recusou o convite. Confira o destinatário e o remetente."],
  ["uncertain", "O servidor de e-mail não confirmou o envio. Verifique antes de reenviar."],
  ["interrupted", "O processamento foi interrompido. Verifique o envio antes de repetir a ação."],
  ["link_pending", "O link da reunião ainda não estava disponível."],
  ["no_subscription", "Nenhum dispositivo recebeu o aviso. Ative as notificações em Meu perfil e permita os avisos no navegador."],
  ["changed", "A reunião, as permissões ou as configurações mudaram antes do envio."],
  ["stage_unavailable", "A negociação não avançou. Confira a etapa atual e a etapa escolhida na Agenda."],
  ["ineligible", "A ação não se aplicava a esta reunião."],
  ["sandbox_violation", "O ambiente de teste bloqueou o envio."],
  ["not_connected", "Confira a conexão do canal da conversa."],
  ["reconnect_required", "Reconecte o canal da conversa."],
  ["window_closed", "O prazo de resposta do canal terminou. Aguarde uma nova mensagem do cliente."],
  ["message_limit", "O canal atingiu o limite de mensagens. Aguarde uma resposta do cliente."],
  ["text_too_long", "A mensagem ultrapassou o limite de texto do canal."],
  ["meta_error", "O canal recusou a mensagem. Confira a conexão e o contato."],
]);

export function noticeGuidance(status: string, detail: string | null) {
  if (!["skipped", "failed", "uncertain"].includes(status)) return undefined;
  return guidanceByReason.get(detail ?? "") ??
    (status === "uncertain" ? "Confira o resultado antes de repetir a ação." : undefined);
}

type MeetingRow = {
  id: string;
  status: MeetingStatus;
  confirmed: boolean;
  title: string | null;
  start_ms: string;
  duration_minutes: number;
  timezone: string | null;
};

function summary(row: MeetingRow): MeetingSummary {
  const start = Number(row.start_ms);
  const timezone = row.timezone || DEFAULT_TIMEZONE;
  return {
    id: row.id, status: row.status, confirmed: row.confirmed, title: row.title || "Reunião",
    start, end: start + row.duration_minutes * 60_000, timezone, day: todayInTz(new Date(start), timezone),
  };
}

// Mostra uma única reunião da conversa exata, mesmo quando o contato tem
// outros negócios. Primeiro a atual ou a próxima, depois a última registrada.
export async function conversationMeeting(session: SessionContext, conversation: string): Promise<MeetingSummary | null> {
  if (!canUseModule(session, "calendar") || !canUseModule(session, "inbox")) return null;
  const pg = getSql();
  const [row] = await pg<MeetingRow[]>`
    select b.id, b.status, b.title, b.duration_minutes, s.timezone,
      coalesce(b.attendance='confirmed',false) confirmed, extract(epoch from b.scheduled_at)*1000 start_ms
    from booking b
    join conversation c on c.id=b.conversation_id and c.organization_id=b.organization_id
    left join calendar_settings s on s.organization_id=b.organization_id
    where b.organization_id=${session.organizationId} and c.id=${conversation}
      and b.kind='session' and not b.is_test and not c.is_test
      ${nativeVisibility(pg, session, "c")}
      ${nativeLinkFilter(pg, session, "booking", "b")}
    order by case when b.status='agendada' and b.scheduled_at+b.duration_minutes*interval '1 minute'>timezone('utc',now())
      then b.scheduled_at end nulls last, b.updated_at desc, b.id limit 1`;
  return row ? summary(row) : null;
}

type HistoryRow = MeetingRow & {
  kind: string | null;
  channel: string;
  delivery: string;
  detail: string | null;
  minutes: number | null;
  notice_start: string;
  updated_ms: string | null;
};

export async function meetingHistory(session: SessionContext, id: string): Promise<MeetingHistory | null> {
  if (!canUseModule(session, "calendar")) return null;
  const pg = getSql();
  const rows = await pg<HistoryRow[]>`
    select b.id, b.status, b.title, b.duration_minutes, s.timezone,
      coalesce(b.attendance='confirmed',false) confirmed, extract(epoch from b.scheduled_at)*1000 start_ms,
      n.kind, n.channel, n.status delivery, n.detail, n.minutes, extract(epoch from n.scheduled_at)*1000 notice_start,
      extract(epoch from n.updated_at)*1000 updated_ms
    from booking b
    left join calendar_settings s on s.organization_id=b.organization_id
    left join lateral (
      select m.kind,m.channel,m.status,m.minutes,m.scheduled_at,m.updated_at,m.detail
      from meeting_notice m where m.organization_id=b.organization_id and m.booking_id=b.id
        and (${canUseModule(session, "pipeline")} or m.channel <> 'pipeline')
      union all
      select 'reminder',case when b.reminder_email is not null then 'mailbox' else 'legacy' end,d.status,d.minutes,d.scheduled_at,null,null
      from meeting_reminder_delivery d where d.booking_id=b.id
        and not exists (
          select 1 from meeting_notice m where m.organization_id=b.organization_id and m.booking_id=b.id
            and m.kind='reminder' and m.scheduled_at=d.scheduled_at and m.minutes=d.minutes
        )
    ) n on true
    where b.organization_id=${session.organizationId} and b.id=${id} and b.kind='session'
      ${nativeLinkFilter(pg, session, "booking", "b")}
    order by n.updated_at desc nulls last, n.scheduled_at desc, n.channel, n.kind`;
  if (!rows[0]) return null;
  return {
    ...summary(rows[0]),
    writable: canUseModule(session, "calendar", true),
    // Dados de contato, links privados, texto e erros do provedor não saem do servidor.
    notices: rows.flatMap((r) => !r.kind ? [] : [{
      kind: r.kind, channel: r.channel, status: r.delivery, minutes: r.minutes,
      guidance: noticeGuidance(r.delivery, r.detail),
      start: Number(r.notice_start), updated: r.updated_ms === null ? null : Number(r.updated_ms),
    }]),
  };
}
