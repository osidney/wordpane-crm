import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { billingDetails } from "@/lib/billing-profile";
import { connection, asaasEnabled } from "@/server/asaas/access";
import { fulfillProposalCharge } from "@/server/asaas/charges";
import { BillingError } from "@/server/asaas/client";
import {
  chargeInput,
  formatBRL,
  type BillingMethod,
  type Environment,
} from "@/server/asaas/types";
import {
  payerPhone,
  recurringSenders,
  recurringSenderRef,
  resolveWhatsappDestination,
} from "@/server/asaas/recurring-recipient";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { getOrCreateConversation } from "@/server/inbox/ingest";
import { sendText, prepareSend, SendError } from "@/server/inbox/send";
import { proposalsEnabled } from "./access";
import { proposalPayer, publishProposal, ProposalError, resolveProposalLead } from "./service";

type Entry = {
  id: string;
  contact_id: string;
  title: string;
  total_cents: number;
  billing_type: BillingMethod;
  due_date: string;
  status: string;
  created_by: string | null;
  environment: Environment | null;
  recipient_id: string | null;
  lead_id: string | null;
  proposal_lead: string | null;
  billing_complete: boolean;
  retry_due: boolean;
};

async function entry(org: string, id: string) {
  const [record] = await getSql()<
    Entry[]
  >`select p.id,p.contact_id,p.title,p.total_cents,p.billing_type,p.due_date::text,p.status,p.created_by,
    p.lead_id as proposal_lead,f.environment,f.recipient_id,f.lead_id,f.billing_complete,(f.retry_at <= now() and f.attempts < 8) as retry_due from crm_proposal p
    left join crm_proposal_fulfillment f on f.organization_id=p.organization_id and f.proposal_id=p.id
    where p.organization_id=${org} and p.id=${id}`;
  if (!record) throw new ProposalError("Proposta indisponível.", 404);
  return record;
}

async function requireModule(org: string) {
  if (!(await proposalsEnabled(org)))
    throw new ProposalError("O módulo de propostas está desativado.", 404);
  if (!asaasEnabled())
    throw new ProposalError(
      "Ative o Asaas para emitir a cobrança desta proposta.",
      409,
    );
}

// O lease não mantém uma conexão com o Postgres enquanto o WhatsApp ou Asaas
// responde. Após uma queda, os registros duráveis impedem a repetição do efeito externo.
async function locked<T>(org: string, id: string, work: () => Promise<T>) {
  const sql = getSql(),
    token = randomUUID();
  const [claim] =
    await sql`insert into crm_proposal_operation(proposal_id,organization_id,token,expires_at)
    select id,organization_id,${token},now()+interval '5 minutes' from crm_proposal where organization_id=${org} and id=${id}
    on conflict(proposal_id) do update set token=excluded.token,expires_at=excluded.expires_at
      where crm_proposal_operation.organization_id=excluded.organization_id and crm_proposal_operation.expires_at<now()
    returning proposal_id`;
  if (!claim) {
    await entry(org, id);
    throw new ProposalError(
      "Aguarde a operação em andamento e atualize a proposta.",
      409,
    );
  }
  try {
    return await work();
  } finally {
    await sql`delete from crm_proposal_operation where organization_id=${org} and proposal_id=${id} and token=${token}`;
  }
}

function safeError(e: unknown) {
  if (e instanceof BillingError || e instanceof ProposalError) return e.message;
  if (
    e instanceof SendError &&
    [
      "not_connected",
      "window_closed",
      "reconnect_required",
      "sandbox_violation",
    ].includes(e.code)
  )
    return e.message;
  return "Não foi possível confirmar a operação. Consulte a situação da proposta.";
}

