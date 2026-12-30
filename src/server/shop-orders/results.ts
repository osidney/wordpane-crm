import { getSql } from "@/lib/db";
import { nativeVisibility } from "@/server/access/scope";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { shopOrdersEnabled } from "./service";

export async function shopReportAccess(session: SessionContext) {
  return (
    canUseModule(session, "results") &&
    canUseModule(session, "inbox") &&
    (await shopOrdersEnabled(session.organizationId))
  );
}

export async function shopResults(
  viewer: SessionContext,
  days: number,
  currency: string,
) {
  const pg = getSql(),
    org = viewer.organizationId;
  if (!(await shopReportAccess(viewer))) throw Error("shop_report_denied");
  const visible = pg`select sh.id,sh.title,sh.first_click,sh.lead_id,sh.ai,sh.sent_at,sh.conversation_id,
  store.name as store_name,store.provider,ct.name as customer, sh.item_id
  from shop_share sh
  join shop_catalog_item i on i.organization_id=sh.organization_id and i.id=sh.item_id
  join shop_order_connection store on store.organization_id=i.organization_id and store.id=i.connection_id
  join message m on m.organization_id=sh.organization_id and m.id=sh.message_id and m.status<>'failed'
  join conversation c on c.organization_id=sh.organization_id and c.id=sh.conversation_id and not c.is_test
  join contact ct on ct.organization_id=c.organization_id and ct.id=c.contact_id and ct.id=sh.contact_id and ct.archived_at is null
  where sh.organization_id=${org} and sh.sent_at>=now()-make_interval(days=>${days}) ${nativeVisibility(pg, viewer, "c")}`;
  const [totals, recent] = await Promise.all([
    pg<
      {
        title: string | null;
        store_name: string | null;
        sends: number;
        clicked: number;
        orders: number;
        revenue: string;
        other: number;
        ai: number;
        linked: number;
      }[]
    >`
    with visible as (${visible}), purchases as (
       select a.share_id,count(*) n,sum(a.amount) filter(where a.currency=${currency}) revenue,
        count(*) filter(where a.currency is distinct from ${currency} or a.amount is null) other
       from shop_assisted_purchase a join visible v on v.id=a.share_id
       where a.organization_id=${org} and a.placed_at>=now()-make_interval(days=>${days}) group by a.share_id
    ) select v.title,v.store_name,count(*)::int sends,count(v.first_click)::int clicked,
     coalesce(sum(p.n),0)::int orders,coalesce(sum(p.revenue),0)::text revenue,
     coalesce(sum(p.other),0)::int other,count(*) filter(where v.ai)::int ai,count(v.lead_id)::int linked
    from visible v left join purchases p on p.share_id=v.id
    group by grouping sets ((),(v.store_name,v.item_id,v.title)) order by grouping(v.item_id) desc,orders desc,sends desc,v.title limit 11`,
    pg<
      {
        id: string;
        customer: string;
        title: string;
        conversation_id: string;
        sent_at: Date;
        first_click: Date | null;
        ai: boolean;
        provider: string;
      }[]
    >`
     with visible as (${visible}) select * from visible order by sent_at desc,id limit 8`,
  ]);
  return { summary: totals[0]!, products: totals.slice(1), recent };
}
