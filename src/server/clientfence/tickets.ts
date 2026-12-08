import { z } from "zod";
import type { ISql } from "postgres";
import { getSql } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { call, FenceError, ticketLink } from "./api";
import { config } from "./service";

const ticketResult = z.union([
  z.coerce.number().int().positive(),
  z.object({ id: z.coerce.number().int().positive() }).transform(ticket => ticket.id),
]);

function awaitedInbound(sql: ISql) {
  return sql`c.channel='whatsapp' and not c.archived and not c.is_test
    and f.auto_ticket_delay_minutes is not null and c.last_inbound_at >= f.auto_ticket_since
    and c.last_inbound_at <= now() - f.auto_ticket_delay_minutes * interval '1 minute'
    and not exists (
      select 1 from message r where r.organization_id=c.organization_id and r.conversation_id=c.id
        and r.direction='out' and r.created_at >= c.last_inbound_at
        and r.status in ('pending','sent','delivered','read')
    )
    and not exists (
      select 1 from clientfence_ticket_request t
      where t.organization_id=c.organization_id and t.conversation_id=c.id and t.base_url=f.base_url
        and t.created_at >= coalesce((
          select max(r.created_at) from message r where r.organization_id=c.organization_id and r.conversation_id=c.id
            and r.direction='out' and r.status in ('pending','sent','delivered','read')
        ),'-infinity'::timestamp)
    )
    and not exists (
      select 1 from portal_case p where p.conversation_id=c.id and p.base_url=f.base_url
        and p.finished is null and (p.ticket_id is not null or p.state in ('opening','notifying','review'))
    )`;
}

type TicketInput = { organizationId: string; conversationId: string; messageId: string;
  subject: string; description: string; automatic?: boolean };

export async function createConversationTicket(input: TicketInput) {
  const { organizationId: org, conversationId, messageId } = input;
  const conf = await config(org);
  if (!conf?.enabled) throw new FenceError("A integração está desativada.", 404);
  if (!conf.helpdeskId) throw new FenceError("Configure o departamento de suporte em Módulos.", 409);
  const sql = getSql();
  const claim = await sql.begin(async tx => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${conversationId},0))`;
    const [previous] = await tx<{ticket_id:number|null;state:string}[]>`select ticket_id,state from clientfence_ticket_request
      where organization_id=${org} and conversation_id=${conversationId} and source_message_id=${messageId} and base_url=${conf.baseUrl}`;
    if (previous?.ticket_id) return { ticketId: previous.ticket_id };
    if (previous) throw new FenceError(previous.state === "review"
      ? "Confira o portal antes de repetir esta abertura de ticket."
      : "O ticket desta mensagem está sendo criado.", 409);
    const [context] = await tx<{client_id:number|null}[]>`select l.client_id
      from conversation c join contact k on k.organization_id=c.organization_id and k.id=c.contact_id and k.archived_at is null
      join clientfence_connection f on f.organization_id=c.organization_id and f.enabled and f.revision=${conf.revision}
      join message m on m.organization_id=c.organization_id and m.conversation_id=c.id and m.id=${messageId} and m.direction='in'
      left join clientfence_link l on l.organization_id=c.organization_id and l.contact_id=c.contact_id and l.base_url=f.base_url
      where c.organization_id=${org} and c.id=${conversationId} and not c.is_test
      ${input.automatic ? tx`and m.created_at=c.last_inbound_at and ${awaitedInbound(tx)}` : tx``}`;
    if (!context) throw new FenceError("A mensagem ou a configuração mudou. Atualize a conversa.", 409);
    if (!context.client_id) throw new FenceError("Vincule o contato à Área de clientes da WordPane antes de abrir o ticket.", 409);
    await tx`insert into clientfence_ticket_request(organization_id,conversation_id,source_message_id,base_url,state)
      values(${org},${conversationId},${messageId},${conf.baseUrl},'processing')`;
    return { clientId: context.client_id };
  });

  if (claim.ticketId) return { id: claim.ticketId, url: ticketLink(conf.baseUrl, claim.ticketId) };
  try {
    const id = ticketResult.parse(await call({ baseUrl: conf.baseUrl, key: decryptSecret(conf.apiKey) }, "support/ticket_create", {
      client_id: claim.clientId, support_helpdesk_id: conf.helpdeskId, status: "open",
      subject: input.subject, content: input.description,
    }));
    await sql`update clientfence_ticket_request set state='created',ticket_id=${id}
      where organization_id=${org} and conversation_id=${conversationId} and source_message_id=${messageId} and base_url=${conf.baseUrl}`;
    return { id, url: ticketLink(conf.baseUrl, id) };
  } catch {
    await sql`update clientfence_ticket_request set state='review'
      where organization_id=${org} and conversation_id=${conversationId} and source_message_id=${messageId} and base_url=${conf.baseUrl} and state='processing'`;
    throw new FenceError("Não foi possível confirmar a abertura. Confira os tickets no portal antes de tentar de novo.", 502);
  }
}

export async function processAutomaticTickets() {
  const sql = getSql();
  const jobs = await sql<{ organizationId: string; conversationId: string; messageId: string; text: string | null }[]>`
    select c.organization_id as "organizationId",c.id as "conversationId",m.id as "messageId",m.text
    from clientfence_connection f join conversation c on c.organization_id=f.organization_id
    join contact k on k.organization_id=c.organization_id and k.id=c.contact_id and k.archived_at is null
    join clientfence_link l on l.organization_id=c.organization_id and l.contact_id=c.contact_id and l.base_url=f.base_url
    join lateral (
      select id,text from message m where m.organization_id=c.organization_id and m.conversation_id=c.id
        and m.direction='in' and m.created_at=c.last_inbound_at order by m.id desc limit 1
    ) m on true
    where f.enabled and f.helpdesk_id is not null and ${awaitedInbound(sql)}
    order by c.last_inbound_at,c.id limit 20`;
  for (const job of jobs) {
    const description = job.text?.trim() || "O cliente enviou uma mensagem de mídia pelo WhatsApp.";
    await createConversationTicket({
      ...job, automatic: true, description: description.slice(0, 45000),
      subject: ("WhatsApp · " + description.replace(/\s+/g, " ")).slice(0, 120),
    }).catch(error => {
      if (!(error instanceof FenceError)) throw error;
    });
  }
}