async function destination(
  org: string,
  proposal: Entry,
  phone: string,
  name: string,
) {
  const sql = getSql();
  const [source] =
    await sql`select p.id,p.name,p.phone,p.channel from contact p where p.organization_id=${org}
    and p.id=${proposal.recipient_id ?? proposal.contact_id} and p.archived_at is null and
    (not exists(select 1 from conversation c where c.organization_id=p.organization_id and c.contact_id=p.id and c.is_test)
    or exists(select 1 from conversation c where c.organization_id=p.organization_id and c.contact_id=p.id and not c.is_test))`;
  if (!source || phone !== payerPhone(source.phone))
    throw new ProposalError(
      "O telefone ou o contato da proposta mudou. Confira o cadastro e o destinatário.",
      409,
    );
  if (source.channel === "whatsapp") {
    const chat = await getOrCreateConversation(org, source.id);
    if (chat.channel !== "whatsapp" || chat.isTest)
      throw new ProposalError("Conversa de WhatsApp indisponível.", 409);
    return { id: chat.id, contactId: String(source.id) };
  }
  const possible =
    await sql`select p.id from contact p where p.organization_id=${org} and p.channel='whatsapp'
    and p.archived_at is null and p.phone is not null and regexp_replace(p.phone,'[^0-9]','','g')=${phone}
    and not exists(select 1 from conversation c where c.organization_id=p.organization_id and c.contact_id=p.id and c.is_test)
    order by p.id limit 2`;
  if (possible.length === 1 && possible[0]) {
    const chat = await getOrCreateConversation(org, possible[0].id);
    return { id: chat.id, contactId: String(possible[0].id) };
  }
  const accounts = await recurringSenders(org);
  if (possible.length || accounts.length !== 1 || !accounts[0])
    throw new ProposalError(
      "Selecione na proposta o cadastro de WhatsApp da conexão que fará o envio.",
      409,
    );
  const sender = accounts[0].id,
    ref = await recurringSenderRef(org, sender);
  return sql.begin((tx) =>
    resolveWhatsappDestination(
      tx,
      org,
      { id: source.id, name, phone },
      { sender, ref },
    ),
  );
}

export async function dispatchStatus(org: string, id: string) {
  const [row] =
    await getSql()`select c.id as "chargeId",c.invoice_url as "invoiceUrl",c.payment_status as "paymentStatus",
    c.create_state as "createState",c.delivery,f.proposal_sent_at as "proposalSentAt",f.billing_error as "billingError",
    f.environment,coalesce(f.billing_complete,false) as "billingComplete",
    case when exists (select 1 from crm_proposal_dispatch a where a.organization_id=p.organization_id and a.proposal_id=p.id and a.state in ('sending','uncertain'))
      then 'Há um envio sem confirmação. Confira a conversa antes de reenviar.' end as "dispatchWarning"
    from crm_proposal p left join crm_proposal_fulfillment f on f.organization_id=p.organization_id and f.proposal_id=p.id
    left join asaas_charge c on c.organization_id=p.organization_id and c.id=p.id::text
    where p.organization_id=${org} and p.id=${id}`;
  if (!row) throw new ProposalError("Proposta indisponível.", 404);
  return row;
}

async function dispatch(
  org: string,
  id: string,
  kind: "proposal" | "invoice",
  requestId: string,
  work: () => Promise<string | null>,
  expectedText?: string,
) {
  const sql = getSql();
  const [prior] =
    await sql`select state from crm_proposal_dispatch where organization_id=${org} and proposal_id=${id} and kind=${kind} and request_id=${requestId}`;
  if (prior?.state === "sent") return;
  const [pending] =
    await sql`select request_id,started_at::text from crm_proposal_dispatch
    where organization_id=${org} and proposal_id=${id} and kind=${kind} and state in ('sending','uncertain')
    order by started_at desc limit 1`;
  if (pending) {
    const [recorded] = await sql`select m.id from crm_proposal_fulfillment f
      join conversation cv on cv.organization_id=f.organization_id and cv.contact_id=f.recipient_id and cv.channel='whatsapp' and not cv.is_test
      join message m on m.organization_id=f.organization_id and m.conversation_id=cv.id
      left join asaas_charge c on c.organization_id=f.organization_id and c.id=f.proposal_id::text
      where f.organization_id=${org} and f.proposal_id=${id} and m.direction='out' and m.origin='operator' and m.wa_message_id is not null
      and m.created_at>=${pending.started_at}::timestamptz and
      (${kind}='proposal' and m.text=${expectedText ?? null} or ${kind}='invoice' and right(m.text,length(c.invoice_url)+length(E'\nFatura Asaas: '))=(E'\nFatura Asaas: '||c.invoice_url))
      order by m.created_at desc limit 1`;
    if (!recorded)
      throw new ProposalError(
        "O envio anterior ainda não foi confirmado. Confira a conversa antes de reenviar.",
        409,
      );
    await sql.begin(async (tx) => {
      await tx`update crm_proposal_dispatch set state='sent',message_id=${recorded.id} where organization_id=${org} and proposal_id=${id} and kind=${kind} and request_id=${pending.request_id}`;
      if (kind === "proposal")
        await tx`update crm_proposal_fulfillment set proposal_sent_at=now() where organization_id=${org} and proposal_id=${id}`;
      else
        await tx`update asaas_charge set delivery='sent',message_id=${recorded.id} where organization_id=${org} and id=${id} and delivery in ('sending','uncertain')`;
      if (pending.request_id !== requestId)
        await tx`insert into crm_proposal_dispatch(organization_id,proposal_id,kind,request_id,state,message_id)
          values(${org},${id},${kind},${requestId},'sent',${recorded.id}) on conflict do nothing`;
    });
    return;
  }
  await sql`insert into crm_proposal_dispatch (organization_id,proposal_id,kind,request_id,state)
    values (${org},${id},${kind},${requestId},'sending') on conflict(proposal_id,kind,request_id) do update set state='sending',started_at=now() where crm_proposal_dispatch.state='rejected'`;
  let messageId;
  try {
    messageId = await work();
  } catch (e) {
    const rejected =
      e instanceof SendError &&
      [
        "not_connected",
        "window_closed",
        "reconnect_required",
        "sandbox_violation",
        "text_too_long",
        "message_limit",
      ].includes(e.code);
    await sql`update crm_proposal_dispatch set state=${rejected ? "rejected" : "uncertain"} where organization_id=${org} and proposal_id=${id} and kind=${kind} and request_id=${requestId}`;
    throw new ProposalError(safeError(e), 409);
  }
  await sql.begin(async (tx) => {
    await tx`update crm_proposal_dispatch set state='sent',message_id=${messageId} where organization_id=${org} and proposal_id=${id} and kind=${kind} and request_id=${requestId}`;
    if (kind === "proposal")
      await tx`update crm_proposal_fulfillment set proposal_sent_at=now() where organization_id=${org} and proposal_id=${id}`;
  });
}

