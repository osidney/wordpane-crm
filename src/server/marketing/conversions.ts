import { createHash } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { ZERNIO_BASE } from "@/server/zernio";
import type { Provider } from "@/lib/marketing";
import { getMarketingReport } from "./analytics/queries";
import { marketingZernioToken } from "./connectors";

type Kind =
  | "Lead"
  | "QualifiedLead"
  | "Schedule"
  | "ProposalSent"
  | "Purchase"
  | "PaymentConfirmed";
export type Candidate = {
  id: string;
  lead: string;
  name: string;
  event: Kind;
  campaign: string;
  account: string;
  provider: Provider;
  time: number;
  amount: number | null;
  currency: string;
  state: string;
  blocked: string;
};
export type Destination = {
  accountId: string;
  profileId: string;
  destinationId: string;
};
type Internal = Candidate & {
  manager: string;
  origin: Record<string, string>;
  campaignId: string;
};
export const eventKey = (org: string, kind: Kind, id: string) =>
  createHash("sha256")
    .update(JSON.stringify(["wordpane", org, kind, id]))
    .digest("hex");
const references = [
  "gclid",
  "gbraid",
  "wbraid",
  "fbclid",
  "ttclid",
  "twclid",
  "msclkid",
  "li_fat_id",
  "epik",
  "oppref",
];
export function payload(c: Internal, d: Destination) {
  const clickIds = Object.fromEntries(
    references
      .filter((k) => /^[a-zA-Z0-9._~-]{1,512}$/.test(c.origin[k] ?? ""))
      .map((k) => [k, c.origin[k]]),
  );
  return {
    profileId: d.profileId,
    mode: "sync",
    destinations: [{ accountId: d.accountId, destinationId: d.destinationId }],
    events: [
      {
        eventName: c.event,
        eventTime: c.time,
        eventId: c.id,
        campaign: { id: c.campaignId },
        user: { clickIds },
        ...(c.amount !== null ? { value: c.amount, currency: c.currency } : {}),
        consent: {
          adUserData: "GRANTED",
          adPersonalization: "DENIED",
          adStorage: "GRANTED",
          analyticsStorage: "DENIED",
        },
      },
    ],
  };
}
const target = z.object({
  accountId: z.string().min(1),
  profileId: z.string().min(1),
  destinationId: z.string().min(1),
});
const rules = z.object({
  forwardingRules: z.array(
    target.extend({
      eventNames: z.array(z.string()).nullish(),
      sources: z.array(z.string()).nullish(),
      eventNameMap: z.record(z.string(), z.string()).nullish(),
      trackingTagProblem: z.string().nullish(),
    }),
  ),
});
export function matchingRules(raw: unknown, manager: string, event: Kind) {
  return rules
    .parse(raw)
    .forwardingRules.filter(
      (r) =>
        r.accountId === manager &&
        !r.trackingTagProblem &&
        !r.sources?.length &&
        (!r.eventNames || r.eventNames.includes(event)) &&
        !r.eventNameMap?.[event],
    )
    .map((r) => target.parse(r));
}
export function outcome(raw: unknown, d: Destination) {
  const parsed = z
    .object({
      eventsReceived: z.literal(1),
      destinations: z
        .array(
          z.object({
            accountId: z.literal(d.accountId),
            destinationId: z.literal(d.destinationId),
            eventsSent: z.number(),
            eventsFailed: z.number(),
            eventsDropped: z.number().optional(),
            eventsSkipped: z.number().optional(),
          }),
        )
        .length(1),
    })
    .safeParse(raw);
  const result = parsed.success ? parsed.data.destinations[0] : null;
  if (!result || result.eventsSkipped) return "uncertain";
  if (result.eventsFailed || result.eventsDropped) return "refused";
  return result.eventsSent === 1 ? "accepted" : "uncertain";
}
export async function candidates(
  org: string,
  currency: string,
  days: number,
  provider?: Provider,
  account?: string,
) {
  const report = await getMarketingReport(
    org,
    days,
    currency,
    false,
    undefined,
    provider,
    account,
    true, true,
  );
  const ids = report.leads.map((l) => l.id);
  if (!ids.length) return [];
  const rows = await getSql()`with base as (
 select l.*,f.qualified_stage,f.google_enabled,f.meta_enabled,f.id as funnel from lead l join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id
 join sales_funnel f on f.organization_id=l.organization_id and f.id=s.funnel_id where l.organization_id=${org} and l.id=any(${ids}::text[]) and l.removed_from_funnel_at is null
 ), events as (
 select l.id,'Lead' as kind,l.id as ref,l.created_at as ts,null::integer as cents from base l
 union all select l.id,'QualifiedLead',l.id,min(e.occurred_at),null from base l join lead_stage_event e on e.lead_id=l.id and e.organization_id=l.organization_id where e.to_stage_id=l.qualified_stage and not e.approximate group by l.id
 union all select l.id,'Schedule',b.id::text,b.created_at,null from base l join booking b on b.organization_id=l.organization_id and b.lead_id=l.id where not b.is_test and b.status='agendada'
 union all select l.id,'ProposalSent',p.id::text,p.created_at at time zone 'UTC',null from base l join crm_proposal p on p.organization_id=l.organization_id and p.contact_id=l.contact_id where p.created_at>=l.created_at at time zone 'UTC' and p.status in ('published','accepted') and not exists(select 1 from lead other where other.organization_id=l.organization_id and other.contact_id=l.contact_id and other.id<>l.id and other.created_at at time zone 'UTC'<=p.created_at)
 union all select l.id,'Purchase',l.id,max(e.occurred_at),l.amount_cents from base l join lead_stage_event e on e.lead_id=l.id and e.organization_id=l.organization_id where e.to_stage_kind='won' and not e.approximate and l.currency=${currency} and l.amount_cents>0 group by l.id,l.amount_cents
 union all select l.id,'PaymentConfirmed',a.id::text,a.payment_confirmed_at at time zone 'UTC',a.amount_cents from base l join asaas_charge a on a.organization_id=l.organization_id and a.lead_id=l.id where a.environment='production' and a.payment_status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH','DUNNING_RECEIVED') and a.payment_confirmed_at is not null and ${currency}::text='BRL'
 )
 select l.id,l.ad_origin,l.google_enabled,l.meta_enabled,e.kind,e.ref,e.cents,extract(epoch from e.ts)::bigint as epoch,
 array(select fc.provider from funnel_conversion fc where fc.organization_id=l.organization_id and fc.lead_id=l.id and fc.event=case when e.kind='QualifiedLead' then 'qualified' else 'purchase' end and fc.state<>'skipped') as queued
 from events e join base l on l.id=e.id order by e.ts desc,e.kind,e.ref`;
  const access =
    await getSql()`select a.provider,a.account_id,m.manager_id from marketing_account a left join marketing_access m using(organization_id,provider,account_id) where a.organization_id=${org} and a.enabled and a.source='zernio'`;
  const receipts =
    await getSql()`select event_id,state from marketing_conversion_receipt where organization_id=${org} and lead_id=any(${ids}::text[])`;
  const leads = new Map(report.leads.map(l=>[l.id,l]));
  const states = new Map(receipts.map(x=>[x.event_id,x.state]));
  const items: Internal[] = [];
  for (const r of rows) {
    const l = leads.get(r.id);
    if (
      !l?.accountId ||
      l.campaignId === "ungrouped" ||
      (r.kind === "Purchase" && !l.sale)
    )
      continue;
    const manager = access.find(
      (a) => a.provider === l.provider && a.account_id === l.accountId,
    )?.manager_id;
    const id = eventKey(org, r.kind, r.ref);
    const direct =
      (l.provider === "google" && r.google_enabled) ||
      (l.provider === "meta" && r.meta_enabled) ||
      r.queued.includes(l.provider);
    const hasClick = references.some((k) =>
      /^[a-zA-Z0-9._~-]{1,512}$/.test(r.ad_origin?.[k] ?? ""),
    );
    const blocked =
      direct &&
      ["QualifiedLead", "Purchase", "PaymentConfirmed"].includes(r.kind)
        ? "Conversão reservada ao funil direto"
        : !manager && process.env.WORDPANE_LOCAL_SIMULATOR !== "1"
          ? "Conecte pela Zernio"
          : !hasClick && process.env.WORDPANE_LOCAL_SIMULATOR !== "1"
            ? "Sem identificador de clique"
            : "";
    items.push({
      id,
      lead: l.id,
      name: l.name,
      event: r.kind,
      time: Number(r.epoch),
      amount: r.cents == null ? null : r.cents / 100,
      currency,
      provider: l.provider,
      account: l.accountId,
      campaign: l.campaign,
      campaignId: l.campaignId,
      state: states.get(id) ?? "",
      origin: r.ad_origin ?? {},
      manager: manager ?? "",
      blocked,
    });
  }
  return items;
}
export async function destinations(org: string, c: Internal) {
  if (c.blocked || c.state) throw Error();
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    return {
      token: "",
      options: [
        { profileId: "demo", accountId: "demo", destinationId: "Demonstração" },
      ],
    };
  const token = await marketingZernioToken(org, c.provider, c.account);
  if (!token) throw Error();
  const res = await fetch(ZERNIO_BASE + "/events/forwarding-rules", {
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(12000),
    redirect: "error",
    cache: "no-store",
  });
  if (!res.ok) throw Error();
  return {
    token,
    options: matchingRules(await res.json(), c.manager, c.event),
  };
}
export async function dispatch(
  org: string,
  user: string,
  c: Internal,
  d: Destination,
  proof: string,
  token: string,
) {
  const demo = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  if (
    !demo &&
    (process.env.MARKETING_CONVERSION_WRITES !== "1" ||
      !token ||
      d.accountId !== c.manager)
  )
    throw Error();
  const sql = getSql();
  const inserted =
    await sql`insert into marketing_conversion_receipt(organization_id,event_id,lead_id,event_name,provider,account_id,destination,approved_by,consent_ref,state) values(${org},${c.id},${c.lead},${c.event},${c.provider},${c.account},${d.destinationId},${user},${proof},'sending') on conflict do nothing returning event_id`;
  if (!inserted.length) return "duplicate";
  let state = demo ? "simulated" : "uncertain";
  if (!demo)
    try {
      const res = await fetch(ZERNIO_BASE + "/events", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          "Idempotency-Key": c.id,
        },
        body: JSON.stringify(payload(c, d)),
        signal: AbortSignal.timeout(20000),
        redirect: "error",
      });
      if (res.status === 200) state = outcome(await res.json(), d);
    } catch {
      state = "uncertain";
    }
  await sql`update marketing_conversion_receipt set state=${state} where organization_id=${org} and event_id=${c.id}`;
  return state;
}
