import { dealName } from "./task-deals";
import { verticalActive } from "@/server/verticals/access";
import { connectionAllowed } from "@/server/channels/connection-access";
import { needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { linkModuleVisible, nativeLinkFilter } from "@/server/access/scope";
import { mailboxScope, mailboxEnabled } from "@/server/mailbox/access";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { canConfigure } from "@/lib/auth/roles";
import { dayIsoInTz } from "@/lib/time/slots";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { asaasEnabled } from "@/server/asaas/access";
import {
  accountAccess,
  extraInboxEnabled,
  verifyThread,
} from "@/server/zernio/inbox-extra";
import { emailHistory } from "@/server/zernio/mail";
import { visibleEmails } from "@/server/zernio/dismiss-email";

export class TaskLinkError extends Error {}
export type TaskRef = { kind: string; id: string };
export type SourceLink = TaskRef & {
  label: string;
  href: string;
  externalUrl?: string;
};
export const linkKinds = [
  "conversation",
  "message",
  "contact",
  "lead",
  "project",
  "projectMilestone",
  "booking",
  "charge",
  "campaign",
  "prospect",
  "emailThread",
  "emailMessage",
  "nativeMail",
] as const;
export function pathWith(path: string, values: Record<string, string>) {
  return path + "?" + new URLSearchParams(values);
}
export function safeExternalUrl(value: unknown) {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {
    /* Links pendentes e antigos podem estar incompletos. */
  }
  return undefined;
}
export function agendaItem(kind: "meet" | "message", id: string, day: string) {
  return (
    pathWith("/agenda", { vista: "dia", data: day, tipo: kind }) +
    "#" +
    kind +
    "-" +
    encodeURIComponent(id)
  );
}
export async function taskSourceMember(org: string, userId: string) {
  const [r] = await getSql()`select m.id,m.role,
    exists(select 1 from settings_module where organization_id=m.organization_id and module='campaigns') campaigns,
    exists(select 1 from settings_module where organization_id=m.organization_id and module='prospecting') prospecting
    from member m where m.organization_id=${org} and m.user_id=${userId} limit 1`;
  return r;
}
type Member = NonNullable<Awaited<ReturnType<typeof taskSourceMember>>>;
function catalog(org: string, kind: string, m: Member) {
  const sql = getSql();
  switch (kind) {
    case "contact":
      return sql`select id,name label,phone hint from contact where organization_id=${org}`;
    case "conversation":
      return sql`select c.id,p.name label,c.channel hint from conversation c join contact p on p.id=c.contact_id and p.organization_id=c.organization_id where c.organization_id=${org} and not c.is_test`;
    case "message":
      return sql`select m.id,concat(p.name,' · ',left(coalesce(nullif(m.text,''),m.type),120)) label,c.id parent,m.created_at recent from message m join conversation c on c.id=m.conversation_id and c.organization_id=m.organization_id join contact p on p.id=c.contact_id and p.organization_id=m.organization_id where m.organization_id=${org} and not c.is_test`;
    case "project":
      return sql`select id::text id,title label from agency_project where organization_id=${org}`;
    case "projectMilestone":
      return sql`select m.id::text id,m.title label,p.title hint,p.id::text parent
        from project_milestone m join agency_project p on p.organization_id=m.organization_id and p.id=m.project_id
        where m.organization_id=${org}`;
    case "lead":
      return sql`select l.id,concat_ws(' · ',p.name,${dealName(sql)}) label,s.name hint from lead l join contact p on p.id=l.contact_id and p.organization_id=l.organization_id join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id where l.organization_id=${org} and l.removed_from_funnel_at is null`;
    case "booking":
      return (
        agendaEnabled() &&
        sql`select b.id,coalesce(nullif(b.title,''),p.name,'Reunião') label,b.meeting_link external,b.scheduled_at at time zone 'UTC' instant from booking b left join contact p on p.id=b.contact_id and p.organization_id=b.organization_id where b.organization_id=${org} and b.kind='session' and not b.is_test and b.status<>'cancelada'`
      );
    case "charge":
      return (
        asaasEnabled() &&
        canConfigure(m.role) &&
        sql`select c.id,c.description label,concat_ws(' · ',p.name,case when c.environment='sandbox' then 'Teste' end) hint,c.lead_id parent,c.invoice_url external from asaas_charge c join lead l on l.id=c.lead_id and l.organization_id=c.organization_id join contact p on p.id=l.contact_id and p.organization_id=l.organization_id where c.organization_id=${org} and c.create_state='ready' and c.payment_status is distinct from 'DELETED'`
      );
    case "campaign":
      return (
        canConfigure(m.role) &&
        m.campaigns &&
        sql`select id::text id,name label from wa_campaign where organization_id=${org}`
      );
    case "prospect":
      return (
        m.prospecting &&
        sql`select id::text id,name label,city hint from prospect_company where organization_id=${org}`
      );
    default:
      return null;
  }
}
async function emailRef(org: string, ref: TaskRef, viewer?: SessionContext): Promise<SourceLink | null> {
  if (!await extraInboxEnabled(org)) return null;
  let fields: unknown;
  try {
    fields = JSON.parse(ref.id);
  } catch {
    return null;
  }
  if (
    !Array.isArray(fields) ||
    fields.length !== (ref.kind === "emailMessage" ? 4 : 3) ||
    fields.some((v) => typeof v !== "string" || !v || v.length > 2048)
  )
    return null;
  const [account, thread, proof, message] = fields as string[];
  if (!verifyThread(org, account!, thread!, proof!) || (viewer && !await connectionAllowed(viewer,"zernio:"+account))) return null;
  const [box] =
    await getSql()`select platform,display_name from zernio_inbox_account where organization_id=${org} and account_id=${account!}`;
  if (!box || !isEmailPlatform(box.platform)) return null;
  // Uma nova resposta pode reabrir um e-mail anteriormente excluído.
  if (!(await visibleEmails(org, account!, [{ id: thread! }])).items.length) {
    const access = await accountAccess(org, account!);
    if (!access) return null;
    try {
      const history = await emailHistory(
        { ...access, accountId: account! },
        thread!,
        access.token,
      );
      const latest = history.items.at(-1)?.time;
      if (
        !latest ||
        !(await visibleEmails(org, account!, [{ id: thread!, time: latest }]))
          .items.length
      )
        return null;
    } catch {
      return null;
    }
  }
  const href = pathWith("/inbox", {
    emailAccount: account!,
    emailThread: thread!,
    emailProof: proof!,
    ...(message ? { emailMessage: message } : {}),
  });
  return {
    ...ref,
    label:
      (message ? "Mensagem de e-mail" : "Conversa por e-mail") +
      " · " +
      box.display_name,
    href,
  };
}
async function queryLinks(
  org: string,
  m: Member,
  kind: string,
  query: { ids?: string[]; q?: string },
  viewer?: SessionContext,
): Promise<SourceLink[]> {
  if (viewer?.access?.policy && !linkModuleVisible(viewer, kind)) return [];
  if ((kind === "project" || kind === "projectMilestone") &&
    (!viewer || !canUseModule(viewer,"projects") || !await verticalActive(org,"projects"))) return [];
  if (kind === "nativeMail") {
    if (!viewer || !query.ids?.length || !canUseModule(viewer,"mailbox") || !await mailboxEnabled(org)) return [];
    const pg=getSql();
    const rows=await pg<{id:string; thread:string}[]>`select m.id,m.thread_id as thread from crm_mail_message m
      join crm_mailbox b on b.id=m.mailbox_id and b.active
      where b.organization_id=${org} and m.id=any(${pg.array(query.ids)}::text[])
        and m.state in ('received','sent') ${mailboxScope(viewer)}`;
    return rows.map(row=>({kind,id:row.id,label:"Mensagem de e-mail",href:pathWith("/emails",{thread:row.thread,message:row.id})}));
  }
  if (kind === "emailThread" || kind === "emailMessage") {
    if (viewer && needsConversationFilter(viewer)) return [];
    const rows = await Promise.all(
      (query.ids ?? []).map((id) => emailRef(org, { kind, id }, viewer)),
    );
    return rows.filter((v): v is SourceLink => v !== null);
  }
  const sql = getSql(),
    base = catalog(org, kind, m);
  if (!base) return [];
  const predicate = query.ids
    ? sql`id=any(${sql.array(query.ids)}::text[])`
    : sql`strpos(lower(concat_ws(' ',label,to_jsonb(item)->>'hint')),lower(${query.q ?? ""}))>0`;
  const rows =
    await sql`select * from (${base}) item where ${predicate} ${nativeLinkFilter(sql, viewer, kind)} order by to_jsonb(item)->>'recent' desc,label,id limit ${query.ids?.length ?? 25}`;
  const timezone =
    kind === "booking" && rows.length
      ? (await getSettings(org)).timezone
      : "UTC";
  return rows.map((r) => {
    const id = r.id as string;
    const destinations: Record<string, () => string> = {
      contact: () => pathWith("/contacts", { contato: id }),
      conversation: () => pathWith("/inbox", { conversation: id }),
      message: () =>
        pathWith("/inbox", { conversation: r.parent, message: id }),
      project: () => pathWith("/projetos", { projeto: id }),
      projectMilestone: () => pathWith("/projetos", { projeto: r.parent, guia: "etapas" })+"#etapa-"+id,
      lead: () => pathWith("/pipeline", { oferta: id }),
      charge: () =>
        "/pipeline/" +
        encodeURIComponent(r.parent) +
        "/cobrancas#charge-" +
        encodeURIComponent(id),
      booking: () =>
        agendaItem("meet", id, dayIsoInTz(new Date(r.instant), timezone)),
      campaign: () => pathWith("/campanhas", { campanha: id }),
      prospect: () => pathWith("/prospeccao", { empresa: id }),
    };
    return {
      kind,
      id,
      label: [r.label, r.hint].filter(Boolean).join(" · "),
      href: destinations[kind]!(),
      externalUrl: safeExternalUrl(r.external),
    };
  });
}
export async function searchTaskLinks(
  org: string,
  userId: string,
  kind: string,
  q: string,
  id?: string,
  viewer?: SessionContext,
) {
  if (!linkKinds.some((k) => k === kind))
    throw new TaskLinkError("Selecione um tipo de vínculo válido.");
  const m = await taskSourceMember(org, userId);
  return m ? queryLinks(org, m, kind, id ? { ids: [id] } : { q }, viewer) : [];
}
export async function resolveTaskLinks(
  org: string,
  links: readonly TaskRef[],
  userId: string,
  viewer?: SessionContext,
): Promise<SourceLink[]> {
  if (!links.length) return [];
  const m = await taskSourceMember(org, userId);
  if (!m) return [];
  const kinds = [...new Set(links.map((l) => l.kind))];
  const rows = (
    await Promise.all(
      kinds.map((k) =>
        queryLinks(org, m, k, {
          ids: links.filter((l) => l.kind === k).map((l) => l.id),
        }, viewer),
      ),
    )
  ).flat();
  return links.flatMap(
    (l) => rows.find((r) => r.kind === l.kind && r.id === l.id) ?? [],
  );
}
export async function validateTaskLinks(
  org: string,
  links: readonly TaskRef[],
  userId: string,
  viewer?: SessionContext,
) {
  if ((await resolveTaskLinks(org, links, userId, viewer)).length !== links.length) {
    throw new TaskLinkError(
      "Um dos registros selecionados está indisponível para esta conta.",
    );
  }
  const threads = new Map<
    string,
    { accountId: string; thread: string; messages: Set<string> }
  >();
  for (const ref of links.filter(
    (l) => l.kind === "emailMessage" || l.kind === "emailThread",
  )) {
    const [accountId, thread, , message] = JSON.parse(ref.id) as [
      string,
      string,
      string,
      string?,
    ];
    const key = JSON.stringify([accountId, thread]);
    let group = threads.get(key);
    if (!group) {
      group = { accountId, thread, messages: new Set() };
      threads.set(key, group);
    }
    if (message) group.messages.add(message);
  }
  for (const { accountId, thread, messages } of threads.values()) {
    const box = await accountAccess(org, accountId);
    if (!box) throw new TaskLinkError("Caixa de e-mail desconectada.");
    let history;
    try {
      history = await emailHistory({ ...box, accountId }, thread, box.token);
    } catch {
      throw new TaskLinkError(
        "Não foi possível confirmar a conversa na caixa de e-mail.",
      );
    }
    if (
      !history.items.length ||
      [...messages].some((id) => !history.items.some((item) => item.id === id))
    )
      throw new TaskLinkError(
        "A mensagem selecionada já não está disponível nesta conversa.",
      );
  }
}
