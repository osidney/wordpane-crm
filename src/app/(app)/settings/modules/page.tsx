import { notFound } from "next/navigation";
import Link from "next/link";
import {
  Megaphone,
  CalendarDays,
  MessagesSquare,
  Webhook,
  ReceiptText,
  ContactRound,
} from "lucide-react";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { modulesFor } from "@/server/modules/catalog";
import { Button, buttonVariants } from "@/components/ui/button";
import { activateModule } from "./actions";
const icons = {
 campaigns:Megaphone,
  calendar: CalendarDays,
  clientfence: ContactRound,
  forms: Webhook,
  asaas: ReceiptText,
  uazapi: MessagesSquare,
};
export default async function Modules() {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role)) notFound();
  const modules = await modulesFor(s.organizationId);
  return (
    <main className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Módulos</h1>
        <p className="mt-1 text-sm text-text-2">
          Ative e gerencie as integrações da equipe.
        </p>
      </header>
      {[true, false].map((active) => {
        const items = modules.filter((m) => m.active === active);
        if (!items.length) return null;
        return (
          <section key={String(active)}>
            <h2 className="mb-2 font-semibold">
              {active ? "Módulos ativos" : "Disponíveis para ativar"}
            </h2>
            <div className="grid gap-3 lg:grid-cols-2">
              {items.map((m) => {
                const Icon = icons[m.id];
                return (
                  <article
                    key={m.id}
                    className="flex flex-col gap-3 rounded-xl border bg-background p-4"
                  >
                    <div className="flex items-center gap-3">
                      <div className="rounded-lg bg-brand-tint p-2 text-brand-text">
                        <Icon aria-hidden size={19} />
                      </div>
                      <h3 className="font-semibold">{m.name}</h3>
                    </div>
                    <p className="text-sm text-text-2">{m.description}</p>
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                      {active ? (
                        <>
                          <span className="text-xs text-text-2">
                            {m.detail}
                          </span>
                          <Link
                            aria-label={"Gerenciar " + m.name}
                            href={"/settings/modules/" + m.id}
                            className={buttonVariants({
                              variant: "outline",
                              size: "sm",
                            })}
                          >
                            Gerenciar
                          </Link>
                        </>
                      ) : (
                        <form action={activateModule.bind(null, m.id)}>
                          <Button aria-label={"Ativar " + m.name} size="sm">
                            Ativar módulo
                          </Button>
                        </form>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </main>
  );
}
