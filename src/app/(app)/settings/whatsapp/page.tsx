import { UazapiSettings } from "@/components/settings/uazapi-settings";
import { uazEnabled } from "@/server/uazapi/settings";
import { WhatsappWizard } from "@/components/settings/whatsapp-wizard";

export const dynamic = "force-dynamic";

export default function WhatsappSettingsPage() {
  return <>{uazEnabled() && <UazapiSettings />}<WhatsappWizard /></>;
}