export async function sendProposedDocument(
  org: string,
  id: string,
  requestId = "initial",
  message?: string,
) {
  await requireModule(org);
  return locked(org, id, async () => {
    const config = await connection(org);
    if (!config)
      throw new ProposalError(
        "Configure uma conta Asaas antes de publicar a proposta.",
        409,
      );
    let record = await entry(org, id);
    if (record.environment && record.environment !== config.environment)
      throw new ProposalError(
        "Selecione o ambiente Asaas usado na publicação.",
        409,
      );
    // Primeiro verifique a janela e o destinatário. Após a publicação os dados da proposta ficam imutáveis.
    const preflight = await proposalPayer(org, id);
    const phone = payerPhone(preflight.phone);
    if (!phone)
      throw new ProposalError("Informe o WhatsApp com o código do país.", 422);
    const chat = await destination(org, record, phone, preflight.name);
    try {
      await prepareSend(chat.id, org);
    } catch (e) {
      throw new ProposalError(safeError(e), 409);
    }
    const links = await publishProposal(org, id, {
      environment: config.environment,
      recipientId: chat.contactId,
      contactId: record.contact_id,
      leadId: record.proposal_lead,
      phone: preflight.phone,
    });
    record = await entry(org, id);
    const summary = `${record.title}\nValor da proposta: ${formatBRL(record.total_cents)}`;
    const text = message ? message + "\n\n" + summary : summary;
    const fullText =
      text + "\nAbrir proposta: " + links.url + "\nAbrir PDF: " + links.pdfUrl;
    await dispatch(
      org,
      id,
      "proposal",
      requestId,
      async () => {
        const result = await sendText({
          organizationId: org,
          conversationId: chat.id,
          expectedPhone: phone,
          text: fullText,
          uazapiButtons: {
            type: "buttons",
            text,
            buttons: [
              { type: "URL", text: "Abrir proposta", id: links.url },
              { type: "URL", text: "Abrir PDF", id: links.pdfUrl },
            ],
          },
        });
        return result.messageId;
      },
      fullText,
    );
    return dispatchStatus(org, id);
  });
}

