import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import {
  event,
  type UnifiedInput,
  type UnifiedEntry,
} from "@/server/agenda/unified-types";
import { academyEnabled } from "./access";
function manages(s: SessionContext) {
  return (
    canConfigure(s.role) &&
    canUseModule(s, "settings", true) &&
    !needsConversationFilter(s)
  );
}
export async function trainingEvents(
  input: UnifiedInput,
): Promise<UnifiedEntry[]> {
  if (!input.team || !input.modules.has("academy") || !manages(input.viewer))
    return [];
  const rows = await getSql()<
    {
      id: string;
      title: string;
      at: Date;
      isStart: boolean;
      recipient: string;
    }[]
  >`
    select a.id, c.data->>'title' title, point.at,point.opening as "isStart",
      coalesce(m.email,p.data->>'name','') as recipient
    from academy_grant a join academy_course c on c.organization_id=a.organization_id and c.id=a.course_id
    left join customer_portal_member m on m.organization_id=a.organization_id and m.id=a.member_id
    left join commerce_plan p on p.organization_id=a.organization_id and p.id=a.service_id
    cross join lateral (values(a.starts_at,true),(a.ends_at,false)) as point(at,opening)
    where a.organization_id=${input.org} and c.data->>'published'='true'
      and point.at>=${input.start.toISOString()} and point.at<${input.end.toISOString()}`;
  return rows.map((r) =>
    event(input, {
      id: r.id + (r.isStart ? ":start" : ":end"),
      kind: "training",
      at: r.at,
      name: r.title,
      description:
        (r.isStart ? "Início" : "Fim") +
        " do período de acesso · " +
        r.recipient,
      status: r.isStart ? "Início do acesso" : "Fim do acesso",
      automatic: true,
      href: "/cursos?aba=acessos",
    }),
  );
}
export async function trainingSummary(s: SessionContext) {
  const org = s.organizationId;
  if (!manages(s) || !(await academyEnabled(org))) return;
  const [row] = await getSql()<
    { active: number; awards: number; ending: number }[]
  >`select
    (select count(distinct member_id)::int from academy_progress where organization_id=${org} and updated_at>=now()-interval '30 days') active,
    (select count(*)::int from academy_certificate where organization_id=${org} and issued_at>=now()-interval '30 days') awards,
    (select count(*)::int from academy_grant g join academy_course c on c.organization_id=g.organization_id and c.id=g.course_id
      where g.organization_id=${org} and c.data->>'published'='true' and ends_at>now() and ends_at<=now()+interval '24 hours') ending`;
  return row;
}
