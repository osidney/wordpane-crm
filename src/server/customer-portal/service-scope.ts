import type { ISql } from "postgres";

// O funil tem títulos comerciais internos. Só um serviço nomeado e liberado
// explicitamente pode aparecer na área do cliente ou identificar um chamado.
export function publicServiceName(sql: ISql) {
  return sql`nullif(btrim(l.service_name),'')`;
}

export function publicServiceScope(sql: ISql) {
  return sql`l.portal_shared and l.removed_from_funnel_at is null and s.kind='won'
    and ${publicServiceName(sql)} is not null`;
}

// Histórico e inbox devem respeitar uma revogação de compartilhamento,
// troca de contato ou reabertura da negociação, inclusive em chamados antigos.
export function requestServiceName(sql: ISql) {
  return sql`(select ${publicServiceName(sql)} from lead l
    join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
    where l.organization_id=r.organization_id and l.id=r.lead_id
    and l.contact_id=r.contact_id and ${publicServiceScope(sql)}) as "serviceName"`;
}
