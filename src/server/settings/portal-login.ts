import { newPortalLogin } from "@/lib/settings-center";
import { commerceEnabled, fiscalEnabled } from "@/server/commerce-access";
import { academyEnabled } from "@/server/academy/access";
export async function portalLoginDefaults(org: string, accent: string) {
  const [plans, invoices, courses] = await Promise.all([
    commerceEnabled(org),
    fiscalEnabled(org),
    academyEnabled(org),
  ]);
  return newPortalLogin(accent, plans, invoices, courses);
}
