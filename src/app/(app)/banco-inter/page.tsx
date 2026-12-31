import { redirect } from "next/navigation";
import { InterDashboard } from "@/components/inter/dashboard";
import { asaasEnabled } from "@/server/asaas/access";
import { interPageAccess } from "@/server/inter/access";

export default async function InterPage({
  searchParams,
}: {
  searchParams: Promise<{ nova?: string; configurar?: string; contato?: string; cobranca?: string }>;
}) {
  const session = await interPageAccess();
  if (!session) redirect("/settings/modules/inter");
  const params = await searchParams;
  const contact = typeof params.contato === "string" ? params.contato.slice(0, 150) : "";
  const charge = typeof params.cobranca === "string" ? params.cobranca.slice(0, 150) : "";
  return (
    <InterDashboard
      key={JSON.stringify([params.nova, params.configurar, contact, charge])}
      finance={asaasEnabled()}
      configure={params.configurar === "1"}
      create={params.nova === "1"}
      contact={contact}
      charge={charge}
    />
  );
}
