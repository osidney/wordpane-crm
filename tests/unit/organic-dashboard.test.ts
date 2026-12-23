import { vi, expect, it, afterEach } from "vitest";
import { brasilSlot, segments, series } from "@/lib/organic-metrics";
import { organicStats, sampleOrganic } from "@/server/marketing/social-api";

afterEach(() => {
  vi.unstubAllGlobals();
});
it("mantém a virada do domingo na conversão dos horários de Brasília", () => {
  expect(brasilSlot({ hour: 1, day_of_week: 0 })).toEqual({ hour: 22, day: 6 });
  expect(brasilSlot({ hour: 3, day_of_week: 0 })).toEqual({ hour: 0, day: 0 });
});
it("preserva lacunas, saldos negativos e dias sem cliques", () => {
  const points = [
    { date: "a", clicks: 0 },
    { date: "b" },
    { date: "c", followersGained: -4, clicks: 5 },
  ];
  expect(series(points, 3)).toEqual([0, null, 5]);
  expect(series(points, 4)).toEqual([null, null, -4]);
  expect(segments(series(points, 3), 0, 5, 20, 20)).toHaveLength(2);
  expect(segments([0, 0], 0, 0, 40, 10).join("")).not.toContain("NaN");
});
it.each([7, 30, 90])(
  "compara janelas contíguas de %i dias sem truncar o mapa",
  async (days) => {
    const fake = vi.fn(async (url: string) => {
      if (url.includes("best-time"))
        return Response.json({
          slots: Array.from({ length: 7 }, (_, i) => ({
            day_of_week: i,
            hour: 12,
            post_count: 2,
            avg_engagement: i,
          })),
        });
      return Response.json({
        totals: { impressions: 123 },
        followers: { gained: -3 },
        daily: [
          { date: "2026-12-03", views: 3 },
          { date: "2026-12-01", views: 1 },
        ],
      });
    });
    vi.stubGlobal("fetch", fake);
    const r = await organicStats(
      "key",
      { profile: "p", id: "account", platform: "instagram", name: "A" },
      days,
    );
    const [now, prior] = fake.mock.calls
      .filter(([u]) => u.includes("dashboard"))
      .map(([u]) => new URL(u).searchParams);
    expect(
      Date.parse(now!.get("fromDate")!) - Date.parse(prior!.get("toDate")!),
    ).toBe(86400000);
    expect(
      Date.parse(now!.get("toDate")!) - Date.parse(prior!.get("toDate")!),
    ).toBe(days * 86400000);
    expect(r.times).toHaveLength(7);
    expect(r.previous?.daily[0]?.views).toBe(1);
    expect(sampleOrganic(days, "local-insta").daily).toHaveLength(days);
  },
);
it("preserva o período atual se a comparação ou os horários falharem", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ totals: { impressions: 0 }, followers: {} }),
      )
      .mockRejectedValue(Error("offline")),
  );
  const r = await organicStats(
    "key",
    { profile: "p", id: "account", platform: "instagram", name: "A" },
    7,
  );
  expect(r.previous).toBeNull();
  expect(r.times).toEqual([]);
  expect(r.totals.impressions).toBe(0);
});
