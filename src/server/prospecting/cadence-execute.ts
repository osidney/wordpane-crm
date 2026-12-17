import { quote } from "./cadence-budget";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { composeMail } from "@/lib/mailbox";
import { saveMessage } from "@/server/mailbox/delivery";
import { mailboxEnabled, mailboxes } from "@/server/mailbox/access";
import {
  enabled,
  senders,
  senderRef,
  validateContent,
} from "@/server/campaigns/service";
import { emptySegment, type Spec } from "@/lib/wa-campaign";
import {
  cadenceChecks,
  cadenceSchema,
  type Channel,
} from "@/lib/prospect-cadence";
import { CompanyError, companyPhone } from "./company-model";
import { resolveProspectRecipient } from "./recipient";

const base = {
  revision: z.int().nonnegative(),
  destination: z.string().trim().min(1).max(320),
  confirmed: z.literal(true),
  budgetRevision: z.int().nonnegative().default(0),
};
export const execution = z.discriminatedUnion("channel", [
  z.strictObject({ ...base, channel: z.literal("call") }),
  z.strictObject({
    ...base,
    channel: z.literal("email"),
    sender: z.uuid(),
    subject: z.string().min(1).max(250),
    body: z.string().trim().min(1).max(8000),
  }),
  z.strictObject({
    ...base,
    channel: z.literal("whatsapp"),
    sender: z.string().min(1).max(160),
    body: z.string().max(950),
    template: z.string().max(160),
    variables: z.array(z.string().trim().min(1).max(250)).max(10),
  }),
]);
type Input = z.infer<typeof execution>;
function deny(message: string): never {
  throw new CompanyError(409, message);
}

export async function options(s: SessionContext, id: string) {
  const org = s.organizationId,
    sql = getSql();
  const [row] =
    await sql`select c.phone,c.whatsapp,c.email,c.cadence_revision,c.cadence_steps,c.cadence_owner=m.id as assigned
 from prospect_company c join member m on m.organization_id=c.organization_id and m.user_id=${s.userId}
 where c.organization_id=${org} and c.id=${id}`;
  if (!row || (!canConfigure(s.role) && !row.assigned))
    deny("Somente o responsável ou a administração pode executar esta etapa.");
  const step = cadenceSchema.shape.steps
    .parse(row.cadence_steps)
    .find((v) => v.status === "planned");
  if (!step) deny("Não há etapa pendente.");
  const source = {
    quote: await quote(sql, org, id, step.channel),
    revision: row.cadence_revision,
    channel: step.channel,
    templates: [] as { id: string; name: string; body: string }[],
  };
  if (step.channel === "call")
    return { ...source, destination: companyPhone(row.phone), senders: [] };
  if (step.channel === "email") {
    if (!canUseModule(s, "mailbox", true) || !(await mailboxEnabled(org)))
      deny("É necessário acesso de envio à Caixa de e-mail.");
    return {
      ...source,
      destination: row.email?.trim(),
      senders: (await mailboxes(s))
        .filter((m) => m.canSend)
        .map((m) => ({ id: m.id, name: m.email })),
    };
  }
  if (!canUseModule(s, "campaigns", true) || !(await enabled(org)))
    deny("É necessário acesso de envio a Campanhas.");
  return {
    ...source,
    destination: companyPhone(row.whatsapp || row.phone),
    senders: await senders(org),
    templates:
      await sql`select id,name,body from template where organization_id=${org} and status='approved' and upper(category)='MARKETING' order by name`,
  };
}