async function acceptedBilling(org: string, record: Entry, repeat: boolean) {
  if (!record.environment || !record.recipient_id)
    throw new ProposalError(
      "O envio original da proposta não foi concluído.",
      409,
    );
  const sql = getSql(),
    id = record.id;
  const payer = await proposalPayer(org, id),
    phone = payerPhone(payer.phone);
  if (!phone)
    throw new ProposalError("O WhatsApp do pagador está indisponível.", 409);
  // WhatsApp may use a different contact from the one that owns the deal.
  // Never switch an existing charge to another card when retrying delivery.
  let leadId = record.proposal_lead;
  if (record.lead_id && record.lead_id !== leadId) {
    const [prior] = await sql`select c.lead_id from asaas_charge c
      where c.organization_id=${org} and c.id=${id} and c.lead_id=${record.lead_id}`;
    if (!prior) throw new ProposalError("Confira a negociação originalmente vinculada à cobrança.",409);
    leadId = record.lead_id;
  }
  if (!leadId) {
    const existing = await resolveProposalLead(sql, org, record.contact_id);
    const created = existing ? null : await createLeadForContact({ organizationId: org, contactId: record.contact_id });
    leadId = await resolveProposalLead(sql, org, record.contact_id, existing ?? created?.id);
    if (!leadId)
      throw new ProposalError("Configure uma etapa aberta no funil para registrar a cobrança.", 409);
  }
  if (!record.lead_id) {
    const linked = leadId;
    await sql.begin(async (tx) => {
      const [proposal] = await tx`update crm_proposal set lead_id=${linked}
        where organization_id=${org} and id=${id} and contact_id=${record.contact_id}
        and status='accepted' and (lead_id is null or lead_id=${linked}) returning id`;
      if (!proposal) throw new ProposalError("A negociação vinculada à proposta mudou.",409);
      const [binding] = await tx`update crm_proposal_fulfillment set lead_id=${linked}
        where organization_id=${org} and proposal_id=${id}
          and (lead_id is null or lead_id=${linked}) returning proposal_id`;
      if (!binding) throw new ProposalError("A negociação vinculada à cobrança mudou.",409);
    });
  }
  const input = chargeInput.safeParse({
    action: "create",
    environment: record.environment,
    amountCents: record.total_cents,
    description: record.title,
    dueDate: record.due_date,
    billingType: record.billing_type,
    customerName: payer.name,
    cpfCnpj: payer.cpfCnpj,
  });
  if (!input.success)
    throw new ProposalError(
      "Os dados desta proposta não permitem emitir a cobrança.",
      422,
    );
  // O cadastro pode estar completo para o Asaas mesmo sem todos os campos do
  // formulário fiscal. Campos informados e válidos acompanham o CPF/CNPJ.
  const details = Object.fromEntries(
    Object.entries(billingDetails.shape).flatMap(([key, field]) => {
      const value = field.safeParse(payer[key as keyof typeof payer]);
      return value.success ? [[key, value.data]] : [];
    }),
  );

  await fulfillProposalCharge(org, leadId, id, input.data, {
    payer: { ...details, name: payer.name, cpfCnpj: payer.cpfCnpj },
    creatorUserId: record.created_by ?? undefined,
    expectedPhone: phone,
    repeat,
  });
}

export async function fulfillAcceptedProposal(
  org: string,
  id: string,
  options: {
    resendPayment?: boolean;
    requestId?: string;
    manual?: boolean;
  } = {},
) {
  await requireModule(org);
  return locked(org, id, async () => {
    const record = await entry(org, id);
    if (record.status !== "accepted")
      throw new ProposalError("A proposta precisa do aceite do cliente.", 409);
    const sql = getSql();
    if (options.resendPayment) {
      if (!options.requestId)
        throw new ProposalError("Identifique o reenvio.", 422);
      if (!record.billing_complete || record.environment !== "production")
        throw new ProposalError(
          "O reenvio exige uma fatura emitida e enviada em produção.",
          409,
        );
      await dispatch(org, id, "invoice", options.requestId, async () => {
        await acceptedBilling(org, record, true);
        return null;
      });
    } else if (
      !record.billing_complete &&
      (options.manual || record.retry_due)
    ) {
      try {
        await acceptedBilling(org, record, false);
        await sql`update crm_proposal_fulfillment set billing_complete=true,billing_error=null where organization_id=${org} and proposal_id=${id}`;
      } catch (e) {
        const message = safeError(e);
        await sql`update crm_proposal_fulfillment set billing_error=${message},attempts=attempts+1,
          retry_at=now()+interval '2 minutes' * power(2,least(attempts,6)) where organization_id=${org} and proposal_id=${id}`;
        throw new ProposalError(message, 409);
      }
    }
    return dispatchStatus(org, id);
  });
}

// Retoma um aceite persistido antes de uma queda do processo e reconcilia retornos
// inconclusivos do Asaas pelo mesmo externalReference. Eventos externos são idempotentes.
export function startProposalFulfillment() {
  if (!asaasEnabled() || process.env.NEXT_PHASE === "phase-production-build")
    return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const rows =
        await getSql()`select p.organization_id,p.id from crm_proposal p join crm_proposal_fulfillment f
        on f.proposal_id=p.id and f.organization_id=p.organization_id join settings_module m on m.organization_id=p.organization_id and m.module='proposals'
        where p.status='accepted' and not f.billing_complete and f.attempts<8 and f.retry_at<=now() order by f.retry_at limit 10`;
      for (const row of rows)
        await fulfillAcceptedProposal(row.organization_id, row.id).catch(
          () => undefined,
        );
    } catch {
      console.warn(
        "[propostas] Não foi possível consultar os aceites pendentes.",
      );
    } finally {
      running = false;
    }
  };
  setInterval(() => void tick(), 60000).unref();
}
