import { getSql } from "@/lib/db";
import { formatPhone } from "@/lib/utils";
import { content, type Content } from "@/lib/wa-campaign";
import { mapCampaignText, messageKeys, renderCampaignText, type CampaignValues } from "@/lib/campaign-variables";
import { readContactProfile } from "@/server/contact-profile";
import { getBranding } from "@/server/branding";
import { CampaignError } from "./service";

export async function prepareCampaignMessage(t:{org:string;conv:string;lead:string|null;name:string}, c:Content) {
  const keys=messageKeys(c);
  const values:CampaignValues={nome:t.name};
  if(keys.has("empresa")) values.empresa=(await getBranding(t.org)).name;
  if([...keys].some(k=>!["empresa","nome","primeiro_nome"].includes(k))){
    const [row]=await getSql()`select p.id, p.phone, p.ficha->>'Serviço de interesse' service,
        u.name attendant, s.name stage, f.name funnel
      from conversation cv join contact p on p.id=cv.contact_id and p.organization_id=cv.organization_id
      left join member m on m.id=cv.assignee_id and m.organization_id=cv.organization_id
      left join "user" u on u.id=m.user_id
      left join lead l on l.id=${t.lead} and l.contact_id=p.id and l.organization_id=p.organization_id and l.removed_from_funnel_at is null
      left join pipeline_stage s on s.id=l.stage_id and s.organization_id=p.organization_id
      left join sales_funnel f on f.id=s.funnel_id and f.organization_id=p.organization_id
      where cv.id=${t.conv} and cv.organization_id=${t.org} and cv.channel='whatsapp' and p.archived_at is null`;
    if(!row) throw new CampaignError("Contato indisponível para personalização.");
    values.whatsapp=row.phone?.replace(/\D/g,"");
    values.telefone=row.phone ? formatPhone(row.phone) : "";
    values.responsavel=row.attendant;
    values.funil=row.funnel;
    values.etapa=row.stage;
    values.servico=row.service;
    if(keys.has("empresa_contato") || keys.has("cidade") || keys.has("estado")){
      const profile=(await readContactProfile(t.org,row.id))?.profile;
      values.empresa_contato=profile?.companyName;
      values.cidade=profile?.city;
      values.estado=profile?.state;
    }
  }
  const parsed=content.safeParse(mapCampaignText(c,s=>renderCampaignText(s,values)));
  if(!parsed.success) throw new CampaignError("A personalização deixou um campo vazio ou excedeu o limite da mensagem.");
  return parsed.data;
}
