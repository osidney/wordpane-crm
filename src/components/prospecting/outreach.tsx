"use client";

import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { ProspectingVoiceDraft } from "./voice-draft";
import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Inbox,
  MessageSquareText,
} from "lucide-react";
import a from "./approach.module.css";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { TeamDirectory } from "@/lib/work-queue";
import {
  api,
  Field,
  modes,
  Notice,
  safeUrl,
  when,
  type Entry,
  type Outreach,
} from "./common";
import s from "./prospecting.module.css";

export const states: Record<string, string> = {
  pending: "Pendente",
  generating: "Qualificando",
  ready: "Para revisão",
  task: "Tarefa criada",
  deferred: "Adiada",
  discarded: "Descartada",
  queued: "Envio na fila",
  sent: "Enviada",
  replied: "Respondida",
  failed: "Falhou",
  blocked: "Bloqueada",
};
const stateColors: Partial<
  Record<string, "destructive" | "warning" | "success">
> = {
  failed: "destructive",
  blocked: "destructive",
  ready: "warning",
  deferred: "warning",
  sent: "success",
  replied: "success",
};
const fitLevels = {
  high: { label: "Alta", variant: "success" },
  medium: { label: "Média", variant: "warning" },
  low: { label: "Baixa", variant: "secondary" },
  unrated: { label: "Revisar", variant: "outline" },
} as const;

