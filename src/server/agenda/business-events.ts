import { canUseModule, type CrmModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { dayIsoInTz } from "@/lib/time/slots";
import { nativeLinkFilter, nativeVisibility } from "@/server/access/scope";
import { asaasEnabled } from "@/server/asaas/access";
import { commerceAdmin } from "@/server/commerce-access";
import { event, type UnifiedEntry, type UnifiedInput } from "./unified-types";

type Row = {
  id: string;
  at: Date | string;
  title: string;
  customer: string;
  ref: string;
  owner?: string;
  state?: string;
  estimate?: boolean;
  overdue?: boolean;
};

/** Only business dates stored by the owning module. Never call a provider or
 * infer outstanding installments from a subscription's first payment. */
export async function businessEvents(
  input: UnifiedInput,
  modulesOnly = false,
): Promise<UnifiedEntry[]> {
  const { org, viewer, modules, team, memberId, start, end, timezone } = input;
  if (org !== viewer.organizationId || end <= start) return [];
  const pg = getSql();
  const from = dayIsoInTz(start, timezone);
  const to = dayIsoInTz(new Date(end.getTime() - 1), timezone);
  const range = pg`between ${from}::date and ${to}::date`;
  const since = start.toISOString(),
    until = end.toISOString();
  const permitted = (key: CrmModule) =>
    modules.has(key) && canUseModule(viewer, key);
  const commerce = team && modules.has("commerce") && commerceAdmin(viewer);
  const contacts = team && canUseModule(viewer, "contacts");
  const verticals = (["barber", "clinic"] as const).filter(
    (m) => contacts && permitted(m),
  );
  const jobs: Promise<UnifiedEntry[]>[] = [];
  type Fields = Pick<
    Parameters<typeof event>[1],
    | "name"
    | "status"
    | "href"
    | "kind"
    | "description"
    | "attention"
    | "channel"
    | "failed"
  >;
  function read(
    prefix: string,
    query: Promise<Row[]>,
    format: (row: Row) => Fields,
  ) {
    jobs.push(
      query.then((rows) =>
        rows.map((row) =>
          event(input, {
            id: prefix + ":" + row.id,
            at: row.at,
            customer: row.customer,
            owner: row.owner ?? undefined,
            automatic: false,
            ...format(row),
          }),
        ),
      ),
    );
  }
  if (!modulesOnly && commerce) {
    // The contract's end and minimum dates are exclusive, as on the contract screen.
    read(
      "contract",
      pg<Row[]>`
 select c.id||':'||d.stage id,d.day::text as at,c.snapshot->>'name' title,p.name customer,d.stage ref,
 case when c.is_renewal and c.state<>'pending' then 'renewal' else c.state end state
 from commerce_contract c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
 cross join lateral (values ('start',c.starts_on),('minimum',c.minimum_until-1),('end',c.ends_on-1)) d(stage,day)
 where c.organization_id=${org} and (c.state in ('accepted','active') or (c.state='pending' and d.stage='start')) and d.day ${range}
 and (d.stage<>'minimum' or (c.minimum_until>c.starts_on and c.minimum_until<c.ends_on))
 and (d.stage<>'end' or c.ends_on>c.starts_on)
 `,
      (r) => {
        if (r.state === "pending")
          return {
            kind: "contract",
            name: r.title || "Contrato",
            description: r.customer,
            status: "Início previsto · aguarda aceite",
            href: "/contratos",
            attention: true,
          };
        const first = r.ref === "start",
          renew = first && r.state === "renewal";
        const status = first
          ? renew
            ? "Início da renovação"
            : "Início da vigência"
          : r.ref === "end"
            ? "Fim da vigência"
            : "Fim da permanência mínima";
        return {
          kind: renew ? "renewal" : first ? "service" : "contract",
          name: r.title || "Serviço contratado",
          description: r.customer,
          status,
          href: "/contratos",
          attention: !first,
        };
      },
    );
    if (asaasEnabled())
      read(
        "commerce-bill",
        pg<Row[]>`
 select b.environment||':'||b.payment_id id,b.due::text as at,c.snapshot->>'name' title,p.name customer,o.part ref,b.status state
 from commerce_bill b join commerce_order o on o.organization_id=b.organization_id and o.environment=b.environment and o.id=b.order_id
 join commerce_contract c on c.organization_id=o.organization_id and c.id=o.contract_id
 join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
 join asaas_connection a on a.organization_id=b.organization_id and a.environment=b.environment and a.active
 where b.organization_id=${org} and b.environment='production' and b.due ${range}
 and b.status in ('PENDING','OVERDUE') and o.state='ready' and c.state in ('active','accepted')
 and not exists(select 1 from asaas_charge q where q.organization_id=b.organization_id and q.environment=b.environment
 and q.provider_id=b.payment_id and q.create_state='ready' and q.payment_status is distinct from 'DELETED')`,
        (r) => ({
          kind: "billing",
          name: r.title || "Serviço contratado",
          description:
            r.customer +
            " · " +
            (r.ref === "setup" ? "Implantação" : "Parcela do serviço"),
          status: r.state === "OVERDUE" ? "Vencida" : "A vencer",
          href: "/contratos",
          attention: r.state === "OVERDUE",
        }),
      );
  }
  if (permitted("agency")) {
    if (team)
      read(
        "agency-contract",
        pg<Row[]>`
 select c.id,c.renews_on::text as at,c.title,a.name customer,a.id ref
 from agency_contract c join agency_account a on a.organization_id=c.organization_id and a.id=c.account_id
 where c.organization_id=${org} and c.state='active' and c.renews_on ${range}`,
        (r) => ({
          kind: "renewal",
          name: r.title,
          status: "Renovação prevista",
          description: r.customer,
          href: "/agencias?conta=" + r.ref + "#contrato-" + r.id,
          attention: true,
        }),
      );
    read(
      "agency-delivery",
      pg<Row[]>`
 select d.id,d.due_date::text as at,d.title,a.name customer,a.id ref,u.name owner,d.state
 from agency_delivery d join agency_project p on p.organization_id=d.organization_id and p.id=d.project_id
 join agency_account a on a.organization_id=p.organization_id and a.id=p.account_id
 left join member m on m.organization_id=p.organization_id and m.id=p.owner_id
 left join "user" u on u.id=m.user_id
 where d.organization_id=${org} and d.due_date ${range} and d.state<>'approved' and p.state<>'done'
 ${team ? pg`` : pg`and p.owner_id=${memberId}`}`,
      (r) => ({
        kind: "delivery",
        name: r.title,
        status:
          r.state === "review"
            ? "Em aprovação"
            : r.state === "changes"
              ? "Ajustes solicitados"
              : "Entrega prevista",
        description: r.customer,
        href: "/agencias?conta=" + r.ref + "#entrega-" + r.id,
        attention: r.state === "changes",
      }),
    );
  }
  if (!team) return (await Promise.all(jobs)).flat();
  if (!modulesOnly && contacts) {
    // Match the configured audience and the CRM's Feb 29 policy. No guessed birthday year.
    read(
      "birthday",
      pg<Row[]>`
 with days as (
 select ${from}::date+n as day from generate_series(0,${to}::date-${from}::date) n
 ), keys as (
 select day,to_char(day,'MMDD')::int as code from days
 union all select day,229 from days where to_char(day,'MMDD')='0228' and extract(month from day+1)=3
 )
 select c.id||':'||d.day::text id,d.day::text as at,c.name title,c.name customer,c.id ref,b.state
 from keys d join contact c on c.birthday_key=d.code
 join birthday_settings s on s.organization_id=c.organization_id
 left join birthday_event b on b.organization_id=c.organization_id and b.contact_id=c.id and b.event_year=extract(year from d.day)
 where c.organization_id=${org} and c.archived_at is null and s.spec->>'mode' in ('dashboard','task','send')
 and b.task_id is null and not exists(select from conversation cv where cv.organization_id=c.organization_id and cv.contact_id=c.id and cv.is_test)
 and (s.spec->>'audience'='all' or (${modules.has("gym")} and exists(select 1 from gym_membership gm where gm.organization_id=c.organization_id and gm.contact_id=c.id
 and gm.status='active' and gm.start_date<=d.day and (gm.end_date is null or gm.end_date>=d.day)
 and (s.spec->>'audience'='students' or (s.spec->>'audience'='unit' and gm.unit_id::text=s.spec->>'unit')))))
 ${nativeLinkFilter(pg, viewer, "contact", "c")}`,
      (r) => ({
        kind: "birthday",
        name: r.title,
        description: "Aniversário do contato",
        status:
          r.state === "sent"
            ? "Mensagem enviada"
            : r.state === "failed"
              ? "Falha no envio"
              : r.state === "uncertain"
                ? "Verificar envio"
                : "Aniversário",
        failed: r.state === "failed",
        attention: r.state === "failed" || r.state === "uncertain",
        href: "/contacts?contato=" + encodeURIComponent(r.ref),
      }),
    );
  }
  if (!modulesOnly && modules.has("shop_orders") && canUseModule(viewer, "inbox"))
    read(
      "digital",
      pg<Row[]>`
 select distinct on (s.connection_id,s.external_id) s.connection_id::text||':'||s.external_id id,s.renewal_at as at,k.name title,c.name customer,cv.id ref,s.status state
 from shop_digital_subscription s join shop_order_connection k on k.organization_id=s.organization_id and k.id=s.connection_id and k.mode='digital'
 join shop_order o on o.organization_id=s.organization_id and o.connection_id=s.connection_id and o.digital_subscription_id=s.external_id
 join contact c on c.organization_id=o.organization_id and c.id=o.contact_id and c.archived_at is null
 join conversation cv on cv.organization_id=c.organization_id and cv.contact_id=c.id and not cv.is_test
 where s.organization_id=${org} and s.renewal_at>=${since}::timestamptz and s.renewal_at<${until}::timestamptz
 and s.status in ('Ativa','Em teste','Aguardando pagamento','Em atraso','Renovação recusada') ${nativeVisibility(pg, viewer, "cv")}
 order by s.connection_id,s.external_id,o.placed_at desc nulls last,cv.id`,
      (r) => ({
        kind: "renewal",
        name: r.customer,
        status:
          r.state === "Em atraso" || r.state === "Renovação recusada"
            ? r.state
            : "Renovação prevista",
        attention: r.state === "Em atraso" || r.state === "Renovação recusada",
        description: "Assinatura digital · " + r.title,
        href: "/inbox?conversation=" + encodeURIComponent(r.ref),
      }),
    );
  if (permitted("gym"))
    read(
      "gym-plan",
      pg<Row[]>`
 select g.id,g.end_date::text as at,p.name title,c.name customer,c.id ref from gym_membership g
 join gym_plan p on p.organization_id=g.organization_id and p.id=g.plan_id
 join contact c on c.organization_id=g.organization_id and c.id=g.contact_id and c.archived_at is null
 where g.organization_id=${org} and g.status='active' and g.end_date ${range}`,
      (r) => ({
        kind: "service",
        name: r.title,
        description: "Academia · " + r.customer,
        status: "Fim da matrícula",
        href: "/academias?guia=members&matricula=" + r.id + "&contato=" + encodeURIComponent(r.ref),
        attention: true,
      }),
    );
  if (permitted("aesthetics"))
    read(
      "aesthetics",
      pg<Row[]>`
 select p.id,p.expires_on::text as at,p.name title,c.name customer,p.id ref from aesthetics_package p
 join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
 where p.organization_id=${org} and p.cancelled_at is null and p.expires_on ${range} and p.sessions>p.used_sessions`,
      (r) => ({
        kind: "package",
        name: r.title,
        description: "Estética · " + r.customer,
        status: "Fim da validade",
        href: "/esteticas?guia=packages&pacote=" + r.ref,
        attention: true,
      }),
    );
  if (permitted("petshop"))
    read(
      "petshop",
      pg<Row[]>`
 select p.id,p.expires_on::text as at,p.title,c.name customer,a.name ref from petshop_package p
 join petshop_pet a on a.organization_id=p.organization_id and a.id=p.pet_id and not a.archived
 join contact c on c.organization_id=a.organization_id and c.id=a.contact_id and c.archived_at is null
 where p.organization_id=${org} and p.expires_on ${range} and p.credits>p.consumed`,
      (r) => ({
        kind: "package",
        name: r.title,
        description: "Pet shop · " + r.ref + " · " + r.customer,
        status: "Fim da validade",
        href: "/petshops?guia=pacotes&pacote=" + r.id,
        attention: true,
      }),
    );
  if (verticals.length)
    read(
      "vertical",
      pg<Row[]>`
 select p.id,p.expires_on::text as at,s.name title,c.name customer,p.module ref from vertical_package p
 join vertical_service s on s.organization_id=p.organization_id and s.module=p.module and s.id=p.service_id
 join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
 where p.organization_id=${org} and p.module=any(${verticals}::text[]) and p.status='active' and p.expires_on ${range} and p.total>p.used`,
      (r) => ({
        kind: "package",
        name: r.title,
        description:
          (r.ref === "barber" ? "Barbearia" : "Clínica") + " · " + r.customer,
        status: "Fim da validade",
        href: r.ref === "barber" ? "/barbearias?guia=pacotes&pacote=" + r.id : "/clinicas",
        attention: true,
      }),
    );
  if (permitted("food"))
    read(
      "food",
      pg<Row[]>`
 select o.id,coalesce(o.scheduled_at,o.estimate_at) as at,o.scheduled_at is null as estimate,
 (o.state in ('new','preparing','ready','dispatched') and coalesce(o.scheduled_at,o.estimate_at)<now()) as overdue,o.number::text||case when o.table_number is not null then ' · Mesa '||o.table_number::text else '' end title,o.buyer_name customer,o.shop_id ref,o.fulfillment state
 from food_order o where o.organization_id=${org} and coalesce(o.scheduled_at,o.estimate_at)>=${since}::timestamptz and coalesce(o.scheduled_at,o.estimate_at)<${until}::timestamptz and o.state not in ('cancelled','completed','awaiting')`,
      (r) => ({
        kind: "order",
        name: "Pedido #" + r.title,
        attention: r.overdue,
        status:
          (r.state === "pickup"
            ? "Retirada"
            : r.state === "delivery"
              ? "Entrega"
              : "Mesa") + (r.overdue ? " · fora do prazo" : r.estimate ? " · previsão" : " · agendada"),
        description: r.customer || "Pedido agendado",
        href: "/cardapios?loja=" + r.ref + "&pedido=" + r.id,
      }),
    );
  return (await Promise.all(jobs)).flat();
}
