"use client";
import { useState } from "react";
import {
  Route,
  ArrowUpRight,
  MessagesSquare,
  CheckCircle2,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { paidJourney } from "@/server/marketing/paid-journey";
import { AcquisitionBadge } from "@/components/acquisition-badge";

export function JourneyButton({ contact }: { contact: string }) {
  const [result, set] = useState<Awaited<ReturnType<typeof paidJourney>>>(),
    [busy, wait] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          wait(true);
          try {
            set(await paidJourney(contact));
          } catch {
            set(null);
          } finally {
            wait(false);
          }
        }}
      >
        <Route size={15} />
        {busy ? "Consultando…" : "Ver jornada"}
      </Button>
      {result !== undefined && (
        <CrmDialog
          wide
          title={result?.lead.name || "Jornada do cliente"}
          description={
            result
              ? result.lead.funnel +
                " · " +
                result.lead.stage +
                " · " +
                result.tz
              : undefined
          }
          icon={Route}
          onClose={() => set(undefined)}
        >
          {result ? (
            <div className="grid min-w-0 gap-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background p-3">
                <div className="min-w-0">
                  <AcquisitionBadge origin={result.origin} />
                  <p className="text-xs text-muted-foreground">
                    {result.origin?.evidence || "Sem atribuição comprovada"}
                  </p>
                </div>
                <Link
                  className="inline-flex items-center gap-1 font-semibold text-accent-text"
                  href={"/pipeline?oferta=" + encodeURIComponent(result.lead.id)}
                >
                  Abrir negociação <ArrowUpRight size={15} />
                </Link>
              </div>
              <ol className="ml-2 border-l pl-6">
                {result.events.map((e, i) => (
                  <li className="relative grid gap-1 pb-5 last:pb-1" key={i}>
                    <CheckCircle2
                      size={18}
                      className="absolute -left-[2.1rem] top-0.5 rounded-full bg-card text-accent-text"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <strong>{e.title}</strong>
                      <time
                        className="text-xs tabular-nums text-muted-foreground"
                        dateTime={e.moment}
                      >
                        {new Date(e.moment).toLocaleString("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                          timeZone: result.tz,
                        })}
                      </time>
                    </div>
                    {e.detail && (
                      <span className="break-words text-muted-foreground">
                        {e.detail}
                      </span>
                    )}
                    {e.conversation && (
                      <Link
                        href={
                          "/inbox?conversation=" +
                          encodeURIComponent(e.conversation)
                        }
                        className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-accent-text"
                      >
                        <MessagesSquare size={14} />
                        Abrir conversa
                      </Link>
                    )}
                  </li>
                ))}
              </ol>
              <p className="border-t pt-3 text-xs text-muted-foreground">
                A data da referência indica quando o CRM recebeu os dados do
                anúncio. Contatos posteriores aparecem no histórico sem
                substituir a origem da negociação.
              </p>
            </div>
          ) : (
            <p role="status">
              Jornada indisponível. Confira a negociação e suas permissões.
            </p>
          )}
        </CrmDialog>
      )}
    </>
  );
}
