import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import type { Submission } from "@/server/forms/intake";

export function canReviewForms(s: SessionContext) {
  return canConfigure(s.role) && canUseModule(s, "settings", true) && !needsConversationFilter(s);
}

export async function funnelNotices(s: SessionContext) {
  const pg = getSql(), org = s.organizationId;
  const visible = needsConversationFilter(s)
    ? pg`and crm_can_read_contact(n.organization_id,c.id,m.id,${s.access!.policy?.scope ?? "all"},${s.access!.policy?.triage ?? true})`
    : pg``;
  const leads = canUseModule(s, "pipeline") ? await pg`
    select n.id,n.arrived_at due,l.id as target,c.name,l.deal_title,f.name as funnel,st.name as stage,st.color as color
    from funnel_notice n
    join member m on m.organization_id=n.organization_id and m.user_id=${s.userId}
    join lead l on l.organization_id=n.organization_id and l.id=n.lead_id
    join contact c on c.organization_id=n.organization_id and c.id=l.contact_id
    join pipeline_stage st on st.organization_id=n.organization_id and st.id=l.stage_id
    join sales_funnel f on f.organization_id=n.organization_id and f.id=st.funnel_id
    where n.organization_id=${org} and l.removed_from_funnel_at is null and c.archived_at is null
      and n.arrived_at >= m.created_at and not(m.id=any(n.seen_by)) ${visible}
    order by n.arrived_at desc limit 30` : [];
  const reviews = canReviewForms(s) ? await pg`
    select n.id,n.arrived_at due,h.name,r.review from funnel_notice n
    join member m on m.organization_id=n.organization_id and m.user_id=${s.userId}
    join form_hook h on h.organization_id=n.organization_id and h.id=n.hook_id
    join form_receipt r on r.organization_id=n.organization_id and r.hook_id=n.hook_id and r.fingerprint=n.fingerprint
    where n.organization_id=${org} and r.review is not null and not(m.id=any(n.seen_by))
    order by n.arrived_at desc limit 30` : [];
  return [
    ...reviews.map(r => {
      let name = "Contato";
      try { name = (JSON.parse(decryptSecret(r.review)) as Submission).name || name; }
      catch { /* Keep the queue accessible if a legacy payload cannot be read. */ }
      return { kind:"review", id:r.id, version:1, due:r.due, action:"Contato para revisar",
        name, source:r.name, contact:name+" · "+r.name, href:"/formularios?revisao="+r.id };
    }),
    ...leads.map(l => ({ kind:"entry", id:l.id, version:1, due:l.due, action:l.deal_title ? "Nova negociação no funil" : "Novo lead no funil",
      name:l.deal_title || l.name || "Contato", funnel:l.funnel, stage:l.stage, stageColor:l.color,
      contact:[l.name || "Contato",l.deal_title,l.funnel,l.stage].filter(Boolean).join(" · "), href:"/pipeline?oferta="+encodeURIComponent(l.target)+"&entrada="+l.id })),
  ].sort((a,b) => new Date(b.due).getTime() - new Date(a.due).getTime());
}
