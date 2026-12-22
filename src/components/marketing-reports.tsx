"use client";
import { useState } from "react";
import { Delivery } from "./marketing/report-delivery";
import { FileText, Plus, Copy, Link2 } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { reportsAction } from "@/server/marketing/report-actions";
type Op = Parameters<typeof reportsAction>[0];
type Props = Parameters<typeof reportsAction>[1];
const fmt = (iso: string) => iso.split("-").reverse().join("/");
export function Reports(props: Props) {
  const [open, set] = useState(false),
    [busy, working] = useState(false),
    [msg, tell] = useState(""),
    [link, url] = useState(""),
    [list, save] =
      useState<Awaited<ReturnType<typeof reportsAction>>["archive"]>();
  async function run(op: Op, id?: string) {
    working(true);
    tell("");
    url("");
    try {
      const d = await reportsAction(op, props, id);
      if (d.archive) save(d.archive);
      if (d.link) url(location.origin + d.link);
      tell(
        d.error ??
          (op === "create"
            ? "PDF gerado. Confira o horário na lista abaixo."
            : op === "revoke"
              ? "Link revogado."
              : ""),
      );
    } catch {
      tell("Falha ao atualizar. Reabra os relatórios.");
    } finally {
      working(false);
    }
  }
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          set(true);
          void run("list");
        }}
      >
        <FileText size={16} /> Relatórios
      </Button>
      {open && (
        <CrmDialog
          title="Relatórios de marketing"
          description="O PDF inclui somente indicadores agregados e nomes das campanhas."
          icon={FileText}
          busy={busy}
          onClose={() => set(false)}
        >
          <div className="space-y-4 text-sm">
            <Button disabled={busy} onClick={() => run("create")}>
              <Plus size={16} />
              Gerar PDF dos últimos {props.days} dias
            </Button>
            <div className="space-y-2 rounded-xl border bg-card p-3">
              <strong>Arquivo mensal · {props.currency}</strong>
              <p className="text-text-2">
                Gera o PDF do mês anterior para todas as contas nesta moeda após
                a sincronização, sem envio externo.
              </p>
              <Button
                variant="outline"
                disabled={busy || !list}
                onClick={() => run(list?.monthly ? "disable" : "monthly")}
              >
                {list?.monthly
                  ? "Desativar arquivo mensal"
                  : "Ativar arquivo mensal"}
              </Button>
            </div>
            <p role="status">{busy ? "Atualizando…" : msg}</p>
            {link && (
              <div className="rounded-xl border p-3 space-y-2">
                <p>
                  Quem tiver o link poderá abrir o PDF por 7 dias. Copie agora,
                  pois o endereço não será exibido novamente.
                </p>
                <input
                  className="w-full rounded-lg border bg-card p-2"
                  readOnly
                  aria-label="Link privado"
                  value={link}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <Button
                  onClick={() =>
                    navigator.clipboard.writeText(link).then(
                      () => tell("Link copiado."),
                      () => tell("Selecione e copie o link."),
                    )
                  }
                >
                  <Copy size={15} /> Copiar link
                </Button>
                <Delivery key={link} link={link} />
              </div>
            )}
            <h3 className="font-semibold">
              Relatórios salvos · {props.currency}
            </h3>
            {list && !list.items.length && (
              <p>Nenhum PDF gerado nesta moeda.</p>
            )}
            {list?.items.map((r) => {
              const active = r.expires && Date.parse(r.expires) > Date.now();
              return (
                <div className="border-t pt-3 space-y-2" key={r.id}>
                  <strong>
                    {fmt(r.start)} – {fmt(r.end)}
                  </strong>
                  <p className="text-xs text-text-2">
                    {r.monthly ? "Mensal" : "Manual"} ·{" "}
                    {new Date(r.created).toLocaleString("pt-BR")}
                    {active
                      ? " · Link ativo até " +
                        new Date(r.expires!).toLocaleDateString("pt-BR")
                      : ""}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                      })}
                      href={"/api/marketing/relatorio/" + r.id}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Abrir PDF
                    </a>
                    <Button
                      disabled={busy}
                      variant="outline"
                      size="sm"
                      onClick={() => run(active ? "revoke" : "share", r.id)}
                    >
                      <Link2 size={15} />
                      {active ? "Revogar link" : "Gerar link de 7 dias"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CrmDialog>
      )}
    </>
  );
}
