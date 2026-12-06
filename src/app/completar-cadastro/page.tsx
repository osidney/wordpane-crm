import { RegistrationForm } from "@/components/contacts/registration-form";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { getBranding } from "@/server/branding";

export const metadata = {
  title: "Completar cadastro",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export const dynamic = "force-dynamic";

export default async function Page() {
  return <RegistrationForm branding={await getBranding().catch(() => DEFAULT_BRANDING)} />;
}
