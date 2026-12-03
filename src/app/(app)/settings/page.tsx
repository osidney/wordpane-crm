import { redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
export default async function SettingsPage() {
  redirect(
    canConfigure((await getSessionOrNull())?.role)
      ? "/settings/modules"
      : "/settings/whatsapp",
  );
}
