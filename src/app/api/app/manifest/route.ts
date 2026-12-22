import { BRAND_ASSETS, isWordPaneName } from "@/lib/brand";
import { appIconHref } from "@/lib/pwa";
import { APP_VERSION } from "@/lib/version";
import { getBrandingContext } from "@/server/branding";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

/** Descoberta pública antes do login. A origem é sempre a escolhida no aplicativo. */
export async function GET() {
  const ctx = await getBrandingContext().catch(() => null);
  if (!ctx?.organizationId) {
    return Response.json(
      { error: { code: "unavailable", message: "Não foi possível consultar este CRM." } },
      { status: 503, headers }
    );
  }

  const { branding } = ctx;
  const logo = branding.logo
    ? `/api/branding/favicon?asset=logo&v=${branding.logo.version}`
    : !branding.favicon && isWordPaneName(branding.name)
      ? `${BRAND_ASSETS}/logo-light.png`
      : null;

  return Response.json({
    protocol: 1,
    product: "wordpane-crm",
    name: branding.name,
    accent: branding.accent,
    logo,
    icon: appIconHref(branding, 512),
    login: "/login",
    version: APP_VERSION,
  }, { headers });
}
