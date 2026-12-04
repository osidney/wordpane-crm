"use client";
import { useState } from "react";
import Link from "next/link";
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

const states: Record<string, string> = {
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
const fitLevels = {
  high: { label: "Alta", variant: "success" },
  medium: { label: "Média", variant: "warning" },
  low: { label: "Baixa", variant: "secondary" },
  unrated: { label: "Revisar", variant: "outline" },
} as const;

export function QueuePanel({
  data,
  team,
  onRefresh,
  onOpen,
}: {
  data: Outreach;
  team: TeamDirectory;
  onRefresh: () => void;
  onOpen: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [fitFilter, setFitFilter] = useState("");
  const items = data.items.filter(
    (i) =>
      (!filter || i.state === filter) &&
      (!fitFilter || (i.fit ?? "unrated") === fitFilter),
  );
  return (
    <section className={s.panel}>
      <div className={s.toolbar}>
        <div>
          <h2>Fila de abordagens</h2>
          <p className={s.meta}>
            {items.length} {items.length === 1 ? "registro" : "registros"}
          </p>
        </div>
        <div className={s.actions}>
          <Field label="Aderência comercial">
            <select
              value={fitFilter}
              onChange={(e) => setFitFilter(e.target.value)}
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
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">Todas</option>
              {Object.entries(states).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>
      {!items.length && (
        <p className={s.empty}>
          {filter || fitFilter
            ? "Nenhuma abordagem corresponde aos filtros selecionados."
            : "Nenhuma abordagem nesta fila."}
        </p>
      )}
      {items.map((item) => (
        <QueueItem
          key={item.id}
          item={item}
          team={team}
          data={data}
          onRefresh={onRefresh}
          onOpen={onOpen}
        />
      ))}
    </section>
  );
}
function QueueItem({
  item,
  team,
  data,
  onRefresh,
  onOpen,
}: {
  item: Entry;
  team: TeamDirectory;
  data: Outreach;
  onRefresh: () => void;
  onOpen: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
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
  const final = [
    "discarded",
    "sent",
    "replied",
    "queued",
    "generating",
  ].includes(item.state);
  return (
    <article className={s.record}>
      <div className={s.row}>
        <div>
          <strong>{item.name}</strong>
          <p className={s.meta}>
            {item.service} ·{" "}
            {modes[item.mode as keyof typeof modes] || item.mode} ·{" "}
            {when(item.updatedAt)}
          </p>
        </div>
        <Badge variant="secondary">{states[item.state] || item.state}</Badge>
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
        <p className={s.meta}>
          Prazo: {when(item.due)}
          {item.ownerId
            ? " · " +
              (team.members.find((m) => m.id === item.ownerId)?.name ||
                "Responsável da equipe")
            : ""}
        </p>
      )}
      {item.reason && <p className={s.meta}>{item.reason}</p>}
      <div className={s.actions}>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setExpanded((x) => !x)}
          aria-expanded={expanded}
        >
          {expanded ? "Recolher" : "Ver abordagem"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onOpen(item.companyId)}
        >
          Abrir ficha
        </Button>
      </div>
      {expanded && (
        <div className={s.stack}>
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
            <Field label="Mensagem para o cliente">
              <textarea
                maxLength={950}
                value={text}
                onChange={(e) => setDraft(e.target.value)}
                readOnly={final}
              />
            </Field>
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
              <details>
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
                      Com telefone válido e autorização explícita, o CRM vincula o contato ao aprovar o envio.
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
              <details>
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
                        defaultValue={team.current}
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