export async function claimStep(
  tx: TransactionSql,
  s: SessionContext,
  id: string,
  channel: Channel,
  revision: number,
  destination: string,
  receipt: string,
  budgetRevision = 0,
) {
  // Mail threads already hold KEY SHARE via their prospect FK. Serialize claims without upgrading those locks.
  const org = s.organizationId;
  const [row] =
    await tx`select c.*,crm_cadence_stop(c) as stop,c.cadence_owner=m.id as assigned
 from prospect_company c join member m on m.organization_id=c.organization_id and m.user_id=${s.userId}
 where c.organization_id=${org} and c.id=${id} for no key update of c`;
  if (
    !row ||
    (!canConfigure(s.role) && !row.assigned) ||
    row.cadence_revision !== revision ||
    !row.cadence_started_at
  )
    deny("Plano alterado ou indisponível. Reabra a ficha.");
  if (row.stop) deny(row.stop);
  const steps = cadenceSchema.shape.steps.parse(row.cadence_steps);
  const next = steps.find((st) => st.status === "planned");
  if (!next || next.channel !== channel) deny("Revise a próxima etapa.");
  const phone = companyPhone(row.phone),
    whatsapp = companyPhone(row.whatsapp || row.phone);
  const current = { email: row.email?.trim(), call: phone, whatsapp }[channel];
  if (!current || current !== destination)
    deny("O destino mudou. Reabra a ficha.");
  const [wa] =
    await tx`select allowed from wa_marketing_permission where organization_id=${org} and phone=${whatsapp} for share`;
  const check = cadenceChecks({
    phone,
    whatsapp,
    email: row.email,
    discarded: row.status === "discarded",
    permissions: row.permissions,
    waAllowed: wa?.allowed ?? null,
  })[channel];
  if (check.state === "blocked") deny(check.reason);
  const [limit] =
    await tx`select count(*)::int as total from prospect_cadence_execution e join prospect_company p on p.id=e.company_id and p.organization_id=e.organization_id and p.cadence_started_at=e.started_at where e.company_id=${id} and e.organization_id=${org}`;
  if (limit && limit.total >= 12)
    deny("Limite de 12 ações atingido neste plano.");
  const cost = await quote(tx, org, id, channel);
  if (cost.revision !== budgetRevision)
    deny("Tarifas alteradas. Reabra a revisão.");
  if (cost.block) deny(cost.block);
  const [saved] =
    await tx`insert into prospect_cadence_execution(id,organization_id,company_id,started_at,due,channel,actor,estimated_cents)
 select ${receipt},organization_id,id,cadence_started_at,${next.due}::timestamptz,${channel},${s.userId},${cost.estimate} from prospect_company where id=${id} and organization_id=${org}
 on conflict do nothing returning id`;
  if (!saved) deny("Esta etapa já foi encaminhada. Confira o histórico.");
  if (channel !== "call") {
    next.status = "done";
    await tx`update prospect_company set cadence_steps=${JSON.stringify(steps)}::text::jsonb,cadence_revision=cadence_revision+1 where organization_id=${org} and id=${id}`;
  }
}
export async function execute(s: SessionContext, id: string, input: Input) {
  const org = s.organizationId,
    receipt = randomUUID(),
    sql = getSql();
  const info = await options(s, id);
  if (
    info.channel !== input.channel ||
    info.revision !== input.revision ||
    info.destination !== input.destination
  )
    deny("O plano ou o destino mudou. Atualize a ficha.");
  const claim = (tx: TransactionSql) =>
    claimStep(
      tx,
      s,
      id,
      input.channel,
      input.revision,
      input.destination,
      receipt,
      input.budgetRevision,
    );
  if (input.channel === "call") {
    await sql.begin(claim);
    return { phone: "+" + input.destination };
  }
  if (!info.senders.some((v) => v.id === input.sender))
    deny("Conexão indisponível.");
  if (input.channel === "email") {
    const msg = composeMail.safeParse({
      id: receipt,
      mailbox: input.sender,
      prospect: id,
      subject: input.subject,
      body: input.body,
      to: [input.destination],
      mode: "send",
    });
    if (!msg.success) deny("Confira o destinatário, assunto e mensagem.");
    await saveMessage(s, msg.data, claim);
  } else {
    const sender = input.sender;
    if (sender !== "meta" && !input.body.trim()) deny("Escreva uma mensagem.");
    const first: Spec["first"] =
      sender === "meta"
        ? { kind: "meta", model: input.template, variables: input.variables }
        : {
            kind: "text",
            body: input.body.trim(),
            actions: false,
            booking: false,
          };
    await validateContent(org, sender, first);
    const ref = await senderRef(org, sender);
    await sql.begin(async (tx) => {
      await claim(tx);
      const recipient = await resolveProspectRecipient(tx, org, id, sender);
      if (recipient.phone !== input.destination) deny("Destino divergente.");
      const name = ("Cadência · " + recipient.name).slice(0, 100);
      const spec: Spec = {
        name,
        sender,
        filters: emptySegment,
        first,
        follow: null,
        hours: 48,
        contactIds: [recipient.id],
      };
      await tx`insert into wa_campaign(id,organization_id,name,spec,state,due,sender_ref) values(${receipt},${org},${name},${JSON.stringify(spec)}::text::jsonb,'scheduled',now(),${ref})`;
      await tx`insert into wa_campaign_job(id,organization_id,campaign_id,contact_id,phone,name,lead_id,conversation_id,step,due,prospect_cadence)
 values(${randomUUID()},${org},${receipt},${recipient.id},${recipient.phone},${recipient.name},${recipient.lead},${recipient.conversation},1,now(),true)`;
    });
  }
  return { queued: true };
}
