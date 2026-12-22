"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { ConnectorSource } from "./connector-source";
import { connectors } from "@/lib/agent-connectors";
import { useState, useEffect } from "react";
import { Library, Plus, RefreshCw, History, FileText } from "lucide-react";
import type { Team } from "@/lib/agent-team";
import {
  command,
  diffText,
  type Fields,
  type Command,
  type Source,
} from "@/lib/knowledge-sources";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { SourcePreview, importDraft, type SourceDraft } from "./source-preview";
import { box, row, grid, Field, field, muted, stamp, Select } from "./team-ui";
const endpoint = "/api/agent/knowledge";
const scopes = {
  company: "Empresa",
  department: "Departamento",
  agent: "Agente",
};
const schedules = {
  0: "Pausada",
  1: "Diária",
  7: "Semanal",
  30: "A cada 30 dias",
};
const options = (o: Record<string, string>) =>
  Object.entries(o).map(([id, name]) => ({ id, name }));
const date = (s: string) =>
  new Date(s).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
export function Knowledge({ team }: { team: Team }) {
  const [sources, show] = useState<Source[]>(),
    [seq, reload] = useState(0),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [editor, edit] = useState<Source | null>();
  useEffect(() => {
    const c = new AbortController();
    show(undefined);
    fetch(endpoint, { cache: "no-store", signal: c.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!c.signal.aborted) show(data);
      })
      .catch(() => {
        if (!c.signal.aborted) warn("Não foi possível consultar as fontes.");
      });
    return () => c.abort();
  }, [seq]);
  async function send(payload: Command) {
    wait(true);
    warn("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw Error((await res.json()).error?.message);
      edit(undefined);
      reload((n) => n + 1);
    } catch (e) {
      warn(
        e instanceof Error && e.message && !e.message.includes("fetch")
          ? e.message
          : "Confira a conexão e atualize a lista.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className={box + " space-y-4"}>
      <div className={row}>
        <div>
          <h2 className="flex items-center gap-2 font-bold">
            <span className={stamp}>
              <Library size={17} />
            </span>
            Bases de conhecimento
          </h2>
          <p className={muted + " mt-1"}>
            Apenas perfis publicados com a permissão Conhecimento compartilhado
            podem consultar as fontes liberadas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              warn("");
              reload(seq + 1);
            }}
          >
            <RefreshCw size={14} /> Atualizar
          </Button>
          <Button
            size="sm"
            disabled={!sources || busy || sources.length >= 30}
            onClick={() => {
              warn("");
              edit(null);
            }}
          >
            <Plus size={14} /> Nova fonte
          </Button>
        </div>
      </div>
      {error && editor === undefined && <p role="alert">{error}</p>}
      {sources && (
        <div className={muted}>
          {sources.length} de 30 fontes ·{" "}
          {sources.filter((s) => s.pending).length} aguardando revisão
        </div>
      )}
      {sources?.length === 0 && (
        <div className="rounded-xl bg-subtle p-5">
          <strong>Crie a primeira fonte</strong>
          <p className={muted}>
            Escreva um conteúdo, importe um documento ou acompanhe uma página
            pública.
          </p>
        </div>
      )}
      {sources?.map((s) => {
        const key = { id: s.id, revision: s.revision };
        return (
          <article
            key={s.id}
            className="grid min-w-0 gap-3 rounded-xl border p-4 [overflow-wrap:anywhere]"
          >
            <div className={row}>
              <div className="min-w-0">
                <h3 className="font-semibold">{s.name}</h3>
                <p className={muted}>
                  {scopes[s.scope]}{" "}
                  {s.scope === "agent"
                    ? (team.agents.find((a) => a.id === s.target)?.name ??
                      "indisponível")
                    : s.target}{" "}
                  · v{s.version}
                </p>
              </div>
              <span className={s.active ? stamp : muted}>
                {!s.active
                  ? "Acesso revogado"
                  : s.pending
                    ? "Revisão pendente"
                    : "Publicada"}
              </span>
            </div>
            {(s.connector || s.url) && (
              <p className={muted}>
                {s.connector ? connectors[s.connector] : s.url} ·{" "}
                {schedules[s.frequency]}{" "}
                {s.nextCheck ? "· Próxima consulta " + date(s.nextCheck) : ""}
              </p>
            )}
            <div className={row}>
              <details className={muted}>
                <summary className="cursor-pointer">
                  <History className="inline" size={14} />{" "}
                  {s.history[0]?.action} · Histórico
                </summary>
                {s.history.map((h, i) => (
                  <p className="mt-1" key={i}>
                    {date(h.at)} · v{h.version} · {h.action}
                  </p>
                ))}
              </details>
              <div className="flex flex-wrap justify-end gap-2">
                {(s.url || s.connector) && s.active && !s.pending && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => send({ ...key, op: "check" })}
                  >
                    Consultar agora
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => send({ ...key, op: "toggle" })}
                >
                  {s.active ? "Revogar acesso" : "Liberar acesso"}
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    warn("");
                    edit(s);
                  }}
                >
                  {s.pending ? "Revisar alterações" : "Editar fonte"}
                </Button>
              </div>
            </div>
          </article>
        );
      })}
      {editor !== undefined && (
        <Editor
          team={team}
          source={editor}
          close={() => {
            warn("");
            edit(undefined);
          }}
          error={error}
          busy={busy}
          send={send}
        />
      )}
    </section>
  );
}
function Editor({
  team,
  source: s,
  close,
  error,
  busy,
  send,
}: {
  team: Team;
  source: Source | null;
  close: () => void;
  error: string;
  busy: boolean;
  send: (d: Command) => Promise<void>;
}) {
  const [connecting, connect] = useState(false);
  const [d, set] = useState<Fields>({
    connector: s?.connector,
    name: s?.name ?? "",
    body: s?.pending ?? s?.body ?? "",
    url: s?.url ?? "",
    scope: s?.scope ?? "company",
    target: s?.target ?? "",
    frequency: s?.frequency ?? 0,
  });
  const [draft, preview] = useState<SourceDraft>(),
    [reading, read] = useState(false),
    [issue, notify] = useState(""),
    [file, isFile] = useState(false);
  const departments = Array.from(
    new Set(
      team.agents
        .map((a) => a.policy?.department?.trim() ?? "")
        .filter(Boolean),
    ),
  ).map((name) => ({ name, id: name }));
  const targets = d.scope === "agent" ? team.agents : departments;
  const payload: Command = s
    ? { ...d, op: "save", id: s.id, revision: s.revision }
    : { ...d, op: "add" };
  async function load(v: File | string) {
    read(true);
    notify("");
    try {
      preview(await importDraft(v));
      isFile(typeof v !== "string");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Não foi possível importar.");
    } finally {
      read(false);
    }
  }
  const disabled = reading || busy;
  const invalid =
    d.scope !== "company" && !targets.some((a) => a.id === d.target);
  return (
    <CrmDialog
      title={s ? "Revisar fonte" : "Nova fonte"}
      icon={FileText}
      busy={disabled}
      wide
      onClose={close}
      footer={
        <>
          {s && (
            <Button
              disabled={disabled}
              variant="ghost"
              onClick={async () => {
                if ((await askCrm({title:"Excluir fonte?", message:"Excluir a fonte e o histórico?", confirmLabel:"Excluir fonte", tone:"danger"})))
                  void send({ op: "delete", id: s.id, revision: s.revision });
              }}
            >
              Excluir
            </Button>
          )}
          <Button disabled={disabled} variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button
            disabled={
              disabled ||
              connecting ||
              invalid ||
              !command.safeParse(payload).success
            }
            onClick={() => send(payload)}
          >
            {s && !s.active ? "Salvar sem liberar" : "Publicar fonte"}
          </Button>
        </>
      }
    >
      <fieldset disabled={disabled} className="grid min-w-0 gap-3 text-sm">
        <Field label="Nome da fonte">
          <input
            className={field}
            maxLength={160}
            value={d.name}
            onChange={(e) => set({ ...d, name: e.target.value })}
          />
        </Field>
        <div className={grid}>
          <Select
            label="Acesso"
            options={options(scopes)}
            value={d.scope}
            set={(scope) =>
              set({ ...d, scope: scope as Fields["scope"], target: "" })
            }
          />
          {d.scope !== "company" && (
            <Select
              label={scopes[d.scope]}
              value={d.target}
              blank="Selecione"
              options={targets}
              set={(target) => set({ ...d, target })}
            />
          )}
        </div>
        {invalid && (
          <p className={muted}>
            Selecione um destino da equipe publicada. Cadastre departamentos nas
            configurações dos agentes.
          </p>
        )}
        {connecting ? (
          <ConnectorSource
            cancel={() => connect(false)}
            apply={(connector, receipt, body) => {
              set({
                ...d,
                name: d.name || connectors[connector],
                receipt,
                connector,
                body,
                url: "",
              });
              notify("");
              connect(false);
            }}
          />
        ) : (
          <div className={row}>
            {d.connector && (
              <strong>
                {connectors[d.connector]} ·{" "}
                {d.receipt ? "Prévia recebida" : "Conectada"}
              </strong>
            )}
            <Button size="sm" variant="outline" onClick={() => connect(true)}>
              {d.connector ? "Substituir conexão" : "Conectar fonte externa"}
            </Button>
            {d.connector && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  set({
                    ...d,
                    connector: undefined,
                    receipt: undefined,
                    frequency: 0,
                  })
                }
              >
                Manter só o texto
              </Button>
            )}
          </div>
        )}
        {!connecting && !d.connector && (
          <>
            <Field label="Importar arquivo · PDF, DOCX ou TXT">
              <input
                type="file"
                className={field}
                accept=".pdf,.docx,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void load(f);
                }}
              />
            </Field>
            <Field label="Página HTTPS pública, sem parâmetros (opcional)">
              <input
                type="url"
                value={d.url}
                placeholder="https://exemplo.com/ajuda"
                className={field}
                maxLength={160}
                onChange={(e) =>
                  set({
                    ...d,
                    url: e.target.value,
                    frequency: e.target.value ? d.frequency : 0,
                  })
                }
              />
            </Field>
          </>
        )}
        {!connecting && (d.url || d.connector) && (
          <>
            <div className={row}>
              <Select
                label="Consulta automática"
                options={options(schedules)}
                value={String(d.frequency)}
                set={(v) =>
                  set({ ...d, frequency: Number(v) as Fields["frequency"] })
                }
              />
              {d.url && (
                <Button variant="outline" onClick={() => load(d.url)}>
                  Importar página
                </Button>
              )}
            </div>
            <p className={muted}>
              A consulta mantém a versão publicada até sua aprovação. Pausar
              interrompe as consultas e preserva o acesso.
            </p>
          </>
        )}
        {s && s.body !== d.body && (
          <div className="space-y-2">
            <strong>Alterações em relação à versão publicada</strong>
            <div className={grid}>
              {diffText(s.body, d.body).map((v, i) => (
                <div key={i} className="min-w-0 rounded-lg bg-subtle p-3">
                  <strong>{i ? "Proposta" : "Publicada"}</strong>
                  <p className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap break-words text-xs">
                    {v.before}
                    <mark
                      className={
                        i
                          ? "bg-green-100 text-green-950"
                          : "bg-red-100 text-red-950"
                      }
                    >
                      {v.diff || "∅"}
                    </mark>
                    {v.after}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
        {s?.pending && (
          <Button
            variant="outline"
            onClick={() =>
              send({ op: "reject", id: s.id, revision: s.revision })
            }
          >
            Rejeitar atualização
          </Button>
        )}
        <Field label="Conteúdo revisado">
          <textarea
            rows={7}
            className={field}
            maxLength={30000}
            value={d.body}
            onChange={(e) => set({ ...d, body: e.target.value })}
          />
        </Field>
        <p className={muted}>
          {d.body.length} de 30.000 caracteres · A publicação da fonte independe
          do rascunho da equipe.
        </p>
        {(issue || error) && <p role="alert">{issue || error}</p>}
      </fieldset>
      {draft && (
        <SourcePreview
          source={draft}
          onCancel={() => preview(undefined)}
          onApply={(doc) => {
            set({
              ...d,
              ...doc,
              name: d.name || doc.name,
              ...(file ? { url: "", frequency: 0 } : {}),
            });
            preview(undefined);
          }}
        />
      )}
    </CrmDialog>
  );
}
