import { getSql } from "@/lib/db";
import { agencyPortalView } from "@/server/agency/service";
import { portalPermissions, type PortalMember } from "./access";
import { publicServiceName, publicServiceScope } from "./service-scope";

type ServiceRow = {
  id: string;
  name: string;
  state: "active" | "paused" | "ended";
  cycle: "once" | "monthly";
  amount: number | null;
  currency: string | null;
};

export type SupportOption = Pick<ServiceRow, "id" | "name" | "state">;
export type SharedService = Awaited<ReturnType<typeof portalServices>>[number];

export async function portalServices(member: PortalMember, withProjects = false, currency?: string) {
  const sql = getSql();
  const { org, contactId } = member;
  const access = portalPermissions(member.role);
  const services = await sql<ServiceRow[]>`
    select l.id, ${publicServiceName(sql)} as name, l.service_state as state,
      l.deal_cycle as cycle, ${access.finance ? sql`l.amount_cents` : sql`null`} as amount,
      ${access.finance ? sql`coalesce(l.currency,${currency ?? null})` : sql`null`} as currency
    from lead l
    join contact c on c.organization_id=l.organization_id and c.id=l.contact_id and c.archived_at is null
    join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
    where l.organization_id=${org} and l.contact_id=${contactId} and ${publicServiceScope(sql)}
    order by l.service_state='ended', l.service_state='paused', name, l.id`;

  // A venda não concede acesso a projetos. Use apenas os projetos que já
  // aparecem neste portal, com o mesmo direito de aprovação e sem rascunhos.
  const projects = new Map<string, Awaited<ReturnType<typeof agencyPortalView>>>();
  if (withProjects && access.support && services.length) {
    const visible = await agencyPortalView(org, contactId);
    if (visible.length) {
      const links = await sql<{ id: string; service: string }[]>`
        select p.id, pr.lead_id as service from agency_project p
        join crm_proposal pr on pr.organization_id=p.organization_id and pr.id=p.proposal_id
        where p.organization_id=${org} and p.published and pr.contact_id=${contactId}
          and pr.status='accepted' and pr.lead_id in ${sql(services.map(row => row.id))}
          and p.id in ${sql(visible.map(row => row.id))}`;
      const ids = new Map(links.map(link => [link.id, link.service]));
      for (const project of visible) {
        const service = ids.get(project.id);
        if (service) projects.set(service, [...(projects.get(service) ?? []), project]);
      }
    }
  }
  return services.map(row => ({ ...row, projects: projects.get(row.id) ?? [] }));
}

export function supportOptions(services: SupportOption[]) {
  // Somente o nome público, a chave e o estado seguem para o formulário.
  return services.filter(row => row.state !== "ended").map(({ id, name, state }) => ({ id, name, state }));
}
