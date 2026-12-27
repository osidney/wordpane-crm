import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { manage } from "@/server/management/actions";
import { Management } from "@/components/management";

export const dynamic = "force-dynamic";

export default async function ManagementPage() {
  const session = await requireSession();
  if (session.role !== "owner" || !canUseModule(session, "agent")) notFound();
  const response = await manage({ kind: "load" });
  if (!response.data)
    return (
      <main className="p-5">
        <h1 className="text-xl font-bold">Gestão autônoma</h1>
        <p role="alert" className="my-4 text-danger-text">
          {response.error || "Não foi possível carregar a gestão."}
        </p>
        <a href="/agent" className={buttonVariants({variant:"outline"})}><ArrowLeft size={16} aria-hidden/>
          Voltar aos agentes
        </a>
      </main>
    );
  return <Management initial={response.data} />;
}
