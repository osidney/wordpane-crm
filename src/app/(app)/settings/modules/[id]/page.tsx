import Link from "next/link";
import { notFound } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { modulesFor } from "@/server/modules/catalog";
import { UazapiSettings } from "@/components/settings/uazapi-settings";
import { Button } from "@/components/ui/button";
import Calendar from "../calendar-settings";
import Portal from "../portal-settings";
import Forms from "../forms-settings";
import Asaas from "../asaas-settings";
import { activateModule } from "../actions";
export default async function ModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ google?: string }>;
}) {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role)) notFound();
  const { id } = await params;
  const module = (await modulesFor(s.organizationId)).find((m) => m.id === id);
  if (!module) notFound();
  return (
    <div className="space-y-4">
      <nav
        aria-label="Localização"
        className="flex flex-wrap items-center gap-2 text-sm"
      >
        <Link className="text-brand-text underline" href="/settings/modules">
          Módulos
        </Link>
        <span aria-hidden>/</span>
        <span>{module.name}</span>
      </nav>
      {!module.active ? (
        <section className="space-y-3 rounded-xl border p-4">
          <h1 className="font-semibold">{module.name}</h1>
          <p>{module.description}</p>
          <form action={activateModule.bind(null, module.id)}>
            <Button>Ativar módulo</Button>
          </form>
        </section>
      ) : module.id === "uazapi" ? (
        <UazapiSettings />
      ) : module.id === "calendar" ? (
        <Calendar searchParams={searchParams} />
      ) : module.id === "clientfence" ? (
        <Portal />
      ) : module.id === "forms" ? (
        <Forms />
      ) : (
        <Asaas />
      )}
    </div>
  );
}
