import { getSql } from "@/lib/db";
import type { Goals, PaidSetup, Segment } from "@/lib/paid-dashboard";
import type { MarketingReport } from "@/lib/marketing";
export async function paidSetup(
  org: string,
  { start, end, currency }: MarketingReport,
  days: number,
  provider = "",
  account = "",
): Promise<PaidSetup> {
  const db = getSql();
  const [goals] = await db<
    Goals[]
  >`select budget::float8,sales,revenue::float8 from marketing_target where organization_id=${org} and provider=${provider} and account_id=${account} and currency=${currency} and days=${days}`;
  const segments = await db<
    Segment[]
  >`with daily as (select d.provider,d.account_id,d.day,sum(d.clicks) n from marketing_daily d join marketing_account a using(organization_id,provider,account_id)
 where d.organization_id=${org} and a.enabled and a.currency=${currency} and (${provider}='' or d.provider=${provider}) and (${account}='' or d.account_id=${account}) and d.day between ${start} and ${end} group by 1,2,3),
 valid as (select dimension,label,clicks,n,sum(clicks) over(partition by provider,account_id,day,dimension) imported from marketing_click_segment join daily using(provider,account_id,day) where organization_id=${org})
 select dimension,label,sum(clicks)::float8 clicks from valid where imported=n group by 1,2 order by 3 desc`;
  return { goals, segments };
}