export function QueuePanel({
  data,
  company,
  onShowAll,
  team,
  onRefresh,
  onOpen,
}: {
  data: Outreach;
  company: { id: string; name: string; service: string } | null;
  onShowAll: () => void;
  team: TeamDirectory;
  onRefresh: () => void;
  onOpen: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [fitFilter, setFitFilter] = useState("");
  const [specialist, setSpecialist] = useState("");
  const [mode, setMode] = useState("");
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState("");
  const scoped = company
    ? data.items.filter((i) => i.companyId === company.id)
    : data.items;
  const specialists = new Map(
    scoped.filter(i => i.specialistId).map(i => [i.specialistId!, i.specialistName]),
  );
  const items = scoped.filter(
    (i) =>
      (!filter || i.state === filter) &&
      (!fitFilter || (i.fit ?? "unrated") === fitFilter) &&
      (!specialist || i.specialistId === specialist) &&
      (!mode || i.mode === mode),
  );
  const pageSize = 15;
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visible = items.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const autoSender = data.senders.find((s) => s.id === data.policy?.sender);
  return (
    <section className={a.surface}>
      <div className={a.queueToolbar}>
        <div className={a.titleGroup}>
          <span className={a.symbol}>
            <MessageSquareText size={20} />
          </span>
          <div>
            <h2>{company ? "Mensagem individual" : "Fila de abordagens"}</h2>
            {company && <p className="text-sm font-semibold">{company.name}</p>}
            {!company && (
              <p className={s.meta}>
                {items.length} {items.length === 1 ? "registro" : "registros"}
              </p>
            )}
          </div>
        </div>
        {!company && (
          <div className={a.filters}>
            <Field label="Tipo de abordagem">
              <select
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Todos</option>
                {Object.entries(modes).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            {specialists.size > 0 && (
              <Field label="Agente de qualificação">
                <select value={specialist} onChange={e => {
                  setSpecialist(e.target.value);
                  setPage(1);
                }}>
                  <option value="">Todos</option>
                  {Array.from(specialists, ([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Aderência comercial">
              <select
                value={fitFilter}
                onChange={(e) => {
                  setFitFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Todas</option>
                {Object.entries(fitLevels).map(([key, level]) => (
                  <option key={key} value={key}>
                    {level.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Situação">
              <select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Todas</option>
                {Object.entries(states).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </div>
      <div className={a.queueBody}>
        {!company && (
          <div className={a.readiness}>
            <div>
              <strong>IA para rascunhos</strong>
              <span>{data.aiProblem || "Credencial configurada"}</span>
              {data.canConfigure && (
                <Link href="/settings/ai">Configurar IA</Link>
              )}
            </div>
            <div>
              <strong>Envio automático</strong>
              <span>
                {data.policy?.enabled
                  ? autoSender
                    ? autoSender.name
                    : "Conexão indisponível"
                  : "Desativado"}
              </span>
              {data.canConfigure && (
                <Link href="/settings/modules/prospecting">
                  Configurar envio
                </Link>
              )}
            </div>
          </div>
        )}
        {company && (
          <div className={s.actions}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpen(company.id)}
            >
              Voltar à ficha
            </Button>
            <Button variant="ghost" size="sm" onClick={onShowAll}>
              Ver toda a fila
            </Button>
          </div>
        )}
        {company && !scoped.length && (
          <form
            className={s.record}
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setSaving(true);
              setSaveError("");
              try {
                await api("/api/prospecting/outreach", {
                  action: "save",
                  companyId: company.id,
                  service: String(f.get("service")).trim(),
                  draft: String(f.get("draft")).trim(),
                });
                onRefresh();
              } catch (err) {
                setSaveError((err as Error).message);
              } finally {
                setSaving(false);
              }
            }}
          >
            <Field label="Serviço da abordagem">
              <input
                name="service"
                required
                maxLength={150}
                defaultValue={company.service}
              />
            </Field>
            <WhatsAppTextarea
              label="Mensagem para o cliente"
              required
              name="draft"
              maxLength={950}
              placeholder="Escreva sua mensagem…"
              fieldClassName={s.field}
            />
            <Notice message={saveError} error />
            <div>
              <Button size="sm" disabled={saving}>
                {saving ? "Salvando…" : "Salvar rascunho"}
              </Button>
            </div>
          </form>
        )}
        {!items.length && (!company || scoped.length > 0) && (
          <p className={a.empty}>
            <Inbox size={22} />
            {filter || fitFilter || mode || specialist
              ? "Nenhuma abordagem corresponde aos filtros selecionados."
              : "Nenhuma abordagem nesta fila."}
          </p>
        )}
        {visible.map((item) => (
          <QueueItem
            key={item.id}
            item={item}
            initiallyExpanded={!!company}
            team={team}
            data={data}
            onRefresh={onRefresh}
            onOpen={onOpen}
          />
        ))}
        {pages > 1 && (
          <nav aria-label="Páginas de abordagens" className={a.queuePages}>
            <PageControls page={currentPage} pages={pages}
              previous={<Button
              size="sm"
              variant="outline"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
            ><PageLeft aria-hidden/><span>Anterior</span></Button>}
              next={<Button
              size="sm"
              variant="outline"
              disabled={currentPage === pages}
              onClick={() => setPage(currentPage + 1)}
            ><span>Próxima</span><PageRight aria-hidden/></Button>} />
          </nav>
        )}
      </div>
    </section>
  );
}
function QueueItem({
  item,
  initiallyExpanded,
  team,
  data,
  onRefresh,
  onOpen,
}: {
  item: Entry;
  initiallyExpanded: boolean;
  team: TeamDirectory;
  data: Outreach;
  onRefresh: () => void;
  onOpen: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<string | null>(null),
    [sender, setSender] = useState(data.policy?.sender || ""),
    [template, setTemplate] = useState(data.policy?.templateId || "");
  const text = draft ?? item.draft ?? "";
  const fit = fitLevels[item.fit ?? "unrated"];
  const selected = data.templates.find((t) => t.id === template);
  const [vars, setVars] = useState<Record<string, string>>({});
  const placeholders = Array.from(
    new Set((selected?.body || "").match(/\{\{\s*\d+\s*\}\}/g) || []),
  ).sort((a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")));
  async function action(name: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/api/prospecting/outreach", {
        action: name,
        companyId: item.companyId,
        service: item.service,
        ...extra,
      });
      setNotice(
        (
          {
            save: "Rascunho salvo.",
            approve: "Aprovação registrada.",
            discard: "Abordagem descartada.",
            defer: "Abordagem adiada.",
            task: "Tarefa criada.",
            generate: "Qualificação solicitada.",
          } as Record<string, string>
        )[name] || "Alteração salva.",
      );
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const failedAnalysis = item.state === "failed" && !item.campaignId;
  const needsAttention = failedAnalysis || item.state === "blocked";
  const legacyUnknown =
    item.reason ===
    "A IA não concluiu a análise. Revise a configuração ou prepare o texto manualmente.";
  const final =
    !!item.campaignId ||
    ["discarded", "sent", "replied", "queued", "generating"].includes(
      item.state,
    );
  return (
    <article className={a.queueItem}>
      <div className={s.row}>
        <div className={a.identity}>
          <span className={a.companyIcon}>
            <Building2 size={17} />
          </span>
          <div>
            <strong>{item.name}</strong>
            <p className={s.meta}>
              {item.specialistName && (
                <span className="font-semibold text-accent-ink">
                  {item.specialistName} · Equipe v{item.specialistRevision} ·{" "}
                </span>
              )}
              {item.service} ·{" "}
              {modes[item.mode as keyof typeof modes] || item.mode} ·{" "}
              {when(item.updatedAt)}
            </p>
          </div>
        </div>
        <Badge variant={stateColors[item.state] || "secondary"}>
          {item.state === "ready" && item.mode === "auto"
            ? "Aguardando envio automático"
            : states[item.state] || item.state}
        </Badge>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-xs font-semibold text-text-2">
          Aderência comercial
        </span>
        <Badge variant={fit.variant}>{fit.label}</Badge>
        {item.fit && item.fitReason && (
          <p className="text-sm text-text-2">{item.fitReason}</p>
        )}
      </div>
      {item.conversationId && (
        <div>
          <Link
            className={s.link}
            href={
              "/inbox?conversation=" + encodeURIComponent(item.conversationId)
            }
          >
            Abrir conversa
          </Link>
        </div>
      )}
      {item.due && (
        <p className={a.metadata}>
          <CalendarClock size={14} />
          Prazo: {when(item.due)}
          {item.ownerId
            ? " · " +
              (team.members.find((m) => m.id === item.ownerId)?.name ||
                "Responsável da equipe")
            : ""}
        </p>
      )}
      {needsAttention ? (
        <div className={a.problem}>
          <AlertCircle size={17} aria-hidden />
          <div>
            <strong>
              {failedAnalysis
                ? "Falha ao preparar o rascunho"
                : item.campaignId
                  ? "Entrega pelo WhatsApp"
                  : "Abordagem bloqueada"}
            </strong>
            <p>
              {legacyUnknown
                ? "Esta análise anterior terminou sem rascunho. O motivo técnico não foi registrado. Uma nova análise poderá identificar a falha."
                : item.reason ||
                  "Confira a ficha e a configuração da abordagem."}
            </p>
            {failedAnalysis && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void action("generate")}
                >
                  Gerar novamente para revisão
                </button>
                {data.canConfigure && (
                  <Link href="/settings/ai">Ver configuração da IA</Link>
                )}
              </>
            )}
            {!failedAnalysis && !item.campaignId && (
              <button type="button" onClick={() => onOpen(item.companyId)}>
                Revisar ficha
              </button>
            )}
          </div>
        </div>
      ) : (
        item.reason && <p className={s.meta}>{item.reason}</p>
      )}
      {item.mode === "auto" &&
        item.state === "ready" &&
        !data.policy?.enabled && (
          <p className={s.meta}>
            O envio aguarda a ativação da política de abordagens automáticas.
          </p>
        )}
      {!expanded && (
        <>
          <Notice message={error} error />
          <Notice message={notice} />
        </>
      )}
      <div className={s.actions}>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setExpanded((x) => !x)}
          aria-expanded={expanded}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}{" "}
          {expanded ? "Recolher" : "Ver abordagem"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onOpen(item.companyId)}
        >
          Abrir ficha <ArrowUpRight size={14} />
        </Button>
      </div>
      {expanded && (
        <div className={a.expanded}>
          {item.mode === "auto" &&
            !item.campaignId &&
            ["pending", "generating", "ready", "blocked", "failed"].includes(
              item.state,
            ) && (
              <div className={s.actions}>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void action("task", { ownerId: team.current })}
                >
                  Assumir contato humano
                </Button>
                <span className={s.meta}>
                  Interrompe a automação e coloca a tarefa no seu Meu dia.
                </span>
              </div>
            )}
          {item.summary && (
            <div>
              <h3>Qualificação</h3>
              <p className="whitespace-pre-line text-sm">{item.summary}</p>
            </div>
          )}
          {Array.isArray(item.evidence) && item.evidence.length > 0 && (
            <div>
              <h3>Evidências</h3>
              <ul className="list-inside list-disc text-sm">
                {item.evidence
                  .filter((v): v is string => typeof v === "string")
                  .map((v, i) => (
                    <li key={i}>
                      {safeUrl(v) ? (
                        <a
                          className={s.link}
                          href={v}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {v}
                        </a>
                      ) : (
                        v
                      )}
                    </li>
                  ))}
              </ul>
            </div>
          )}
          {(item.draft || !final) && (
            <WhatsAppTextarea label="Mensagem para o cliente" rows={3} maxLength={950}
              value={text} onValueChange={setDraft} readOnly={final} fieldClassName={s.field} />
          )}
          {!final && (
            <>
              <div className={s.actions}>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || !text.trim()}
                  onClick={() => void action("save", { draft: text })}
                >
                  Salvar rascunho
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void action("generate")}
                >
                  Gerar com IA
                </Button>
              </div>
              <ProspectingVoiceDraft text={text} />
              <details className={a.fold} open={initiallyExpanded || undefined}>
                <summary className="cursor-pointer text-sm font-semibold">
                  Revisar e autorizar envio
                </summary>
                <form
                  className={s.stack}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void action("approve", {
                      draft: text,
                      sender,
                      templateId: template || undefined,
                      templateVariables: placeholders.map((k) => vars[k] || ""),
                    });
                  }}
                >
                  <div className={s.grid}>
                    <Field label="Conexão de envio">
                      <select
                        required
                        value={sender}
                        onChange={(e) => setSender(e.target.value)}
                      >
                        <option value="">Selecione</option>
                        {data.senders.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {sender === "meta" && (
                      <Field label="Modelo de WhatsApp">
                        <select
                          required
                          value={template}
                          onChange={(e) => {
                            setTemplate(e.target.value);
                            setVars({});
                          }}
                        >
                          <option value="">Sem modelo</option>
                          {data.templates.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                  </div>
                  {sender === "meta" && selected && (
                    <p className={s.meta}>{selected.body}</p>
                  )}
                  {sender === "meta" &&
                    placeholders.map((k) => (
                      <Field key={k} label={"Valor de " + k}>
                        <input
                          required
                          value={vars[k] || ""}
                          onChange={(e) =>
                            setVars((v) => ({ ...v, [k]: e.target.value }))
                          }
                        />
                      </Field>
                    ))}
                  {!item.contactId && (
                    <p className={s.meta}>
                      Com telefone válido e autorização explícita, o CRM vincula
                      o contato ao aprovar o envio.
                    </p>
                  )}
                  <label className="text-sm">
                    <input type="checkbox" required /> Revisei o destinatário, a
                    mensagem e a conexão de envio.
                  </label>
                  <div>
                    <Button
                      disabled={
                        busy ||
                        !sender ||
                        !text.trim() ||
                        !["ready", "blocked"].includes(item.state) ||
                        (sender === "meta" && !template)
                      }
                    >
                      Aprovar envio
                    </Button>
                  </div>
                </form>
              </details>
            </>
          )}
          {(!final || item.state === "replied") && (
            <>
              <details className={a.fold}>
                <summary className="cursor-pointer text-sm font-semibold">
                  Agendar tarefa ou adiar
                </summary>
                <form
                  className={s.stack}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void action(String(f.get("action")), {
                      due: new Date(String(f.get("due"))).toISOString(),
                      ownerId: f.get("ownerId"),
                    });
                  }}
                >
                  <div className={s.grid}>
                    <Field label="Ação">
                      <select name="action">
                        <option value="task">Criar tarefa</option>
                        <option value="defer">Adiar abordagem</option>
                      </select>
                    </Field>
                    <Field label="Responsável">
                      <select
                        name="ownerId"
                        required
                        defaultValue={item.ownerId || team.current}
                      >
                        {team.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Data e hora">
                      <input type="datetime-local" name="due" required />
                    </Field>
                  </div>
                  <div>
                    <Button disabled={busy} size="sm">
                      Salvar agendamento
                    </Button>
                  </div>
                </form>
              </details>
              <div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void action("discard")}
                >
                  Descartar abordagem
                </Button>
              </div>
            </>
          )}
          <Notice message={error} error />
          <Notice message={notice} />
        </div>
      )}
    </article>
  );
}
