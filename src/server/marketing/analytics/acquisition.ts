import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { nativeVisibility } from "@/server/access/scope";
import { providerNames } from "@/lib/marketing";
import { marketingEnabled } from "../access";
import { identify, mediaIndex, type MediaRow } from "./report";
import type { Acquisition } from "@/lib/acquisition";

type Row = {
  id: string;
  manual: boolean;
  prospect: boolean;
  origin: Record<string, string> | null;
  ref: string | null;
  kind: string | null;
  headline: string | null;
};
export function classifyOrigin(
  r: Row,
  index: ReturnType<typeof mediaIndex>,
): Acquisition | undefined {
  const match = identify(index.links, r.origin, r.kind === "ad" ? r.ref : null);
  const prospect = r.prospect;
  if (match)
    return {
      kind: "ad",
      label: "Anúncio · " + providerNames[match.campaign.provider],
      detail: [match.campaign.name, match.ad?.name].filter(Boolean).join(" · "),
      evidence:
        r.kind === "ad"
          ? "Anúncio identificado na conversa"
          : r.origin?.provider_lead_id
            ? "Campanha identificada pelo formulário integrado"
            : "Campanha identificada pelo link",
      prospect,
    };
  if (r.kind === "ad" || r.kind === "post")
    return {
      kind: r.kind,
      label: r.kind === "post" ? "Publicação" : "Anúncio",
      detail: r.headline || (r.ref ? "ID " + r.ref : ""),
      evidence: "Origem registrada na conversa",
      prospect,
    };
  if (r.manual)
    return {
      kind: "manual",
      label: "Anúncio informado",
      detail: "",
      evidence: "Origem cadastrada manualmente",
      prospect,
    };
  if (prospect)
    return {
      kind: "prospect",
      label: "Prospecção",
      detail: "",
      evidence: "Empresa vinculada à negociação",
      prospect,
    };
}
// IDs previamente autorizados pelo módulo. Nenhum identificador de clique sai do servidor.
export async function acquisitions(s: SessionContext, ids: string[]) {
  const result = new Map<string, Acquisition>();
  if (!ids.length) return result;
  const db = getSql(),
    org = s.organizationId;
  const allowProspect = canUseModule(s, "prospecting");
  const rows = await db<
    Row[]
  >`select c.id,(lower(trim(c.source)) in ('anuncio','anúncio','anúncio instagram','anúncio facebook')) is true as manual,
 case when l.removed_from_funnel_at is null then l.ad_origin end as origin,
 (${allowProspect} and exists(select from settings_module m where m.organization_id=c.organization_id and m.module='prospecting') and exists(select from prospect_company p where p.organization_id=c.organization_id and p.contact_id=c.id and p.lead_id=l.id)) as prospect,
 ref.kind,ref.ref,ref.headline
 from contact c left join lead l on l.is_primary and l.contact_id=c.id and l.organization_id=c.organization_id
 left join lateral (
 select lower(a.source_type) kind,a.source_id ref,left(a.headline,150) headline
 from ad_attribution a join conversation cv on cv.organization_id=a.organization_id and cv.id=a.conversation_id and cv.contact_id=c.id
 where ${canUseModule(s, "inbox")} and a.organization_id=c.organization_id and a.contact_id=c.id and not cv.is_test and not cv.crm_confidential ${nativeVisibility(db, s, "cv")}
 and lower(a.source_type) in ('ad','post') and (l.id is null or a.created_at<=l.created_at+interval '5 minutes')
 order by (lower(a.source_type)='ad') desc,a.created_at,a.id limit 1
 ) ref on true
 where c.organization_id=${org} and c.id=any(${db.array([...new Set(ids)])}::text[])`;
  const index = mediaIndex();
  const keys = [
    ...new Set(
      rows
        .flatMap((r) => [
          r.kind === "ad" ? r.ref : null,
          r.origin?.utm_content,
          r.origin?.utm_campaign,
        ])
        .filter((x): x is string => !!x),
    ),
  ];
  if (
    keys.length &&
    s.role === "owner" &&
    canUseModule(s, "marketing", true) &&
    (await marketingEnabled(org))
  ) {
    const media = await db<
      MediaRow[]
    >`select distinct on(d.provider,d.account_id,d.campaign_id,d.ad_id)
 d.provider,d.account_id,d.campaign_id,d.campaign_name,d.ad_id,d.ad_name,d.status,null as creative_url,null as preview_url,d.day,0 as spend,0 as clicks,0 as impressions
 from marketing_daily d join marketing_account a using(organization_id,provider,account_id)
 where d.organization_id=${org} and a.enabled and (d.campaign_id=any(${db.array(keys)}::text[]) or d.ad_id=any(${db.array(keys)}::text[]))
 order by d.provider,d.account_id,d.campaign_id,d.ad_id,d.day desc`;
    for (const m of media) index.include(m);
  }
  for (const row of rows) {
    const origin = classifyOrigin(row, index);
    if (origin) result.set(row.id, origin);
  }
  return result;
}
