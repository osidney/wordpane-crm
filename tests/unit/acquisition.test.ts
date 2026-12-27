import { it, expect } from "vitest";
import { classifyOrigin } from "@/server/marketing/analytics/acquisition";
import { mediaIndex, type MediaRow } from "@/server/marketing/analytics/report";
import { acquisitionText } from "@/lib/acquisition";

const row = {
  id: "1",
  manual: false,
  prospect: false,
  kind: null,
  ref: null,
  origin: null,
  headline: null,
};
const media: MediaRow = {
  provider: "meta",
  account_id: "account",
  campaign_id: "12",
  campaign_name: "Campanha de verão",
  ad_id: "23",
  ad_name: "Oferta",
  day: "2026-12-01",
  spend: 1,
  clicks: 2,
  impressions: 5,
  status: "active",
  preview_url: null,
  creative_url: null,
};
const index = mediaIndex();
index.include(media);

it("não transforma origem desconhecida ou um clique isolado em anúncio", () => {
  expect(classifyOrigin(row, index)).toBeUndefined();
  expect(
    classifyOrigin({ ...row, origin: { fbclid: "click" } }, index),
  ).toBeUndefined();
  expect(classifyOrigin({ ...row, ref: "23" }, index)).toBeUndefined();
});
it("distingue publicação, anúncio declarado e vínculo de prospecção", () => {
  expect(classifyOrigin({ ...row, kind: "post", ref: "23" }, index)?.kind).toBe(
    "post",
  );
  expect(classifyOrigin({ ...row, manual: true }, index)?.kind).toBe("manual");
  expect(classifyOrigin({ ...row, prospect: true }, index)?.kind).toBe(
    "prospect",
  );
});
it("mantém a referência direta mesmo sem campanha sincronizada", () => {
  expect(
    classifyOrigin(
      { ...row, kind: "ad", ref: "44", headline: "Conheça o CRM" },
      index,
    ),
  ).toMatchObject({ kind: "ad", detail: "Conheça o CRM" });
});
it("permite buscar campanha sem incluir identificadores de clique", () => {
  const a = classifyOrigin(
    {
      ...row,
      kind: "ad",
      ref: "23",
      prospect: true,
      origin: { fbclid: "secreto" },
    },
    index,
  );
  expect(a).toMatchObject({
    kind: "ad",
    detail: "Campanha de verão · Oferta",
    prospect: true,
  });
  expect(acquisitionText(a)).not.toContain("secreto");
});
it("só associa parâmetros de link com plataforma compatível e IDs inequívocos", () => {
  const origin = { utm_source: "instagram", utm_campaign: "12" };
  expect(classifyOrigin({ ...row, origin }, index)?.kind).toBe("ad");
  expect(
    classifyOrigin(
      { ...row, origin: { ...origin, utm_source: "google" } },
      index,
    ),
  ).toBeUndefined();
  const duplicate = mediaIndex();
  duplicate.include(media);
  duplicate.include({ ...media, account_id: "other" });
  expect(classifyOrigin({ ...row, origin }, duplicate)).toBeUndefined();
});
