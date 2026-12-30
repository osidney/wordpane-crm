import {portalLoginDefaults} from "@/server/settings/portal-login"
import {readPreference} from "@/server/settings/center"
import { BrandingClient, CurrencySettings } from "@/components/settings/branding-client";
import { redirect } from "next/navigation";
import { FaviconCard } from "@/components/settings/favicon-card";
import { getBranding } from "@/server/branding";
import { getSessionOrNull } from "@/lib/auth/session";
import { enabledChannels } from "@/server/channels/enabled";
import { productName } from "@/lib/channels";

export const dynamic = "force-dynamic";

export default async function BrandingSettingsPage() {
  // La marca se lee en el servidor para que la tarjeta del icono ya pinte la
  // vista previa correcta en el primer render, sin un parpadeo del generado al
  // subido mientras un fetch del cliente va y vuelve.
  const session = await getSessionOrNull();
  const branding = await getBranding(session?.organizationId);
  if (branding.managed) {
    if (session?.role !== "owner") redirect("/settings/appearance");
    return <CurrencySettings initial={branding.currency} />;
  }
  const login=session?.role==="owner"?await readPreference(session.organizationId,"login"):null
  const portal=session?.role==="owner"?await readPreference(session.organizationId,"portal-login"):null;
  const defaults=portal&&session?await portalLoginDefaults(session.organizationId,branding.accent):undefined;
  const channels = [...enabledChannels()];

  return (
    <BrandingClient login={login?{brand:branding,revision:login.revision,initial:login.data?.section==="login"?login.data.value:null}:undefined}
      portalLogin={portal?{brand:branding,revision:portal.revision,initial:portal.data?.section==="portal-login"?portal.data.value:null,portal:true,defaults}:undefined}
      favicon={branding.favicon}
      horizontalLogo={branding.logo}
      defaultTabDescription={productName(channels)}
      logo={<FaviconCard branding={branding} />}
    />
  );
}
