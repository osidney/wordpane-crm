import { it, expect } from "vitest";
import { pickPaidRule, paidRule, type PaidRule } from "@/lib/paid-rules";
import {
  paidActions,
  resolvePaidSource,
} from "@/server/marketing/paid-rules-worker";
import type { MediaRow } from "@/server/marketing/analytics/report";

const media: MediaRow = {
  day: "2026-12-01",
  account_id: "account",
  provider: "meta",
  campaign_id: "campaign",
  campaign_name: "Lançamento",
  ad_id: "ad",
  ad_name: "Experimente",
  ad_group_id: "group",
  clicks: 0,
  impressions: 0,
  spend: 0,
  status: "active",
  preview_url: null,
  creative_url: null,
};
const source = {
  utm_source: "instagram",
  utm_campaign: "campaign",
  utm_content: "ad",
};
const match = {
  provider: "meta",
  account: "account",
  campaign: "campaign",
  ad: "ad",
  group: "group",
};
const rule = (scope: PaidRule["scope"]) => ({
  config: paidRule.parse({ ...base, scope, target: scope }),
});
const base = {
  name: "Recepção",
  account: "account",
  campaign: "campaign",
  provider: "meta",
  move: "stage",
};
it("reconhece anúncios e grupos somente com mídia sincronizada e conta inequívoca", () => {
  expect(resolvePaidSource([media], source, null)).toEqual(match);
  expect(resolvePaidSource([media], null, "ad")).toEqual(match);
  expect(resolvePaidSource([], source, null)).toBeUndefined();
  expect(
    resolvePaidSource([media, { ...media, account_id: "other" }], source, null),
  ).toBeUndefined();
});
it("não infere o anúncio nem o grupo quando a referência só identifica a campanha", () => {
  const campaign = { utm_source: "meta", utm_campaign: "campaign" };
  expect(resolvePaidSource([media], campaign, null)).toEqual({
    ...match,
    ad: undefined,
    group: undefined,
  });
  expect(
    resolvePaidSource([media], { ...campaign, ad_group_id: "group" }, null)
      ?.group,
  ).toBe("group");
});
it("bloqueia sinais divergentes", () => {
  expect(
    resolvePaidSource([media], { ...source, ad_group_id: "other" }, null),
  ).toBeUndefined();
  expect(
    resolvePaidSource([media], { ...source, utm_source: "google" }, "ad"),
  ).toBeUndefined();
  expect(
    resolvePaidSource([media], { ...source, utm_campaign: "other" }, null),
  ).toBeUndefined();
  expect(
    resolvePaidSource([media], { ...source, utm_content: "other" }, "ad"),
  ).toBeUndefined();
});
it("prioriza anúncio, conjunto e campanha sem acumular ações", () => {
  const ad = rule("ad"),
    group = rule("group"),
    campaign = rule("campaign");
  expect(pickPaidRule([campaign, ad, group], match)).toBe(ad);
  expect(pickPaidRule([campaign, group], match)).toBe(group);
  expect(pickPaidRule([campaign], match)).toBe(campaign);
  expect(pickPaidRule([campaign, ad, ad], match)).toBeUndefined();
  expect(
    pickPaidRule([campaign], { ...match, account: "other" }),
  ).toBeUndefined();
  expect(pickPaidRule([ad], { ...match, campaign: "other" })).toBeUndefined();
});
it("exige ação, prazo válido e campos conhecidos", () => {
  const c = rule("campaign").config;
  expect(paidRule.safeParse({ ...c, move: undefined }).success).toBe(false);
  expect(paidRule.safeParse({ ...c, sendMessage: "Oferta" }).success).toBe(
    false,
  );
  expect(
    paidRule.safeParse({
      ...c,
      task: { member: "m", title: "Revisar", hours: 0 },
    }).success,
  ).toBe(false);
  expect(
    paidRule.safeParse({
      ...c,
      task: { member: "m", title: "Revisar", hours: 24 },
    }).success,
  ).toBe(true);
});

it("reserva transferências para referências da conversa e integrações autenticadas", () => {
  const c = {
    ...rule("campaign").config,
    assign: "m",
    task: { member: "m", title: "Revisar", hours: 1 },
  };
  expect(paidActions(c, source, null)).toEqual({
    ...c,
    move: undefined,
    assign: undefined,
  });
  expect(
    paidActions(c, { ...source, provider_lead_id: "provider" }, null),
  ).toEqual(c);
  expect(paidActions(c, null, "ad")).toEqual(c);
});
