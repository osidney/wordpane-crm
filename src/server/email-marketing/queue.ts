import { createHmac, randomInt } from "node:crypto";
import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { blankSpec, distribution, issues, specSchema, type Spec } from "@/lib/email-marketing/campaign";
import { getRecipient, recipientSnapshot } from "./audience";
import { requireEmailMarketing } from "./module";
import { identity, mailSettings, MarketingError } from "./sender";

const changed = () => new MarketingError("A campanha mudou. Reabra o rascunho antes de continuar.");
export async function saveDraft(org: string, user: string, spec: Spec, id?: string, revision?: number) {
  const sql = getSql();
  const body = JSON.stringify(spec);
  const [row] = id
    ? await sql`update email_marketing_campaigns set name=${spec.name},spec=${body}::text::jsonb,
    revision=revision+1,updated_at=now(),actor_id=${user} where organization_id=${org} and id=${id}
    and state='draft' and revision=${revision ?? 0} returning id,revision`
    : await sql`insert into email_marketing_campaigns(organization_id,actor_id,name,spec)
    values(${org},${user},${spec.name},${body}::text::jsonb) returning id,revision`;
  if (!row) throw changed();
  return { id: row.id as string, revision: Number(row.revision) };
}

export async function review(org: string, spec: Spec, exclusions = false) {
  const [sender, { rows, excluded }] = await Promise.all([
    mailSettings(org),
    spec.listId ? recipientSnapshot(org, spec.listId, exclusions) : { rows: [], excluded: null },
  ]);
  const errors = issues(spec, rows.length);
  if (!sender.enabled) errors.push("Ative o envio de campanhas em Configurações.");
  rows.sort((a, b) => a.contactId.localeCompare(b.contactId));
  const token = createHmac("sha256", getEnv().BETTER_AUTH_SECRET)
    .update(JSON.stringify([org, spec, sender, rows]))
    .digest("hex");
  return { sender, rows, summary: { count: rows.length, excluded, errors, token } };
}

export async function launch(
  org: string,
  user: string,
  id: string,
  revision: number,
  spec: Spec,
  token: string,
  date: string | null,
) {
  const { sender, rows, summary } = await review(org, spec);
  if (summary.errors.length) throw new MarketingError(summary.errors[0]);
  if (summary.token !== token)
    throw new MarketingError("O público ou os ajustes mudaram. Revise o envio novamente.");
  if (date && +new Date(date) <= Date.now()) throw new MarketingError("Selecione uma data futura.");
  // Uniform draw without replacement. The remainder never participates in the sample.
  for (let i = rows.length - 1; i > 0; i--) {
    const k = randomInt(i + 1);
    [rows[i], rows[k]] = [rows[k]!, rows[i]!];
  }
  const { total } = distribution(rows.length, spec);
  const sql = getSql();
  return sql.begin(async (tx) => {
    await requireEmailMarketing(tx, org);
    const [enabled] = await tx`select 1 from email_marketing_settings
      where organization_id=${org} and enabled and from_email=${sender.fromEmail} for share`;
    if (!enabled) throw new MarketingError("Revise o remetente e a ativação do envio.");
    const result =
      await tx`update email_marketing_campaigns set state='scheduled',scheduled_at=coalesce(${date}::timestamptz,now()),
   sender=${JSON.stringify(identity(sender))}::text::jsonb,actor_id=${user},revision=revision+1,updated_at=now()
   where organization_id=${org} and state='draft' and id=${id} and revision=${revision} and spec=${JSON.stringify(spec)}::text::jsonb returning id`;
    if (!result.length) throw changed();
    for (let offset = 0; offset < rows.length; offset += 500) {
      const batch = rows.slice(offset, offset + 500).map(({ contactId, email, name }, j) => {
        const index = j + offset,
          sample = index < total;
        return {
          campaign_id: id,
          organization_id: org,
          contact_id: contactId,
          email,
          name,
          variant: sample ? index % 3 : 0,
          sample,
          state: total && !sample ? "held" : "pending",
        };
      });
      await tx`insert into email_marketing_jobs ${tx(batch)}`;
    }
    return { id };
  });
}

// O fluxo mantém o módulo e a versão da jornada ativos até gravar o job e a espera.
export async function enqueueJourney(tx: TransactionSql, data: {
  org: string;
  journeyId: string;
  key: string;
  name: string;
  contactId: string;
  templateId: string;
  subject: string;
  actorId: string;
}) {
  const { org, journeyId, key, name, contactId, templateId, subject, actorId } = data;
  const [sender, contact, [template]] = await Promise.all([
    mailSettings(org),
    getRecipient(org, contactId),
    tx`select blocks from email_marketing_templates where organization_id=${org} and id=${templateId} and kind='template'`,
  ]);
  if (!sender.enabled || !contact || !template)
    throw new MarketingError("Verifique SMTP, autorização do contato e modelo.");
  const spec = specSchema.parse({ ...blankSpec(name, template.blocks), subjects: [subject, "", ""] });
  if (issues(spec, 1).length) throw new MarketingError("Revise o modelo da automação.");
  const [c] =
    await tx`insert into email_marketing_campaigns(organization_id,actor_id,journey_id,name,state,spec,sender,scheduled_at)
   values(${org},${actorId},${journeyId},${name},'journey',${JSON.stringify(spec)}::text::jsonb,${JSON.stringify(identity(sender))}::text::jsonb,now())
   on conflict(organization_id,journey_id)do update set updated_at=now() returning id`;
  const [job] =
    await tx`insert into email_marketing_jobs(organization_id,campaign_id,journey_key,contact_id,email,name,state,variant)
   values(${org},${c!.id},${key},${contactId},${contact.email},${contact.name},'pending',0)
   on conflict(organization_id,journey_key)do update set journey_key=excluded.journey_key returning id`;
  return job!.id as string;
}
export async function selectWinner(org: string, id: string, variant: number, auto = false) {
  const sql = getSql();
  return sql.begin(async (tx) => {
    await requireEmailMarketing(tx, org);
    const [c] =
      await tx`update email_marketing_campaigns set winner=${variant},state='running',updated_at=now()
   where organization_id=${org} and id=${id} and state=${auto ? "testing" : "review"} and winner is null
    and decision_at<=now() returning id`;
    if (!c) throw changed();
    await tx`update email_marketing_jobs set state='pending',variant=${variant} where organization_id=${org} and campaign_id=${id} and state='held'`;
    return { id };
  });
}
export async function control(org: string, user: string, id: string, op: "resume" | "pause" | "duplicate") {
  const sql = getSql();
  if (op === "duplicate") {
    const [c] =
      await sql`select spec from email_marketing_campaigns where organization_id=${org} and id=${id}`;
    if (!c) throw changed();
    const spec = specSchema.parse(c.spec);
    return saveDraft(org, user, { ...spec, name: ("Cópia de " + spec.name).slice(0, 100) });
  }
  return sql.begin(async (tx) => {
    await requireEmailMarketing(tx, org);
    const result =
      op === "pause"
        ? await tx`update email_marketing_campaigns set previous_state=state,state='paused',updated_at=now()
 where organization_id=${org} and id=${id} and state in ('scheduled','running','testing') returning id`
        : await tx`update email_marketing_campaigns set state=previous_state,actor_id=${user},updated_at=now()
 where organization_id=${org} and id=${id} and state='paused' and previous_state is not null returning id`;
    if (!result.length) throw changed();
    return { id };
  });
}
