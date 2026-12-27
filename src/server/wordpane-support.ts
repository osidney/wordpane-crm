import { isWordPaneName } from "@/lib/brand";
import { getSql } from "@/lib/db";
import type { SupportDestination } from "@/lib/wordpane-support";
import { getBranding } from "@/server/branding";
import { readPreference } from "@/server/settings/center";

const official = "https://cliente.wordpanecrm.com.br";
const manager = { kind: "manager" } as const;

export async function supportDestination(org: string): Promise<SupportDestination> {
  try {
    const preference = await readPreference(org, "login");
    const login = preference.data?.section === "login" ? preference.data.value : null;
    if (preference.revision && !preference.data) return manager;
    // O esquema do login já valida o endereço público HTTPS sem credenciais.
    if (login?.helpUrl) return { kind: "channel", url: login.helpUrl };

    // Só interessa a origem de um vínculo vigente da própria organização.
    // Não recuperar identificação, solicitação pendente ou ticket de acesso.
    const [brand, [link]] = await Promise.all([
      getBranding(org),
      getSql()<{ origin: string }[]>`select p.origin from platform_access p
        join member m on m.organization_id=p.org and m.user_id=p.owner
        join "user" u on u.id=p.owner and u.email=p.email
        where p.org=${org} and m.role='owner' and not m.team_invitation_pending
          and p.subject is not null and p.linked_at is not null limit 1`,
    ]);
    const standard = isWordPaneName(brand.name) && !brand.logo && !brand.favicon && !login?.logo;
    const origin = link ? link.origin : official;
    const url = new URL(origin);
    if (url.protocol !== "https:" || url.origin !== origin || (!standard && origin === official)) return manager;
    return {
      kind: "area",
      create: origin + "/suporte/novo",
      history: origin + "/suporte",
      waiting: origin + "/suporte?situacao=waiting_customer",
    };
  } catch {
    // Uma falha ao consultar as preferências nunca escolhe outra marca.
    return manager;
  }
}
