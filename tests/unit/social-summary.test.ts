import { it, expect } from "vitest";
import { combineReports, uniqueProfiles } from "@/lib/social-summary";
function sample(impressions: number, rate: number, date = "2026-12-05") {
  return {
    daily: [{ date, impressions }],
    totals: { impressions, engagementRate: rate },
    followers: { current: 20 },
    previous: null,
    times: [],
  };
}
it("conta cada perfil uma vez por plataforma, mantendo contas sem perfil", () => {
  const list = Array.from({ length: 10 }, (_, n) => ({
    id: String(n),
    platform: "instagram" as const,
    name: "Conta " + n,
    profile: "p" + n,
  }));
  expect(
    uniqueProfiles([
      ...list,
      { ...list[0]!, id: "repeat" },
      { ...list[0]!, platform: "facebook", id: "fb" },
    ]),
  ).toHaveLength(11);
});
it("pondera engajamento, soma por data e não transforma dados ausentes em zero", () => {
  const sum = combineReports([sample(90, 10), sample(10, 20)])!;
  expect(sum.totals.impressions).toBe(100);
  expect(sum.totals.engagementRate).toBe(11);
  expect(sum.followers.current).toBe(40);
  expect(sum.totals.views).toBeNull();
  expect(sum.daily[0]?.impressions).toBe(100);
  expect(sum.previous).toBeNull();
  expect(combineReports([])).toBeUndefined();
  expect(
    combineReports([sample(1, 1), sample(2, 1, "2026-12-06")])?.daily[0]
      ?.impressions,
  ).toBeNull();
});
