import type { SocialResult } from "@/server/marketing/social-actions";
type Stats = NonNullable<SocialResult["stats"]>;
type Period = NonNullable<Stats["previous"]>;
export function uniqueProfiles(
  accounts: NonNullable<SocialResult["accounts"]>,
) {
  return [
    ...new Map(
      accounts.map((a) => [JSON.stringify([a.platform, a.profile ?? a.id]), a]),
    ).values(),
  ];
}
function total(v: (number | null | undefined)[]) {
  return v.every((x) => x != null)
    ? v.reduce<number>((s, n) => s + (n ?? 0), 0)
    : null;
}
function combine(rows: Period[]): Period {
  const dates = [
    ...new Set(rows.flatMap((r) => r.daily.map((d) => d.date))),
  ].sort();
  const daily = dates.map((date) => {
    const values = rows.map((r) => r.daily.find((d) => d.date === date));
    return {
      date,
      impressions: total(values.map((d) => d?.impressions)),
      clicks: total(values.map((d) => d?.clicks)),
      views: total(values.map((d) => d?.views)),
      engagement: total(values.map((d) => d?.engagement)),
      followersGained: total(values.map((d) => d?.followersGained)),
    };
  });
  const impressions = total(rows.map((r) => r.totals.impressions));
  const weighted = total(
    rows.map((r) =>
      r.totals.engagementRate == null
        ? null
        : r.totals.engagementRate * (r.totals.impressions ?? 0),
    ),
  );
  return {
    daily,
    totals: {
      impressions,
      views: total(rows.map((r) => r.totals.views)),
      clicks: total(rows.map((r) => r.totals.clicks)),
      engagementRate:
        impressions && weighted != null ? weighted / impressions : null,
    },
    followers: {
      current: total(rows.map((r) => r.followers.current)),
      gained: total(rows.map((r) => r.followers.gained)),
    },
  };
}
export function combineReports(rows: Stats[]): Stats | undefined {
  if (!rows.length) return;
  const previous = rows.flatMap((r) => (r.previous ? [r.previous] : []));
  return {
    ...combine(rows),
    previous: previous.length === rows.length ? combine(previous) : null,
    times: [],
  };
}
