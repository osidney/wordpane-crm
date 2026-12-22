"use server";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { marketingOwner, filters } from "./access";
import { readSegments, type Goals } from "@/lib/paid-dashboard";
import { businessTimezone } from "@/server/analytics/period";
import { offset } from "./analytics/report";
const amount = z.number().min(0).max(1e12);
const input = z.union([
  z.object({
    budget: amount,
    sales: z.number().int().min(0).max(1e9),
    revenue: amount,
  }),
  z.string().min(1).max(400000),
]);
export async function savePaidDashboard(
  scope: z.infer<typeof filters>,
  change: Goals | string,
) {
  const viewer = await marketingOwner(),
    f = filters.safeParse(scope),
    op = input.safeParse(change);
  if (!viewer || !f.success || !op.success)
    return "Confira os valores e seu acesso.";
  const org = viewer.organizationId,
    db = getSql(),
    { currency, provider, account, days } = f.data;
  const g = op.data;
  if (typeof g !== "string") {
    await db`insert into marketing_target(organization_id,currency,provider,account_id,days,budget,sales,revenue)
 values(${org},${currency},${provider || ""},${account || ""},${days},${g.budget},${g.sales},${g.revenue})
 on conflict(organization_id,currency,provider,account_id,days) do update set budget=excluded.budget,sales=excluded.sales,revenue=excluded.revenue`;
    return "";
  }
  if (!provider || !account) return "Selecione uma conta.";
  const end = new Intl.DateTimeFormat("sv-SE", {
    timeZone: await businessTimezone(org),
  }).format(new Date());
  let rows;
  try {
    rows = readSegments(g, offset(end, 1 - days), end);
  } catch (e) {
    return (e as Error).message;
  }
  const json = JSON.stringify(rows);
  return db.begin(async (tx) => {
    if (
      !(
        await tx`select 1 from marketing_account where organization_id=${org} and currency=${currency} and provider=${provider} and account_id=${account} and enabled for update`
      ).length
    )
      return "Conta indisponível.";
    const mismatch =
      await tx`with incoming as (select day,dimension,sum(clicks) n from jsonb_to_recordset(${json}::text::jsonb) as x(day date,dimension text,clicks bigint) group by 1,2)
 select day::text from incoming i where n is distinct from (select sum(d.clicks) from marketing_daily d where d.organization_id=${org} and d.provider=${provider} and d.account_id=${account} and d.day=i.day) limit 1`;
    if (mismatch.length)
      return (
        "Os cliques por dimensão devem somar o total da conta em " +
        mismatch[0]!.day +
        "."
      );
    await tx`delete from marketing_click_segment where organization_id=${org} and provider=${provider} and account_id=${account} and (day,dimension) in (select day,dimension from jsonb_to_recordset(${json}::text::jsonb) as x(day date,dimension text))`;
    await tx`insert into marketing_click_segment select ${org},${provider},${account},day,dimension,label,clicks from jsonb_to_recordset(${json}::text::jsonb) as x(day date,dimension text,label text,clicks bigint)`;
    return "";
  });
}
