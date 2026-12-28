"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ContactRound,
  GitBranch,
  Search,
  Tags,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { labelColor } from "@/lib/contact-labels";
import type {
  CommercialOptions,
  CommercialResult,
  CommercialRow,
  CommercialSelection,
} from "@/lib/prospect-commercial";
import { api, localDate, Notice, useData } from "./common";
import s from "./commercial-batch.module.css";

const endpoint = "/api/prospecting/commercial-batch";
type PipelineOptions = {
  funnels: { id: string; name: string }[];
  stages: { id: string; name: string; funnelId: string }[];
  services: string[];
};
const statuses = {
  new: "Novos",
  matched: "Existentes",
  conflict: "Revisar",
  duplicate: "Duplicados",
} as const;
const statusText = {
  new: "Novo contato",
  matched: "Já cadastrado",
  conflict: "Revisar",
  duplicate: "Duplicado",
} as const;
function toggle(list: string[], id: string) {
  return list.includes(id) ? list.filter((v) => v !== id) : [...list, id];
}

function Review({
  result,
  options,
  done,
  selection,
  pipeline,
}: {
  result: CommercialResult;
  options: CommercialOptions;
  done: boolean;
  selection: CommercialSelection;
  pipeline?: PipelineOptions;
}) {
  const [filter, setFilter] = useState<CommercialRow["status"] | null>(null);
  const valid = result.rows.filter((r) => r.operation !== "skip");
  const created = valid.filter((r) => r.operation === "create").length;
  const linked = valid.filter((r) => r.operation === "link").length;
  const deal = selection.deal;
  const labels = options.labels.filter((l) =>
    selection.labelIds.includes(l.id),
  );
  const owners = new Map(options.members.map((m) => [m.id, m.name]));
  const rows = filter
    ? result.rows.filter((r) => r.status === filter)
    : result.rows;
  return (
    <div className={s.column}>
      <div className={s.totals}>
        {(Object.keys(statuses) as CommercialRow["status"][]).map((status) => (
          <button
            type="button"
            key={status}
            aria-pressed={filter === status}
            onClick={() => setFilter(filter === status ? null : status)}
          >
            <span>{statuses[status]}</span>
            <strong>
              {result.rows.filter((r) => r.status === status).length}
            </strong>
          </button>
        ))}
      </div>
      <div className={s.summary} role="status">
        <CheckCircle2 size={19} aria-hidden />
        <div>
          <strong>
            {done
              ? "Conversão concluída"
              : valid.length
                ? "Tudo pronto para revisar"
                : "Nenhuma empresa elegível"}{" "}
            · {valid.length} de {result.rows.length}
          </strong>
          <p>
            {deal
              ? deal.service +
                " · " +
                created +
                (created === 1 ? " nova negociação" : " novas negociações") +
                " · " +
                linked +
                (linked === 1 ? " vínculo" : " vínculos")
              : "Somente contatos"}
          </p>
          {deal && created > 0 && (
            <p>
              {pipeline?.funnels.find((f) => f.id === deal.funnelId)?.name} →{" "}
              {pipeline?.stages.find((st) => st.id === deal.stageId)?.name}
              {" · "}
              {deal.cycle === "monthly" ? "Mensal" : "Pontual"} ·{" "}
              {deal.nextAction || "Primeiro contato"} ·{" "}
              {deal.nextDue
                ? new Date(deal.nextDue).toLocaleString("pt-BR")
                : "Em 24 horas"}
            </p>
          )}
          {!!labels.length && (
            <p>Etiquetas · {labels.map((l) => l.name).join(", ")}</p>
          )}
          {valid.length < result.rows.length && (
            <p>Conflitos e duplicados ficam fora da conversão.</p>
          )}
        </div>
      </div>
      <ul className={s.rows}>
        {rows.map((row) => (
          <li key={row.id}>
            <span className={s.name}>
              <strong>{row.name}</strong>
              {row.contactName && <small>{row.contactName}</small>}
            </span>
            <span className={s.badge} data-type={row.status}>
              {statusText[row.status]}
            </span>
            <span className={s.name}>
              {done && row.operation !== "skip"
                ? row.operation === "create"
                  ? "Negociação criada"
                  : row.operation === "link"
                    ? "Negociação vinculada"
                    : row.status === "new"
                      ? "Contato criado"
                      : "Contato vinculado"
                : row.detail}
              {row.ownerId && <small>{owners.get(row.ownerId)}</small>}
            </span>
            {row.leadId ? (
              <Link
                className={s.link}
                href={"/pipeline?oferta=" + encodeURIComponent(row.leadId)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ver negociação <ArrowUpRight size={14} aria-hidden />
              </Link>
            ) : (
              done &&
              row.operation !== "skip" &&
              row.contactId && (
                <Link
                  className={s.link}
                  href={
                    "/contacts?contato=" + encodeURIComponent(row.contactId)
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ver contato <ArrowUpRight size={14} aria-hidden />
                </Link>
              )
            )}
          </li>
        ))}
        {!rows.length && <li>Nenhuma empresa neste filtro.</li>}
      </ul>
      {filter && (
        <button
          type="button"
          className={s.link}
          onClick={() => setFilter(null)}
        >
          Mostrar todas
        </button>
      )}
    </div>
  );
}

export function CommercialBatch({
  ids,
  onClose,
  onDone,
  initialService,
}: {
  ids: string[];
  onClose: () => void;
  onDone: () => void;
  initialService?: string;
}) {
  const options = useData<CommercialOptions>(endpoint);
  const [dealMode, setDealMode] = useState(initialService !== undefined);
  const deal = dealMode && !!options.data?.canDeal;
  const pipeline = useData<PipelineOptions>(
    deal ? "/api/pipeline/leads" : null,
  );
  const [service, setService] = useState(
    initialService && initialService.length <= 120 ? initialService : "",
  );
  const [cycle, setCycle] = useState<"once" | "monthly">("once");
  const [funnel, setFunnel] = useState("");
  const [stage, setStage] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [nextDue, setNextDue] = useState("");
  const [owners, setOwners] = useState<string[] | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [review, setReview] = useState<{
    result: CommercialResult;
    requestId: string;
    selection: CommercialSelection;
  } | null>(null);
  const inputId = useId();
  const locked = useRef(false);
  const funnelId = funnel || pipeline.data?.funnels[0]?.id || "";
  const stages =
    pipeline.data?.stages.filter((st) => st.funnelId === funnelId) || [];
  const stageId = stage || stages[0]?.id || "";
  const ownerIds =
    owners ?? (deal && options.data?.current ? [options.data.current] : []);
  const available =
    options.data?.labels.filter((l) =>
      (l.category + " " + l.name)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    ) || [];
  const count =
    review?.result.rows.filter((r) => r.operation !== "skip").length || 0;
  function close() {
    if (done) onDone();
    onClose();
  }
  async function submit() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      if (review) {
        const result = await api<CommercialResult>(endpoint, {
          ...review.selection,
          action: "apply",
          requestId: review.requestId,
          revision: review.result.revision,
        });
        setReview({ ...review, result });
        setDone(true);
      } else {
        const selection: CommercialSelection = {
          ids,
          labelIds: labels,
          ownerIds,
          deal: deal
            ? {
                service: service.trim(),
                cycle,
                funnelId,
                stageId,
                nextAction: nextAction.trim() || undefined,
                nextDue: nextDue ? new Date(nextDue).toISOString() : undefined,
              }
            : undefined,
        };
        const result = await api<CommercialResult>(endpoint, {
          ...selection,
          action: "preview",
        });
        setReview({ result, selection, requestId: crypto.randomUUID() });
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível concluir a operação.",
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const invalid =
    !options.data ||
    !ids.length ||
    ids.length > 100 ||
    (deal && (!service.trim() || !ownerIds.length || !stageId || !funnelId));
  return createPortal(
    <CrmDialog
      wide
      title={
        done
          ? "Resultado da conversão"
          : review
            ? "Revisar conversão"
            : "Converter empresas"
      }
      icon={BriefcaseBusiness}
      description={
        (ids.length === 1
          ? "1 empresa selecionada"
          : ids.length + " empresas selecionadas") +
        " · Nenhuma mensagem será enviada."
      }
      onClose={close}
      busy={busy}
      footer={
        done ? (
          <Button type="button" onClick={close}>
            <Check size={16} aria-hidden />
            Concluir
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (review) {
                  setReview(null);
                  setError("");
                } else close();
              }}
            >
              {review ? (
                <>
                  <ArrowLeft size={15} aria-hidden />
                  Voltar
                </>
              ) : (
                "Cancelar"
              )}
            </Button>
            <Button
              type="submit"
              form={inputId}
              disabled={busy || invalid || (!!review && !count)}
            >
              {busy
                ? "Processando…"
                : review
                  ? "Confirmar (" + count + ")"
                  : "Revisar conversão"}
              {!busy && <ArrowRight size={15} aria-hidden />}
            </Button>
          </>
        )
      }
    >
      <form
        id={inputId}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!done && !invalid && (!review || count)) void submit();
        }}
        className={s.content}
      >
        <Notice
          error
          message={
            error ||
            options.error ||
            pipeline.error ||
            (ids.length > 100 ? "Selecione até 100 empresas por vez." : "")
          }
        />
        {!options.data && !options.error && (
          <p role="status">Carregando opções…</p>
        )}
        {options.data &&
          (review ? (
            <Review
              result={review.result}
              key={done ? "done" : "preview"}
              options={options.data}
              selection={review.selection}
              done={done}
              pipeline={pipeline.data}
            />
          ) : (
            <div className={s.layout}>
              <section className={s.column}>
                <h3>
                  <GitBranch size={17} aria-hidden />
                  Destino comercial
                </h3>
                <div className={s.choices}>
                  <button
                    type="button"
                    aria-pressed={!deal}
                    onClick={() => {
                      if (!deal) return;
                      setDealMode(false);
                      setOwners(null);
                    }}
                  >
                    <ContactRound size={19} aria-hidden />
                    <strong>Somente contatos</strong>
                    <small>Salvar ou vincular ao diretório.</small>
                  </button>
                  {options.data.canDeal && (
                    <button
                      type="button"
                      aria-pressed={deal}
                      onClick={() => {
                        if (deal) return;
                        setDealMode(true);
                        setOwners(null);
                      }}
                    >
                      <BriefcaseBusiness size={19} aria-hidden />
                      <strong>Contato e negociação</strong>
                      <small>Uma oportunidade por serviço.</small>
                    </button>
                  )}
                </div>
                {deal ? (
                  <div className={s.column}>
                    <div className={s.fields}>
                      <label>
                        Serviço
                        <input
                          required
                          value={service}
                          list={inputId + "-services"}
                          maxLength={120}
                          onChange={(event) => setService(event.target.value)}
                          placeholder="Ex. Tráfego pago"
                        />
                        <datalist id={inputId + "-services"}>
                          {pipeline.data?.services.map((item) => (
                            <option key={item} value={item} />
                          ))}
                        </datalist>
                      </label>
                      <label>
                        Modalidade
                        <select
                          value={cycle}
                          onChange={(event) =>
                            setCycle(
                              event.target.value === "monthly"
                                ? "monthly"
                                : "once",
                            )
                          }
                        >
                          <option value="once">Pontual</option>
                          <option value="monthly">Mensal</option>
                        </select>
                      </label>
                      <label>
                        Funil
                        <select
                          value={funnelId}
                          required
                          onChange={(event) => {
                            setFunnel(event.target.value);
                            setStage("");
                          }}
                        >
                          {pipeline.data?.funnels.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Etapa inicial
                        <select
                          value={stageId}
                          required
                          onChange={(event) => setStage(event.target.value)}
                        >
                          {stages.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name}
                            </option>
                          ))}
                          {!stages.length && (
                            <option value="">
                              {pipeline.data
                                ? "Sem etapas abertas"
                                : "Carregando…"}
                            </option>
                          )}
                        </select>
                      </label>
                      <label>
                        Próxima ação
                        <input
                          value={nextAction}
                          maxLength={500}
                          onChange={(event) =>
                            setNextAction(event.target.value)
                          }
                          placeholder="Primeiro contato"
                        />
                      </label>
                      <label>
                        Prazo local · opcional
                        <input
                          type="datetime-local"
                          value={nextDue}
                          min={localDate(new Date().toISOString())}
                          onChange={(event) => setNextDue(event.target.value)}
                        />
                      </label>
                    </div>
                    <small>
                      Sem prazo definido, a próxima ação vence em 24 horas.
                    </small>
                    <div className={s.hint}>
                      Se já houver uma negociação aberta para o serviço, confira
                      o vínculo na prévia. O funil, a etapa e a próxima ação só
                      se aplicam a novos cartões.
                    </div>
                  </div>
                ) : (
                  <div className={s.hint}>
                    A prévia compara telefone, e-mail e CNPJ com o diretório. Os
                    contatos existentes mantêm seus dados. Nenhuma negociação
                    será criada.
                  </div>
                )}
              </section>
              <div className={s.sidebar}>
                <section className={s.column}>
                  <h3>
                    <UsersRound size={17} aria-hidden />
                    Responsáveis <span>{ownerIds.length}</span>
                  </h3>
                  <small>
                    {deal
                      ? "Selecione quem receberá as novas negociações."
                      : "Opcional para empresas sem negociação."}{" "}
                    A distribuição segue a ordem de seleção.
                  </small>
                  <div className={s.list}>
                    {options.data.members.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={ownerIds.includes(m.id)}
                        onClick={() => setOwners(toggle(ownerIds, m.id))}
                      >
                        {ownerIds.includes(m.id) && (
                          <b>{ownerIds.indexOf(m.id) + 1}</b>
                        )}
                        {m.name}
                      </button>
                    ))}
                  </div>
                </section>
                <section className={s.column}>
                  <h3>
                    <Tags size={17} aria-hidden />
                    Etiquetas do contato <span>{labels.length}</span>
                  </h3>
                  {options.data.labels.length ? (
                    <>
                      <label className={s.search}>
                        <Search aria-hidden size={15} />
                        <input
                          type="search"
                          value={query}
                          aria-label="Buscar etiqueta"
                          placeholder="Buscar etiqueta ou categoria"
                          onChange={(event) => setQuery(event.target.value)}
                        />
                      </label>
                      <div className={s.list}>
                        {available.map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            title={l.category}
                            aria-pressed={labels.includes(l.id)}
                            disabled={
                              labels.length >= 20 && !labels.includes(l.id)
                            }
                            onClick={() => setLabels(toggle(labels, l.id))}
                          >
                            <i style={{ background: labelColor(l) }} />
                            {l.name}
                            {labels.includes(l.id) && (
                              <Check aria-hidden size={13} />
                            )}
                          </button>
                        ))}
                        {!available.length && (
                          <small>Nenhuma etiqueta encontrada.</small>
                        )}
                      </div>
                      {options.data.labels.some(
                        (l) => l.exclusive && labels.includes(l.id),
                      ) && (
                        <small>
                          A etiqueta exclusiva substitui outras da mesma
                          categoria.
                        </small>
                      )}
                    </>
                  ) : (
                    <small>Não há etiquetas manuais disponíveis.</small>
                  )}
                </section>
              </div>
            </div>
          ))}
      </form>
    </CrmDialog>,
    document.body,
  );
}
