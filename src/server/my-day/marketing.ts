import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { providerNames, type Provider } from "@/lib/marketing";
import { accountList, marketingEnabled } from "@/server/marketing/access";

type Priority = { title: string; label: string; action: string; href: string };

const label = (provider: Provider) => "Marketing · " + providerNames[provider];

async function pendingGuard(session: SessionContext): Promise<Priority | null> {
  // Mesmo histórico do Especialista em tráfego e janela de revisão dos gestores.
  // Uma proteção substituída ou uma pausa/retomada já aceita deixa de ser pendência.
  const [guard] = await getSql()<{ provider: Provider; account_id: string }[]>`
    with recent as (
      select organization_id, owner_id, provider, account_id, campaign_id, state, changed_at, approved_at
      from marketing_paid_guard
      where organization_id=${session.organizationId} and changed_at>=now()-interval '7 days'
      order by changed_at desc limit 30
    )
    select g.provider, g.account_id from recent g
    join marketing_account a using (organization_id,provider,account_id)
    where g.state='review' and g.owner_id=${session.userId} and a.enabled and a.source='zernio'
      and not exists (
        select 1 from marketing_paid_guard newer
        where newer.organization_id=g.organization_id and newer.provider=g.provider
          and newer.account_id=g.account_id and newer.campaign_id=g.campaign_id
          and newer.approved_at>g.approved_at
      )
      and not exists (
        select 1 from marketing_campaign_change c
        where c.organization_id=g.organization_id and c.provider=g.provider
          and c.account_id=g.account_id and c.campaign_id=g.campaign_id
          and c.outcome='accepted' and c.operation in ('active','paused') and c.created_at>=g.changed_at
      )
    order by g.changed_at desc limit 1`;
  if (!guard) return null;
  return {
    label: label(guard.provider),
    title: "Proteção de campanha em revisão",
    action: "Ver campanha",
    href: "/marketing?" + new URLSearchParams({
      section: "especialista",
      provider: guard.provider,
      account: guard.account_id,
    }),
  };
}

export async function marketingPriority(session: SessionContext): Promise<Priority | null> {
  if (session.role !== "owner" || !canUseModule(session, "marketing", true)) return null;
  try {
    if (!(await marketingEnabled(session.organizationId))) return null;
    const accounts = await accountList(session.organizationId);
    const failure = accounts.find((a) => a.error?.trim());
    // Sem primeira coleta não há evidência de atraso, nem de investimento zero.
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const affected = failure ?? accounts.find((a) => a.syncedAt && Date.parse(a.syncedAt) < cutoff);
    if (affected) {
      return {
        label: label(affected.provider),
        title: failure ? "Falha ao sincronizar anúncios" : "Anúncios sem atualização há mais de 24h",
        action: failure ? "Revisar conexão" : "Ver contas",
        href: "/marketing?section=accounts",
      };
    }
    if (!accounts.some((a) => a.source === "zernio")) return null;
    return await pendingGuard(session);
  } catch {
    console.warn("[Meu dia] Não foi possível consultar as pendências de Marketing.");
    return null;
  }
}
