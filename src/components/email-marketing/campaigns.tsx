"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  List,
  Mail,
  MailCheck,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Workflow,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { metrics, stateNames, type Report } from "@/lib/email-marketing/campaign";
import { api, brDate, failure, number, pct, type EmailPermissions, type StudioData } from "./client";

type Props = {
  data: StudioData;
  permissions: EmailPermissions;
  onNew: () => void;
  onJourney?: () => void;
  onEdit: (id: string) => void;
  onReport: (id: string) => void;
  onSettings?: () => void;
  refresh: () => Promise<void>;
};
const headers = ["Público", "Aberturas", "Cliques", "Vendas", "Receita"];
const status: Record<string, string> = {
  sent: "Aceito pelo SMTP",
  pending: "Na fila",
  held: "Aguardando teste",
  failed: "Falha",
  unknown: "Confirmar com provedor",
  sending: "Enviando",
  bounce: "Devolução",
  complaint: "Reclamação",
  skipped: "Ignorado",
};
type History = {
  rows: {
    name: string;
    email: string;
    variant: number;
    state: string;
    sent: string | null;
    opened: string | null;
    clicked: string | null;
    unsubscribed: string | null;
    delivered: string | null;
    detail: string | null;
  }[];
  more: boolean;
};

function DeliveryLog({ id }: { id: string }) {
  const [page, jump] = useState(0),
    [log, setLog] = useState<History>(),
    [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    api<History>(undefined, "?history=" + encodeURIComponent(id) + "&page=" + page)
      .then((data) => {
        if (active) setLog(data);
      })
      .catch((e) => {
        if (active) fail(failure(e));
      });
    return () => {
      active = false;
    };
  }, [id, page]);
  return (
    <div className="stack">
      <div className="between wrap">
        <h3>Histórico de envio</h3>
        <div className="row">
          <button
            className="iconBtn outline"
            aria-label="Anterior"
            disabled={!page}
            onClick={() => jump(page - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          {page + 1}
          <button
            className="iconBtn outline"
            aria-label="Próxima"
            disabled={!log?.more}
            onClick={() => jump(page + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {log?.rows.map((r, i) => (
        <div key={i} className="em-history">
          <div className="between wrap">
            <strong>{r.name}</strong>
            <span className="badge gray">
              {"ABC"[r.variant]} ·{" "}
              {r.unsubscribed
                ? "Descadastrado"
                : r.state === "sent" && r.delivered
                  ? "Entregue"
                  : status[r.state]}
            </span>
          </div>
          <div className="sub">
            {[
              r.email,
              r.detail,
              r.sent && "Envio " + brDate(r.sent),
              r.opened && "Abertura " + brDate(r.opened),
              r.clicked && "Clique " + brDate(r.clicked),
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
      ))}
    </div>
  );
}
function Thumbnail({ index }: { index: number }) {
  const sky = ["#ffe8b2", "#e3efe4", "#ffdcc8", "#f1e9ff"][index % 4],
    field = ["#195548", "#145a4a", "#7f4030", "#474168"][index % 4];
  return (
    <svg className="cmMini" width={40} height={50} viewBox="0 0 40 50" aria-hidden>
      <rect x=".5" y=".5" width="39" height="49" rx="6" fill="var(--paper)" stroke="var(--field)" />
      <path d="M5 8Q5 5 8 5H32Q35 5 35 8V25H5Z" fill={sky} />
      <circle cx={index % 2 ? 14 : 25} cy="12" r="4.2" fill="#f3a63b" />
      <path d="M5 16L12 12L20 18L28 15L35 18V25H5Z" fill="#d37847" />
      <path d="M5 23Q20 20 35 13V25H5Z" fill={field} />
      <path d="M6 30H33M6 34H26" stroke="var(--field)" strokeWidth="2" strokeLinecap="round" />
      <rect x="5" y="39" width="13" height="5" rx="1.7" fill={field} />
    </svg>
  );
}
const filters = ["Todas", "Rascunhos", "Em andamento", "Concluídas"];
const bucket = (r: Report) => (r.campaign.state === "draft" ? 1 : r.campaign.state === "completed" ? 3 : 2);
export function Campaigns({
  data,
  permissions,
  onNew,
  onEdit,
  onReport,
  onJourney,
  onSettings,
  refresh,
}: Props) {
  const { create, edit, send, analyze } = permissions;
  const [q, search] = useState(""),
    [order, sort] = useState("recent"),
    [filter, select] = useState(0),
    [page, jump] = useState(0);
  const [focus, show] = useState<string>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [showLog, history] = useState(false);
  const current = data.items.find((r) => r.campaign.id === focus),
    c = current?.campaign;
  const items = data.items
    .filter(
      (r) =>
        (!filter || bucket(r) === filter) && r.campaign.name.toLowerCase().includes(q.toLowerCase().trim()),
    )
    .sort((a, b) =>
      order === "name"
        ? a.campaign.name.localeCompare(b.campaign.name, "pt-BR")
        : order === "income"
          ? b.stats.cents - a.stats.cents
          : 0,
    );
  const end = Math.min(items.length, (page + 1) * 10);
  const money = (value: number) =>
    (value / 100).toLocaleString("pt-BR", { style: "currency", currency: data.currency });
  async function action(op: "refresh" | "duplicate" | "pause" | "resume" | "winner", variant?: number) {
    if (op !== "refresh" && !(op === "duplicate" ? create : send)) return;
    if (
      op === "winner" &&
      variant !== undefined &&
      !window.confirm(
        "Enviar a versão " + "ABC"[variant] + " ao restante do público? A escolha não poderá ser alterada.",
      )
    )
      return;
    lock(true);
    fail("");
    try {
      const row = op === "refresh" ? null : await api<{ id: string }>({ op, id: focus, variant });
      await refresh();
      show(undefined);
      if (row && op === "duplicate") onEdit(row.id);
    } catch (e) {
      fail(failure(e));
    } finally {
      lock(false);
    }
  }
  return (
    <div className={analyze ? "stack cmPage" : "stack cmPage cmNoMetrics"}>
      <section className="panel">
        <div className="between wrap cmHeader">
          <div className="row">
            <span className="tagIcon">
              <Mail size={17} />
            </span>
            <h2>Campanhas de e-mail</h2>
            <button
              className="iconBtn"
              disabled={busy}
              title="Atualizar"
              aria-label="Atualizar campanhas"
              onClick={() => void action("refresh")}
            >
              <RefreshCw size={15} />
            </button>
          </div>
          <div className="row cmTools">
            <label className="cmSearch">
              <Search size={16} />
              <input
                id="cmSearch"
                value={q}
                onChange={(e) => {
                  search(e.target.value);
                  jump(0);
                }}
                aria-label="Buscar campanhas"
                placeholder="Buscar campanha"
              />
            </label>
            <select
              id="cmOrder"
              aria-label="Ordenação"
              value={order}
              onChange={(e) => {
                sort(e.target.value);
                jump(0);
              }}
            >
              <option value="recent">Mais recentes</option>
              <option value="name">Nome</option>
              {analyze && data.includeSales && <option value="income">Maior receita</option>}
            </select>
          </div>
        </div>
        <div className="cmFilters">
          {filters.map((label, i) => (
            <button
              key={label}
              aria-pressed={i === filter}
              onClick={() => {
                select(i);
                jump(0);
              }}
            >
              {label}
              <span>{data.items.filter((r) => !i || bucket(r) === i).length}</span>
            </button>
          ))}
        </div>
        {error && !focus && (
          <p role="alert" className="hint">
            {error}
          </p>
        )}
        {items.length > 0 ? (
          <>
            <div className="cmGrid cmLabels">
              {["Campanha", "Status", ...(analyze ? headers : []), ""].map((h) => (
                <span key={h}>{h}</span>
              ))}
            </div>
            {items.slice(page * 10, end).map(({ campaign: r, stats: v }, i) => {
              const draft = r.state === "draft";
              return (
                <div className="cmGrid cmRow" key={r.id}>
                  <div className="row cmTitle">
                    <Thumbnail index={i} />
                    <div>
                      <h3>{r.name}</h3>
                      <small>
                        {brDate(r.scheduledAt || r.updatedAt)}
                        {r.mode !== "none" && " · A/B/C"}
                      </small>
                    </div>
                  </div>
                  <div className="cmState">
                    <span
                      className={
                        "badge " +
                        (draft
                          ? "gray"
                          : ["paused", "review"].includes(r.state)
                            ? "amber"
                            : r.state === "scheduled"
                              ? "blue"
                              : "")
                      }
                    >
                      {stateNames[r.state]}
                    </span>
                  </div>
                  {analyze &&
                    [
                      number(v.total),
                      pct(v.opens, v.accepted),
                      pct(v.clicks, v.accepted),
                      data.includeSales ? number(v.sales) : "—",
                      data.includeSales ? money(v.cents) : "—",
                    ].map((val, k) => (
                      <div className="cmValue" key={k}>
                        <small>{headers[k]}</small>
                        <strong>{draft ? "—" : val}</strong>
                      </div>
                    ))}
                  <div className="cmAction row">
                    {draft ? (
                      <button className="act small soft" onClick={() => onEdit(r.id)}>
                        {edit ? <Pencil size={14} /> : <Eye size={14} />}
                        {edit ? "Editar" : send ? "Revisar" : "Ver"}
                      </button>
                    ) : (
                      analyze && (
                        <button className="act small" onClick={() => onReport(r.id)}>
                          <ChartColumn size={14} /> Resultados
                        </button>
                      )
                    )}
                    <button
                      className="iconBtn"
                      aria-label={"Detalhes de " + r.name}
                      onClick={() => {
                        show(r.id);
                        fail("");
                        history(false);
                      }}
                    >
                      <MoreHorizontal size={17} />
                    </button>
                  </div>
                </div>
              );
            })}
            <div className="cmFoot">
              <span className="sub">
                {page * 10 + 1}–{end} de {items.length} campanhas
              </span>
              <div className="row">
                <button className="act small" disabled={!page} onClick={() => jump(page - 1)}>
                  Anterior
                </button>
                <button className="act small" disabled={end === items.length} onClick={() => jump(page + 1)}>
                  Próxima
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="cmEmpty pad">
            <Mail size={28} />
            <h3>
              {data.items.length || !create ? "Nenhuma campanha encontrada" : "Crie a primeira campanha"}
            </h3>
            {create && (
              <button className="act green" onClick={onNew}>
                <Plus size={16} />
                Criar campanha
              </button>
            )}
          </div>
        )}
      </section>
      <div className="dual cmRelated">
        {onJourney && (
          <section className="panel pad">
            <h3 className="row">
              <Workflow size={17} />
              Automações
            </h3>
            <p className="sub">Use uma etiqueta do CRM para iniciar um fluxo de e-mails e tarefas.</p>
            <button className="textAction" onClick={onJourney}>
              Ver fluxos <ArrowRight size={15} />
            </button>
          </section>
        )}
        <section className="panel pad">
          <div className="between wrap">
            <h3 className="row">
              <MailCheck size={17} />
              Identidade de envio
            </h3>
            <span className={"badge " + (data.settings.enabled ? "" : "amber")}>
              {data.settings.enabled ? "Ativa" : "Desativada"}
            </span>
          </div>
          <p className="sub">{data.settings.fromEmail || "Remetente ainda não configurado."}</p>
          {onSettings && (
            <button className="textAction" onClick={onSettings}>
              Configurar remetente <ArrowRight size={15} />
            </button>
          )}
        </section>
      </div>
      {current && c && (
        <CrmDialog
          title={c.name}
          icon={Mail}
          busy={busy}
          onClose={() => {
            show(undefined);
            fail("");
          }}
        >
          <div className="stack">
            <div className="between wrap">
              <span className="badge">{stateNames[c.state]}</span>
              <span className="sub">{c.listName}</span>
            </div>
            {analyze && c.state !== "draft" && (
              <p className="sub">
                {current.stats.accepted} aceitos · {current.stats.pending} na fila · {current.stats.failed}{" "}
                falhas · {current.stats.skipped} ignorados · {current.stats.unknown} sem confirmação
              </p>
            )}
            {c.state === "testing" && (
              <p>
                {c.decisionAt
                  ? "Decisão em " + brDate(c.decisionAt) + " (Brasília)"
                  : "Enviando a amostra. O prazo começa após o último envio do teste."}
              </p>
            )}
            {send && c.state === "review" && (
              <div className="stack">
                <strong>Escolha a versão para os demais destinatários</strong>
                <p className="sub">
                  Amostra insuficiente ou empate. A opção escolhida libera o envio aos demais destinatários.
                </p>
                {current.variants.map((v, k) => (
                  <button className="act" disabled={busy} key={k} onClick={() => void action("winner", k)}>
                    Enviar {"ABC"[k]}
                    {analyze && (c.metric !== "sales" || data.includeSales)
                      ? ` · ${v[c.metric]} ${metrics[c.metric].toLowerCase()} de ${v.accepted}`
                      : c.mode === "subject" && " · " + c.subjects[k]}
                  </button>
                ))}
              </div>
            )}
            <div className="row wrap">
              {create && (
                <button className="act" disabled={busy} onClick={() => void action("duplicate")}>
                  <Copy size={15} />
                  Duplicar
                </button>
              )}
              {analyze && c.state !== "draft" && (
                <button className="act" onClick={() => history(!showLog)}>
                  <List size={15} />
                  Histórico
                </button>
              )}
              {send && ["running", "testing", "scheduled"].includes(c.state) && (
                <button disabled={busy} className="act" onClick={() => void action("pause")}>
                  <Pause size={15} />
                  Pausar
                </button>
              )}
              {send && c.state === "paused" && (
                <button disabled={busy} className="act" onClick={() => void action("resume")}>
                  <Play size={15} />
                  Retomar
                </button>
              )}
              {onJourney && c.state === "journey" && (
                <button className="act" onClick={onJourney}>
                  Abrir automações
                </button>
              )}
            </div>
            {error && (
              <div role="alert" className="hint">
                {error}
              </div>
            )}
            {analyze && showLog && <DeliveryLog id={c.id} />}
          </div>
        </CrmDialog>
      )}
    </div>
  );
}
