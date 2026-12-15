import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { nativeVisibility } from "@/server/access/scope";

// A própria linha do incidente é o alerta persistente. O usuário só o recebe
// pelo feed após verificar as permissões da conversa no momento da leitura.
export async function alertIncident(org: string, turn: string): Promise<void> {
  await getSql()`update agent_incident set alerted_at=now()
    where organization_id=${org} and turn_id=${turn} and risk='alto'
    and alerted_at is null and resolved_at is null`;
}

export async function incidentNotices(session: SessionContext) {
  if (!canUseModule(session, "inbox")) return [];
  const pg = getSql();
  const rows =
    await pg`select i.turn_id as id,i.alerted_at as due,i.conversation_id,i.paused,
      p.name,u.name as responsible
    from agent_incident i
    join conversation c on c.organization_id=i.organization_id and c.id=i.conversation_id
    join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
    join member m on m.organization_id=i.organization_id and m.user_id=${session.userId}
    left join member a on a.organization_id=i.organization_id and a.user_id=i.responsible
    left join "user" u on u.id=a.user_id
    where i.organization_id=${session.organizationId} and i.risk='alto' and i.resolved_at is null
      and i.alerted_at>=m.created_at and not(m.id=any(i.seen_by)) and not c.is_test and not c.archived
      and p.archived_at is null ${nativeVisibility(pg, session, "c")}
    order by i.alerted_at desc limit 30`;
  return rows.map((r) => ({
    id: r.id,
    due: r.due,
    version: 1,
    kind: "incident",
    name: r.name || "Contato",
    contact: r.name || "Contato",
    action: "Risco alto no atendimento",
    source: [
      r.paused ? "IA pausada" : "Revisão necessária",
      r.responsible || "Sem responsável",
    ].join(" · "),
    href: "/inbox?conversation=" + encodeURIComponent(r.conversation_id),
  }));
}

export async function dismissIncident(session: SessionContext, id: string) {
  if (!canUseModule(session, "inbox")) return;
  const pg = getSql();
  await pg`update agent_incident i set seen_by=array_append(i.seen_by,m.id)
    from member m,conversation c
    where i.organization_id=${session.organizationId} and i.turn_id=${id}
      and m.organization_id=i.organization_id and m.user_id=${session.userId}
      and c.organization_id=i.organization_id and c.id=i.conversation_id
      and i.alerted_at>=m.created_at and i.resolved_at is null and not(m.id=any(i.seen_by))
      ${nativeVisibility(pg, session, "c")}`;
}
