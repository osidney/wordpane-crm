import { withAuth, apiError } from "@/lib/api";
import { getSql } from "@/lib/db";
import { getBranding } from "@/server/branding";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { resolveAiProvider } from "@/lib/ai/provider";
import { getSettings } from "@/server/agenda/settings";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { canUseModule } from "@/lib/auth/crm-access";
import type { CatalogResources } from "@/lib/catalog-resources";

// A biblioteca precisa apenas de contagens e estado, nunca de credenciais ou conteúdo.
export const GET = withAuth(async (session) => {
  if (session.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Somente o proprietário pode configurar agentes.",
    );
  const org = session.organizationId;
  const [[info], settings, ai, products, brand] = await Promise.all([
    getSql()`select name company,
      (select count(*)::int from kb_entry where organization_id=${org}) +
      (select count(*)::int from agent_knowledge where organization_id=${org} and active and scope='company') knowledge,
      (select count(*)::int from proposal_product where organization_id=${org} and archived_at is null) catalog,
      exists(select 1 from google_credentials where organization_id=${org} and status='connected') google,
      exists(select 1 from asaas_connection where organization_id=${org} and active) finance
      from organization where id=${org}`,
    getSettings(org),
    resolveAiProvider(org),
    proposalsEnabled(org),
    getBranding(org),
  ]);
  if (!info) return apiError(404, "not_found", "Empresa não encontrada.");
  const calendar = agendaEnabled() && canUseModule(session, "calendar", true);
  const resources: CatalogResources = {
    company: brand.name === DEFAULT_BRANDING.name ? info.company : brand.name,
    knowledge: info.knowledge,
    catalog: products ? info.catalog : 0,
    ai: !!(ai.ok && ai.provider.model),
    model: ai.ok ? ai.provider.model : undefined,
    calendar,
    google: calendar && settings.connector === "google" && info.google,
    finance:
      asaasEnabled() && canUseModule(session, "finance", true) && info.finance,
    notice: settings.minNoticeHours,
    days: settings.maxDaysAhead,
  };
  return Response.json(resources, {
    headers: { "Cache-Control": "private, no-store" },
  });
});
