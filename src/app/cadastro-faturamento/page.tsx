import { ReceiptText } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { ProfileForm } from "@/components/asaas/profile-form";
export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function Page() {
  return (
    <main className="min-h-svh bg-subtle p-4 sm:p-6">
      <div className="mx-auto max-w-xl space-y-4">
        <PageHeader
          variant="featured"
          icon={ReceiptText}
          title="Dados de faturamento"
          description="Informe os dados da pessoa ou empresa responsável pelo pagamento."
        />
        <ProfileForm />
      </div>
    </main>
  );
}
