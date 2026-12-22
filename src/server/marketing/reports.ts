import { createHash, randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";
import { getBranding } from "@/server/branding";
import { todayInTz, addDaysISO } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import type { MarketingReport, Metrics, Provider } from "@/lib/marketing";
import { getMarketingReport } from "./analytics";
const digest = (t: string) => createHash("sha256").update(t).digest("hex");
function totals(x: Metrics) {
  return {
    spend: x.spend,
    leads: x.leads,
    qualified: x.qualified,
    sales: x.sales,
    revenue: x.revenue,
    paid: x.paid,
    clicks: x.clicks,
    impressions: x.impressions,
  };
}
export function snapshot(
  d: MarketingReport,
  brand: { name: string; accent: string },
) {
  return {
    name: brand.name,
    accent: brand.accent,
    created: new Date().toISOString(),
    start: d.start,
    end: d.end,
    currency: d.currency,
    totals: totals(d.totals),
    comparable: d.comparable === true,
    previous: totals(d.previous),
    campaigns: d.campaigns.map((c) => ({
      name: c.name,
      provider: c.provider,
      ...totals(c),
    })),
  };
}
export type Snapshot = ReturnType<typeof snapshot>;
export function previousMonth(today: string) {
  const end = addDaysISO(today.slice(0, 8) + "01", -1);
  return { end, days: Number(end.slice(-2)), period: end.slice(0, 7) };
}
export async function makeReport(
  org: string,
  days: number,
  currency: string,
  provider?: Provider,
  account?: string,
  month?: ReturnType<typeof previousMonth>,
) {
  const db = getSql();
  const d = await getMarketingReport(
    org,
    days,
    currency,
    false,
    month?.end,
    provider,
    account,
  );
  if (!d.campaigns.length) return null;
  const data = snapshot(d, await getBranding(org));
  const [row] =
    await db`insert into marketing_report(organization_id,currency,period,snapshot)
 select ${org},${currency},${month?.period ?? null},${JSON.stringify(data)}::text::jsonb where exists(select 1 from settings_module where organization_id=${org} and module='marketing')
 and (${!month} or exists(select 1 from marketing_schedule where organization_id=${org} and currency=${currency}))
 on conflict do nothing returning id`;
  return row?.id as string | undefined;
}
export async function archives(org: string, currency: string) {
  const db = getSql();
  const [schedule, items] = await Promise.all([
    db`select 1 from marketing_schedule where organization_id=${org} and currency=${currency}`,
    db`select id,period,snapshot->>'start' as start,snapshot->>'end' as finish,created_at,expires_at from marketing_report where organization_id=${org} and currency=${currency} order by (expires_at>now()) desc nulls last,created_at desc limit 100`,
  ]);
  return {
    monthly: schedule.length > 0,
    items: items.map((i) => ({
      id: String(i.id),
      start: String(i.start),
      end: String(i.finish),
      monthly: !!i.period,
      created: new Date(i.created_at).toISOString(),
      expires: i.expires_at ? new Date(i.expires_at).toISOString() : null,
    })),
  };
}
export async function shareReport(org: string, id: string, share: boolean) {
  const token = randomBytes(32).toString("hex");
  const [item] =
    await getSql()`update marketing_report set share_digest=${share ? digest(token) : null},expires_at=case when ${share} then now()+interval '7 days' else null end where organization_id=${org} and id=${id} and exists(select 1 from settings_module where organization_id=${org} and module='marketing') returning id`;
  return item && share ? token : null;
}
export async function getSnapshot(
  key: string,
  org?: string,
): Promise<Snapshot | null> {
  const db = getSql();
  if (!org && !/^[a-f0-9]{64}$/.test(key)) return null;
  const condition = org
    ? db`r.organization_id=${org} and r.id=${key}::uuid`
    : db`r.share_digest=${digest(key)} and r.expires_at>now()`;
  const [row] =
    await db`select r.snapshot from marketing_report r join settings_module m on m.organization_id=r.organization_id and m.module='marketing' where ${condition}`;
  return row?.snapshot ?? null;
}
export async function monthlyReports() {
  const db = getSql();
  const schedules =
    await db`select s.* from marketing_schedule s join settings_module m using(organization_id) where m.module='marketing' and exists(select 1 from marketing_account a where a.organization_id=s.organization_id and a.enabled and a.currency=s.currency and a.synced_at is not null)`;
  for (const { organization_id: org, currency } of schedules) {
    try {
      const today = todayInTz(new Date(), await businessTimezone(org)),
        month = previousMonth(today);
      if (
        (
          await db`select 1 from marketing_report where organization_id=${org} and currency=${currency} and period=${month.period}`
        )[0]
      )
        continue;
      if (
        (
          await db`select 1 from marketing_account where organization_id=${org} and enabled and currency=${currency} and (synced_at is null or sync_error is not null or (synced_at at time zone timezone)::date<=${month.end}::date)`
        )[0]
      )
        continue;
      await makeReport(org, month.days, currency, undefined, undefined, month);
    } catch {
      console.warn("[marketing] relatório mensal adiado");
    }
  }
}
export function startMarketingReports() {
  const state = globalThis as typeof globalThis & {
    marketingReportTimer?: ReturnType<typeof setInterval>;
  };
  if (state.marketingReportTimer) return;
  let busy = false;
  async function run() {
    if (busy) return;
    busy = true;
    try {
      await monthlyReports();
    } catch {
      console.warn("[marketing] arquivo mensal indisponível");
    } finally {
      busy = false;
    }
  }
  state.marketingReportTimer = setInterval(run, 3600000);
  state.marketingReportTimer.unref();
  void run();
}
