import { afterEach, beforeEach, vi, expect, it } from "vitest";
import {
  reviewCampaign,
  confirmCampaign,
} from "@/server/marketing/campaign-control";
const { session, query, request } = vi.hoisted(() => ({
  session: vi.fn(),
  query: vi.fn(),
  request: vi.fn(),
}));
vi.mock("@/server/marketing/access", () => ({ marketingOwner: session }));
vi.mock("@/lib/db", () => ({ getSql: () => query }));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
vi.mock("@/server/marketing/connectors", () => ({
  marketingZernioToken: async () => "fake-test-token",
}));
const input = {
  provider: "google",
  account: "123",
  campaign: "C1",
  operation: "active",
};
const change = {
  id: "ticket",
  targetId: "C1",
  type: "campaign_status",
  status: "staged",
  accountId: "abc",
  adAccountId: "123",
  platform: "google",
  body: { platform: "google", status: "active" },
};
beforeEach(() => {
  session.mockResolvedValue({ organizationId: "org", userId: "owner" });
  query.mockResolvedValue([
    { manager_id: "abc", currency: "BRL", campaign_name: "Test" },
  ]);
  vi.stubGlobal("fetch", request.mockReset());
  vi.stubEnv("MARKETING_ZERNIO_WRITES", "1");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("requires owner opt-in and never writes in simulator", async () => {
  vi.stubEnv("MARKETING_ZERNIO_WRITES", "0");
  expect((await reviewCampaign(input)).ticket).toBeUndefined();
  vi.stubEnv("MARKETING_ZERNIO_WRITES", "1");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  expect((await reviewCampaign(input)).ticket).toBeUndefined();
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  session.mockResolvedValue(null);
  expect((await reviewCampaign(input)).ticket).toBeUndefined();
  expect(request).not.toHaveBeenCalled();
});
it("requires explicit approval by the same owner and consumes the ticket once", async () => {
  const { ticket } = await reviewCampaign(input);
  expect(ticket).toBeTruthy();
  expect((await confirmCampaign(ticket!, false)).error).toBeTruthy();
  session.mockResolvedValueOnce({ organizationId: "other", userId: "owner" });
  expect((await confirmCampaign(ticket!, true)).error).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
  request
    .mockResolvedValueOnce(Response.json({ change }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ status: "active" }));
  expect((await confirmCampaign(ticket!, true)).message).toBeTruthy();
  expect(JSON.parse(request.mock.calls[0]![1].body)).toEqual({
    stage: true,
    status: "active",
    platform: "google",
  });
  expect(request.mock.calls[1]![0]).toContain("/changes/ticket/confirm");
  expect((await confirmCampaign(ticket!, true)).error).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(2);
});
it.each([
  { accountId: "other" },
  { targetId: "other" },
  { adAccountId: "999" },
  { body: { ...change.body, name: "extra" } },
])("refuses mismatching stage %j", async (override) => {
  const { ticket } = await reviewCampaign(input);
  request.mockResolvedValueOnce(
    Response.json({ change: { ...change, ...override } }, { status: 202 }),
  );
  expect((await confirmCampaign(ticket!, true)).error).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
});
it("stages Google daily budget without overriding shared budget safeguards", async () => {
  const budget = { ...input, operation: "daily", amount: 30 };
  expect(
    (await reviewCampaign({ ...budget, provider: "meta" })).ticket,
  ).toBeUndefined();
  const { ticket } = await reviewCampaign(budget);
  const body = { platform: "google", budget: { type: "daily", amount: 30 } };
  request
    .mockResolvedValueOnce(
      Response.json(
        { change: { ...change, type: "campaign_update", body } },
        { status: 202 },
      ),
    )
    .mockResolvedValueOnce(Response.json({ updated: 3 }));
  expect((await confirmCampaign(ticket!, true)).message).toBeTruthy();
  expect(JSON.parse(request.mock.calls[0]![1].body)).toEqual({
    ...body,
    stage: true,
  });
});
