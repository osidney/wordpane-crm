import {
  providerNames,
  type MarketingReport,
  type Metrics,
  type Provider,
} from "./marketing";
export type PaidView = "channel" | "campaign" | "group" | "audience";
type Row = Metrics & { name: string; source: string; tracked: boolean };
export function paidRows(report: MarketingReport, view: PaidView) {
  const rows: Row[] = [];
  if (view === "channel") {
    const byProvider = new Map<Provider, Row>();
    for (const c of report.campaigns) {
      const row = byProvider.get(c.provider);
      if (!row)
        byProvider.set(c.provider, {
          ...c,
          name: providerNames[c.provider],
          source: "",
          tracked: true,
        });
      else
        for (const k of [
          "leads",
          "qualified",
          "sales",
          "revenue",
          "paid",
          "spend",
          "clicks",
          "impressions",
          "conversations",
          "proposals",
        ] as const)
          row[k] += c[k];
    }
    rows.push(...byProvider.values());
  } else if (view === "campaign")
    rows.push(
      ...report.campaigns.map((c) => ({
        ...c,
        tracked: true,
        source: providerNames[c.provider] + " · " + c.accountId,
      })),
    );
  else
    for (const d of report.dimensions || [])
      if (d.kind === view)
        rows.push({
          ...d,
          source:
            providerNames[d.provider] +
            " · " +
            d.campaign +
            " · " +
            d.accountId,
        });
  return rows.sort((a, b) => b.spend - a.spend || b.leads - a.leads);
}
export function trackingLink(
  input: string,
  provider: Provider,
  campaign: string,
  ad: string,
  group: string,
  audience: string,
) {
  try {
    const url = new URL(input.trim());
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !campaign.trim()
    )
      return "";
    for (const [key, value] of Object.entries({
      utm_source: provider,
      utm_medium: "cpc",
      utm_campaign: campaign,
      utm_content: ad,
      ad_group_id: group,
      audience_name: audience,
    })) {
      if (value.trim()) url.searchParams.set(key, value.trim());
      else url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return "";
  }
}
