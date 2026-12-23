import { portalIntent } from "@/lib/portal-conversation";
import { isUazGroup } from "@/lib/uaz-account";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";

// Não consulta o cadastro completo nem transmite nome, perfil ou endereço de e-mail ao modelo.
export async function portalGuidance(
  org: string,
  thread: string,
  text: string,
) {
  if (!portalIntent(text)) return "";
  const [row] = await getSql()`select c.wa_identity,exists(
 select 1 from customer_portal_member m where m.organization_id=t.organization_id and m.contact_id=t.contact_id and m.active
 ) as active from conversation t join contact c on c.organization_id=t.organization_id and c.id=t.contact_id
 join settings_module sm on sm.organization_id=t.organization_id and sm.module='customer_portal'
 where t.organization_id=${org} and t.id=${thread} and t.channel='whatsapp' and c.channel='whatsapp' and not t.is_test and c.archived_at is null`;
  if (!row || isUazGroup(row.wa_identity)) return "";
  return [
    "Para perguntas de acesso ao portal do cliente, nunca solicite senha ou código. Não divulgue se há cadastro ou qual o e-mail. Você não pode criar contas, conceder acesso, alterar perfis ou enviar convites. Não prometa essas ações.",
    row.active
      ? "Oriente a entrar com o e-mail que recebeu o convite e a solicitar o código pelo endereço oficial " +
        new URL("/portal", getEnv().APP_BASE_URL).href +
        "."
      : "Explique que a liberação requer conferência da equipe. Se o cliente solicitar acesso, inclua no resumo interno 'Revisar convite em Integrações > Portal do cliente'. Não invente links.",
  ].join(" ");
}
