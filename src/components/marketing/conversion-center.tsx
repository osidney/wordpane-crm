"use client";
import { PageControls } from "@/components/ui/page-controls";
import {
  ChevronLeft as PageLeft,
  ChevronRight as PageRight,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Waypoints, RefreshCw } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { providerNames, type Provider } from "@/lib/marketing";
import { conversionAction } from "@/server/marketing/conversion-actions";
import type { Candidate } from "@/server/marketing/conversions";
import { Head, currency } from "./charts";
import s from "./marketing.module.css";
const labels = {
  Lead: "Lead captado",
  QualifiedLead: "Lead qualificado",
  Schedule: "Reunião agendada",
  ProposalSent: "Proposta publicada",
  Purchase: "Venda ganha",
  PaymentConfirmed: "Pagamento confirmado",
};
const status: Record<string, string> = {
  sending: "Em processamento · verifique antes de repetir",
  accepted: "Aceita pela plataforma",
  refused: "Recusada pela plataforma",
  uncertain: "Confira a entrega na Zernio",
  simulated: "Simulação concluída",
  duplicate: "Evento já registrado",
};
type Result = Awaited<ReturnType<typeof conversionAction>>;
type Scope = {
  days: number;
  currency: string;
  provider?: Provider;
  account?: string;
};
export function ConversionCenter(scope: Scope) {
  const [result, set] = useState<Result>(),
    [notice, warn] = useState(""),
    [pending, busy] = useState(false),
    [selected, pick] = useState<Candidate>(),
    [proof, ref] = useState(""),
    [yes, agree] = useState(false),
    [options, list] = useState<Result["options"]>([]),
    [approval, choose] = useState(""),
    [page, go] = useState(0),
    [filter, show] = useState("");
  const { days, currency: code, provider, account } = scope;
  useEffect(() => {
    let active = true;
    set(undefined);
    conversionAction(
      { days, currency: code, provider, account },
      { op: "list", page, event: filter },
    )
      .then((r) => {
        if (active) set(r);
      })
      .catch(() => {
        if (active) set({ error: "Falha ao consultar as conversões." });
      });
    return () => {
      active = false;
    };
  }, [days, code, provider, account, page, filter]);
  const items =
    result?.items?.filter((i) => !filter || i.event === filter) ?? [];
  async function run(row?: Candidate) {
    if (pending) return;
    busy(true);
    warn("");
    try {
      if (row) {
        const r = await conversionAction(scope, { op: "review", id: row.id });
        if (r.error || !r.options?.length) {
          warn(r.error || "Sem destino disponível.");
          return;
        }
        list(r.options);
        choose(r.options[0]!.approval);
        ref("");
        agree(false);
        pick(row);
        return;
      }
      if (selected) {
        const r = await conversionAction(scope, {
          op: "approve",
          id: selected.id,
          approval,
          proof,
          consent: yes,
        });
        warn(r.error || status[r.state ?? ""] || "Confira o histórico.");
        pick(undefined);
      }
      set(await conversionAction(scope, { op: "list", page, event: filter }));
    } catch {
      warn("Não foi possível concluir. Confira o histórico.");
      pick(undefined);
    } finally {
      busy(false);
    }
  }
  return (
    <section className={s.card}>
      <Head title="Conversões do CRM" icon={Waypoints} />
      <p>
        Marcos de todos os leads atribuídos no período. Cada envio exige uma
        revisão e uma referência da autorização de medição do cliente.
      </p>
      {result?.demo && (
        <strong>Simulador local · nenhum evento será enviado.</strong>
      )}
      {result && !result.error && !result.enabled && (
        <p>
          Consulta apenas. O envio pela Zernio está desativado nesta instalação.
        </p>
      )}
      <div className={s.between}>
        <select
          disabled={pending}
          aria-label="Tipo de conversão"
          value={filter}
          onChange={(e) => {
            show(e.target.value);
            go(0);
          }}
        >
          <option value="">Todos os eventos</option>
          {Object.entries(labels).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => run()}
        >
          <RefreshCw size={14} /> Atualizar
        </Button>
      </div>
      <p role="status">
        {notice ||
          result?.error ||
          (!result
            ? "Consultando conversões…"
            : !items.length
              ? "Nenhum evento atribuído nesta seleção."
              : "")}
      </p>
      {items.map((i) => (
        <div key={i.id} className={s.line + " " + s.between}>
          <div>
            <h3>
              {labels[i.event]} · {i.name}
            </h3>
            <small>
              {providerNames[i.provider]} · {i.campaign} ·{" "}
              {new Date(i.time * 1000).toLocaleString("pt-BR")}
            </small>
          </div>
          {i.amount !== null && (
            <strong>{currency(i.currency)(i.amount, true)}</strong>
          )}
          {i.state || i.blocked ? (
            <small>{status[i.state] || i.blocked}</small>
          ) : (
            result?.enabled && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => run(i)}
                disabled={pending}
              >
                Revisar conversão
              </Button>
            )
          )}
        </div>
      ))}
      {(page > 0 || (result?.total ?? 0) > 10) && (
        <div className={s.between}>
          <PageControls
            page={page + 1}
            pages={Math.ceil((result?.total ?? 0) / 10)}
            previous={
              <Button
                variant="outline"
                disabled={pending || !page}
                onClick={() => go(page - 1)}
              >
                <PageLeft aria-hidden />
                <span>Anterior</span>
              </Button>
            }
            next={
              <Button
                variant="outline"
                disabled={pending || (page + 1) * 10 >= (result?.total ?? 0)}
                onClick={() => go(page + 1)}
              >
                <span>Próxima</span>
                <PageRight aria-hidden />
              </Button>
            }
          />
        </div>
      )}
      {selected && (
        <CrmDialog
          title={labels[selected.event]}
          icon={Waypoints}
          onClose={() => pick(undefined)}
          busy={pending}
        >
          <div className={s.form}>
            <strong>
              {selected.name} · {selected.campaign}
            </strong>
            <p>
              {providerNames[selected.provider]} · Conta {selected.account} ·{" "}
              {new Date(selected.time * 1000).toLocaleString("pt-BR")}
            </p>
            <label>
              Destino na Zernio
              <select
                value={approval}
                onChange={(e) => {
                  choose(e.target.value);
                  agree(false);
                }}
              >
                {options?.map((o) => (
                  <option key={o.approval} value={o.approval}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <p>
              O evento inclui data, identificadores de campanha e clique
              disponíveis
              {selected.amount !== null
                ? " e valor de " +
                  currency(selected.currency)(selected.amount, true)
                : ""}
              . Nome, telefone, e-mail e mensagens ficam no CRM.
            </p>
            <label>
              Referência da autorização
              <input
                maxLength={120}
                placeholder="Código do registro de consentimento"
                value={proof}
                onChange={(e) => ref(e.target.value)}
              />
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={yes}
                onChange={(e) => agree(e.target.checked)}
              />
              Confirmei a autorização do cliente para armazenar o identificador
              de clique e enviar os dados desta conversão ao destino
              selecionado.
            </label>
            <Button
              disabled={pending || !yes || proof.trim().length < 4 || !approval}
              onClick={() => run()}
            >
              {result?.demo ? "Simular envio" : "Confirmar envio à Zernio"}
            </Button>
          </div>
        </CrmDialog>
      )}
    </section>
  );
}
