import { ProfileForm } from "@/components/asaas/profile-form";
export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function Page() {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-6">
      <h1 className="text-xl font-bold">Dados de faturamento</h1>
      <p>
        Informe os dados da pessoa ou empresa que será responsável pelo
        pagamento.
      </p>
      <ProfileForm />
    </main>
  );
}
