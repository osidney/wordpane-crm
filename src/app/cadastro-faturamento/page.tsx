import { PublicBilling } from "@/components/asaas/profile-form";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { getBranding } from "@/server/branding";

export const metadata = {
  title: "Dados de faturamento",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export const dynamic = "force-dynamic";

export default async function Page() {
  return (
    <PublicBilling
      branding={await getBranding().catch(() => DEFAULT_BRANDING)}
    />
  );
}
