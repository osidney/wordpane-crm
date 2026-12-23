"use client";
import c from "./social-scope.module.css";
import { SocialIcon } from "./social-scope";
import { askCrm } from "@/components/ui/ask-crm";
import { useState, useEffect, useRef } from "react";
import {
  PencilLine,
  Trash2,
  UsersRound,
  Clock3,
  ShieldCheck,
  Link2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Entry } from "@/server/marketing/social-actions";
import type { Destination } from "@/server/marketing/social-api";
import { socialRoles, validSlots } from "@/lib/social-workflow";
import {
  governance,
  manageSocial,
  socialSwitch,
} from "@/server/marketing/social-governance";
const panel =
  "grid min-w-0 content-start gap-3 rounded-2xl border bg-card p-4 text-sm [overflow-wrap:anywhere]";
const field =
  "mt-1 block w-full min-w-0 max-w-full rounded-xl border bg-bg px-3 py-2 text-sm";
const row = "flex flex-wrap items-center justify-between gap-2";
function Heading({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <h3 className="flex items-center gap-2 font-semibold">
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-text">
        <Icon size={17} />
      </span>
      {text}
    </h3>
  );
}
export function SocialSwitch({
  initial,
  onChange,
}: {
  initial: boolean;
  onChange: (b: boolean) => void;
}) {
  const [busy, set] = useState(false),
    [notice, say] = useState("");
  return (
    <div className={row + " rounded-xl border bg-card p-3 text-sm"}>
      <div>
        <strong>
          {initial ? "Publicação externa habilitada" : "Somente planejamento"}
        </strong>
        <p className="text-xs text-text-2" role="status">
          {notice || "A ativação por si só não envia publicações."}
        </p>
      </div>
      <Button
        variant="outline"
        disabled={busy}
        onClick={async () => {
          if (
            !(await askCrm({
              title: "Publicação externa",
              message: initial
                ? "Bloquear novos envios e cancelar a fila automática ainda não iniciada? Agendamentos já enviados à Zernio precisam ser cancelados separadamente."
                : "Permitir publicações reais nesta empresa mediante aprovação ou automação configurada? A rede poderá cobrar pelo uso.",
              confirmLabel: initial
                ? "Bloquear envios"
                : "Permitir publicações",
              tone: initial ? "warning" : "success",
            }))
          )
            return;
          set(true);
          try {
            if (await socialSwitch(!initial, true)) {
              onChange(!initial);
              say("");
            } else
              say(
                "Confira a permissão do proprietário e o bloqueio de envio no servidor.",
              );
          } catch {
            say("Não foi possível alterar a permissão.");
          } finally {
            set(false);
          }
        }}
      >
        {initial ? "Bloquear novos envios" : "Habilitar publicações"}
      </Button>
    </div>
  );
}
const states: Record<string, string> = {
  draft: "Rascunho",
  working: "Criando conteúdo",
  review: "Revisar na biblioteca",
  waiting: "Na fila",
  expired: "Prazo vencido",
  blocked: "Bloqueada",
  sent: "Enviada à Zernio",
  cancelled: "Cancelada",
  client_review: "Em análise",
  client_changes: "Ajustes solicitados",
  client_approved: "Aprovada",
  scheduled: "Agendada",
  published: "Publicada",
  failed: "Falha",
  partial: "Publicação parcial",
};
export function useAgendaFocus<T extends HTMLElement>(id?: string) {
  const ref = useRef<T>(null);
  const focused = useRef("");
  useEffect(() => {
    const target = ref.current;
    if (!target || !id || focused.current === id) return;
    focused.current = id;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center" });
  });
  return ref;
}

export function SocialGovernance({
  editorial,
  selectedProfile,
  jobId,
  openPost,
  libraryBusy,
  connection,
  entries,
  onRefresh,
  accounts,
}: {
  editorial: boolean;
  selectedProfile?: string;
  jobId?: string;
  libraryBusy: boolean;
  openPost: (id: string) => void;
  connection: string;
  entries: Entry[];
  onRefresh: () => void;
  accounts: Destination[];
}) {
  const focus = useAgendaFocus<HTMLDivElement>(jobId);
  const [expanded, expand] = useState(false);
  const [data, set] = useState<Awaited<ReturnType<typeof governance>>>(),
    [busy, wait] = useState(false),
    [message, say] = useState(""),
    [query, search] = useState(""),
    [contact, choose] = useState(""),
    [id, pick] = useState(""),
    [link, url] = useState(""),
    [brief, write] = useState(""),
    [selected, select] = useState<string[]>(
      selectedProfile ? [selectedProfile] : [],
    ),
    [image, draw] = useState(false),
    [auto, toggle] = useState(false),
    [when, schedule] = useState(""),
    [number, count] = useState(1),
    [interval, space] = useState(2);
  type Job = Awaited<ReturnType<typeof governance>>["jobs"][number];
  const form = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState<Job>();
  const previous = useRef<{
    brief: string;
    selected: string[];
    image: boolean;
    auto: boolean;
    when: string;
    number: number;
    interval: number;
  }>(null);
  function startEdit(job: Job) {
    expand(true);
    previous.current = { brief, selected, image, auto, when, number, interval };
    setEditing(job);
    write(job.brief);
    draw(job.image);
    toggle(job.mode === "automatic");
    count(1);
    select(
      job.accounts.filter((id) =>
        accounts.some(
          (a) =>
            a.id === id &&
            !["tiktok", "youtube", "pinterest"].includes(a.platform),
        ),
      ),
    );
    const date = new Date(job.scheduled);
    schedule(
      new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16),
    );
    say("");
    requestAnimationFrame(() => {
      form.current?.scrollIntoView({ block: "center" });
      form.current?.querySelector("textarea")?.focus({ preventScroll: true });
    });
  }
  function endEdit() {
    const prev = previous.current;
    if (prev) {
      write(prev.brief);
      select(prev.selected);
      draw(prev.image);
      toggle(prev.auto);
      schedule(prev.when);
      count(prev.number);
      space(prev.interval);
    }
    previous.current = null;
    setEditing(undefined);
  }
  const [dismissed, dismiss] = useState("");
  const [feedback, report] = useState("");
  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () =>
        governance(connection, query, jobId)
          .then((v) => {
            if (live) set(v);
          })
          .catch(() => {
            if (live) say("Não foi possível acessar o painel.");
          }),
      250,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [connection, query, jobId]);
  async function run(op?: Parameters<typeof manageSocial>[1]) {
    wait(true);
    say("");
    try {
      report("");
      if (op) {
        const result = await manageSocial(connection, op);
        say(result);
        if (
          op.kind === "editJob" ||
          op.kind === "removeJob" ||
          op.kind === "cancel"
        )
          report(result);
        if (
          op.kind === "editJob" &&
          ["Pauta atualizada.", "Pauta reprogramada."].includes(result)
        )
          endEdit();
        if (
          (result === "Item excluído da fila editorial." ||
            result === "Pauta reprogramada.") &&
          "id" in op
        )
          dismiss(op.id);
      }
      set(await governance(connection, query, jobId));
      onRefresh();
    } catch {
      report("Atualize a página para conferir o resultado.");
      say("Atualize a página para conferir o resultado.");
    } finally {
      wait(false);
    }
  }
  const jobs = data?.jobs.filter(
    (j) => !selectedProfile || j.accounts.includes(selectedProfile),
  );
  const reviews =
    data?.reviews.filter(
      (r) => !selectedProfile || entries.some((e) => e.id === r.id),
    ) ?? [];
  const board = [
    ["client_review", "Aguardando cliente"],
    ["client_changes", "Ajustes solicitados"],
    ["client_approved", "Aprovado"],
  ] as const;
  const draft = entries.find(
    (e) => e.id === id && ["draft", "client_changes"].includes(e.state),
  );
  const dates =
    when && number >= 1 && number <= 12 && Number.isInteger(number)
      ? Array.from({ length: number }, (_, i) => {
          const d = new Date(when);
          d.setDate(d.getDate() + interval * i);
          return d.toISOString();
        })
      : [];
  return (
    <div className="grid min-w-0 gap-4">
      <div className={row}>
        <p role="status" className="text-sm font-semibold">
          {message}
        </p>
        <div className={c.row}>
          <Button
            disabled={busy || !!editing}
            onClick={() => expand(!expanded)}
          >
            {expanded
              ? "Fechar formulário"
              : editorial
                ? "Nova pauta"
                : "Solicitar aprovação"}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => run()}>
            Atualizar fila
          </Button>
        </div>
      </div>
      <div className={editorial ? c.team : "grid min-w-0 items-start gap-4"}>
        {!editorial && (
          <>
            <div hidden={!expanded}>
              <section className={panel + " mx-auto w-full max-w-2xl"}>
                <Heading text="Aprovação no portal" icon={ShieldCheck} />
                <label>
                  Rascunho
                  <select
                    className={field}
                    value={draft?.id || ""}
                    onChange={(e) => pick(e.target.value)}
                  >
                    <option value="">Selecione uma publicação</option>
                    {entries
                      .filter((e) =>
                        ["draft", "client_changes"].includes(e.state),
                      )
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.document.caption.slice(0, 65)} · {e.id.slice(-5)}
                        </option>
                      ))}
                  </select>
                </label>
                {draft && (
                  <p className="max-h-40 overflow-auto rounded-lg border p-3 whitespace-pre-wrap">
                    {draft.document.caption}
                  </p>
                )}
                {draft?.state === "draft" && (
                  <details>
                    <summary className="cursor-pointer font-semibold">
                      <Link2 className="mr-1 inline" size={16} />
                      Adicionar link rastreável
                    </summary>
                    <input
                      className={field}
                      aria-label="Página de destino"
                      placeholder="https://..."
                      type="url"
                      value={link}
                      onChange={(e) => url(e.target.value)}
                    />
                    <p className="my-2 text-xs">
                      Escolha uma página que capture UTMs, como um formulário do
                      CRM.
                    </p>
                    <Button
                      variant="outline"
                      disabled={busy || !link}
                      onClick={() => run({ kind: "track", id, url: link })}
                    >
                      Incluir na legenda
                    </Button>
                  </details>
                )}
                <label>
                  Buscar cliente com portal
                  <input
                    className={field}
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      choose("");
                    }}
                    maxLength={100}
                  />
                </label>
                <label>
                  Cliente
                  <select
                    className={field}
                    value={contact}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">Escolher cadastro</option>
                    {data?.contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.id.slice(-5)}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-xs text-text-2">
                  Somente gestores do cadastro selecionado podem revisar. A
                  publicação final continua com sua equipe.
                </p>
                <Button
                  disabled={busy || !draft || !contact}
                  onClick={async () => {
                    if (
                      await askCrm({
                        title: "Liberar para revisão?",
                        message:
                          "Disponibilizar o conteúdo no portal de " +
                          data?.contacts.find((c) => c.id === contact)?.name +
                          "?",
                        confirmLabel: "Disponibilizar",
                        tone: "success",
                      })
                    )
                      void run({ kind: "request", id, contact });
                  }}
                >
                  Disponibilizar no portal
                </Button>
              </section>
            </div>
            <div className={c.board}>
              {board.map(([state, title]) => {
                const list = reviews.filter((r) => r.state === state);
                return (
                  <section
                    key={state}
                    className={"grid min-w-0 gap-3 content-start"}
                  >
                    <div className={row}>
                      <strong>{title}</strong>
                      <span className={c.dot}>{list.length}</span>
                    </div>
                    {!list.length && (
                      <div className={c.box}>
                        <small>
                          {data
                            ? "Nenhuma publicação nesta etapa."
                            : "Carregando…"}
                        </small>
                      </div>
                    )}
                    {list.map((r) => {
                      const doc = entries.find((e) => e.id === r.id)?.document;
                      return (
                        <div className={c.box} key={r.id}>
                          {doc?.type === "image" && doc.media && (
                            <img
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              src={doc.media}
                              alt=""
                              className={c.cover}
                              onError={(e) => (e.currentTarget.hidden = true)}
                            />
                          )}
                          <strong className="line-clamp-3">
                            {r.caption || "Publicação sem legenda"}
                          </strong>
                          <div className={c.row}>
                            {doc?.accounts.map((id) => {
                              const a = accounts.find((a) => a.id === id);
                              return a ? (
                                <span key={id} className={c.row}>
                                  <SocialIcon network={a.platform} />
                                  {a.name}
                                </span>
                              ) : null;
                            })}
                          </div>
                          <div className="grid gap-2 rounded-xl bg-subtle p-3">
                            <b>{r.name}</b>
                            {r.note && <p>{r.note}</p>}
                          </div>
                          <Button
                            disabled={libraryBusy || busy}
                            variant={
                              state === "client_approved"
                                ? "default"
                                : "outline"
                            }
                            onClick={() => openPost(r.id)}
                          >
                            {state === "client_changes"
                              ? "Revisar conteúdo"
                              : state === "client_approved"
                                ? "Revisar e publicar"
                                : "Ver solicitação"}
                          </Button>
                          {r.state.startsWith("client_") && (
                            <Button
                              variant="outline"
                              disabled={busy}
                              onClick={async () => {
                                if (
                                  await askCrm({
                                    title: "Retirar do portal?",
                                    message:
                                      "Retirar do portal e invalidar qualquer aprovação anterior?",
                                    confirmLabel: "Retirar do portal",
                                    tone: "warning",
                                  })
                                )
                                  void run({ kind: "withdraw", id: r.id });
                              }}
                            >
                              Retirar do portal
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </div>
            {reviews.some((r) => !r.state.startsWith("client_")) && (
              <details className={panel}>
                <summary>Histórico de aprovações</summary>
                {reviews
                  .filter((r) => !r.state.startsWith("client_"))
                  .map((r) => (
                    <div key={r.id}>
                      <b>
                        {r.name} · {states[r.state] || r.state}
                      </b>
                      <p>{r.caption}</p>
                      {r.note && <p>{r.note}</p>}
                    </div>
                  ))}
              </details>
            )}
          </>
        )}
        {editorial && (
          <aside className="grid gap-4">
            <div className={c.hero}>
              <small style={{ color: "white" }}>Equipe editorial</small>
              <h2>{auto ? "Modo automático" : "Modo supervisionado"}</h2>
              <span>
                {auto
                  ? "Revise os destinos antes de programar."
                  : "A IA prepara os rascunhos. Sua equipe revisa e decide quando publicar."}
              </span>
            </div>
            <div hidden={!expanded && !editing}>
              <section className={panel} ref={form}>
                <Heading
                  icon={UsersRound}
                  text={editing ? "Editar pauta" : "Equipe editorial"}
                />
                {editing && (
                  <p className="rounded-xl bg-muted p-3">
                    {editing.status === "waiting"
                      ? "A alteração vale apenas para esta publicação."
                      : "Ao salvar, uma nova geração será programada para esta pauta."}{" "}
                    Confira as contas e o horário antes de confirmar.
                  </p>
                )}
                <details>
                  <summary className="cursor-pointer font-semibold">
                    Como a equipe trabalha
                  </summary>
                  {socialRoles.map(([name, role, task]) => (
                    <p key={name} className="mt-2">
                      <strong>
                        {name} · {role}
                      </strong>{" "}
                      — {task}
                    </p>
                  ))}
                </details>
                <label>
                  Autonomia
                  <select
                    className={field}
                    value={auto ? "auto" : "review"}
                    onChange={(e) => toggle(e.target.value === "auto")}
                  >
                    <option value="review">
                      Supervisionada · criar rascunhos
                    </option>
                    <option value="auto" disabled={!data?.canPublish}>
                      Automática · criar e agendar
                    </option>
                  </select>
                </label>
                <p className="text-xs text-text-2">
                  {auto
                    ? "A IA criará e enviará cada post à Zernio 30 minutos antes do horário escolhido, sem nova revisão."
                    : "A IA cria rascunhos para revisão na biblioteca. Para trabalhar de forma assistida, use Criar conteúdo."}
                </p>
                <label>
                  Objetivo e orientações
                  <textarea
                    className={field}
                    rows={3}
                    maxLength={1400}
                    value={brief}
                    onChange={(e) => write(e.target.value)}
                    placeholder="Divulgar nossos serviços com dicas práticas…"
                  />
                </label>
                <fieldset className="grid gap-2">
                  <legend className="mb-2">Contas de destino</legend>
                  {editing?.accounts.some(
                    (id) => !accounts.some((a) => a.id === id),
                  ) && (
                    <p role="status">
                      Uma conta anterior não está disponível. Confira os
                      destinos antes de salvar.
                    </p>
                  )}
                  {accounts
                    .filter(
                      (a) =>
                        !["tiktok", "youtube", "pinterest"].includes(
                          a.platform,
                        ),
                    )
                    .map((a) => (
                      <label key={a.id} className="flex items-center gap-2">
                        <input
                          className="size-4 shrink-0"
                          type="checkbox"
                          checked={selected.includes(a.id)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? [...selected, a.id]
                                : selected.filter((x) => x !== a.id),
                            )
                          }
                        />
                        {a.name} · {a.platform}
                      </label>
                    ))}
                </fieldset>
                <label className="flex items-center gap-2">
                  <input
                    className="size-4 shrink-0"
                    type="checkbox"
                    checked={image}
                    onChange={(e) => draw(e.target.checked)}
                  />
                  Gerar arte para cada publicação
                </label>
                <label className="min-w-0">
                  {editing
                    ? "Publicação · horário local"
                    : "Primeira publicação · horário local"}
                  <input
                    type="datetime-local"
                    className={field}
                    value={when}
                    onChange={(e) => schedule(e.target.value)}
                  />
                </label>
                {!editing && (
                  <div className="grid grid-cols-2 gap-3">
                    <label>
                      Posts (1 a 12)
                      <input
                        className={field}
                        value={number}
                        type="number"
                        min={1}
                        max={12}
                        onChange={(e) => count(Number(e.target.value))}
                      />
                    </label>
                    <label>
                      Intervalo
                      <select
                        className={field}
                        value={interval}
                        onChange={(e) => space(Number(e.target.value))}
                      >
                        {[1, 2, 3, 7].map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? "dia" : "dias"}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
                <p className="text-xs">
                  Agende com 30 minutos a 90 dias de antecedência. Até 24
                  gerações na fila ou iniciadas nas últimas 24 horas.
                </p>
                <Button
                  disabled={
                    busy ||
                    (auto && !data?.canPublish) ||
                    !selected.length ||
                    brief.trim().length < 12 ||
                    !validSlots(dates)
                  }
                  onClick={async () => {
                    if (
                      await askCrm({
                        title: "Preparar pauta?",
                        message:
                          (data?.sim
                            ? "Simulação local. "
                            : "Pode haver custo de IA. ") +
                          (auto
                            ? "Autorizar envio sem nova revisão"
                            : "Gerar rascunhos") +
                          " para " +
                          selected.length +
                          " conta(s) com " +
                          (image ? "arte" : "texto") +
                          "?\n" +
                          dates
                            .map((d) => new Date(d).toLocaleString("pt-BR"))
                            .join("\n"),
                        confirmLabel: auto
                          ? "Autorizar envio"
                          : "Gerar rascunhos",
                        tone: "success",
                      })
                    )
                      void run({
                        ...(editing
                          ? {
                              kind: "editJob" as const,
                              id: editing.id,
                              revision: editing.revision,
                            }
                          : { kind: "plan" as const }),
                        plan: {
                          brief,
                          accounts: selected,
                          dates,
                          mode: auto ? "automatic" : "supervised",
                          image,
                          confirmed: true,
                        },
                      });
                  }}
                >
                  {editing
                    ? editing.status === "waiting"
                      ? "Salvar alterações"
                      : "Reprogramar pauta"
                    : auto
                      ? "Autorizar automação"
                      : "Preparar pauta"}
                </Button>
                {editing && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      endEdit();
                      report("");
                    }}
                  >
                    Cancelar edição
                  </Button>
                )}
                {editing && feedback && <p role="status">{feedback}</p>}
              </section>
            </div>
            <div className={c.box}>
              <h3>Agentes da equipe</h3>
              {socialRoles.map(([name, role, task]) => (
                <details key={name}>
                  <summary className="cursor-pointer">
                    <strong>{name}</strong> · {role}
                  </summary>
                  <small>{task}</small>
                </details>
              ))}
            </div>
          </aside>
        )}
        <section hidden={!editorial} className={editorial ? panel : "hidden"}>
          <Heading icon={Clock3} text="Fila editorial" />
          {feedback && !editing && (
            <p role="status" className="text-sm font-medium">
              {feedback}
            </p>
          )}
          {jobId &&
            dismissed !== jobId &&
            data &&
            !data.jobs.some((job) => job.id === jobId) && (
              <p role="status">Pauta indisponível nesta conexão.</p>
            )}
          {data && !jobs?.length && (!jobId || dismissed === jobId) && (
            <p>Nenhuma geração programada.</p>
          )}
          <div className="max-h-[70vh] overflow-auto">
            {jobs?.map((j) => (
              <div
                className={row + " border-t py-3"}
                key={j.id}
                ref={j.id === jobId ? focus : undefined}
                tabIndex={j.id === jobId ? -1 : undefined}
                style={
                  j.id === jobId
                    ? {
                        outline: "2px solid var(--accent-text)",
                        outlineOffset: "-2px",
                        borderRadius: 12,
                        paddingInline: 12,
                      }
                    : undefined
                }
              >
                <div className="min-w-0 flex-1 basis-64">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>
                      {new Date(j.postSchedule || j.scheduled).toLocaleString(
                        "pt-BR",
                        { dateStyle: "short", timeStyle: "short" },
                      )}
                    </strong>
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
                      {j.postState
                        ? states[j.postState] || "Na biblioteca"
                        : j.status === "review"
                          ? "Revisar pauta"
                          : states[j.status] || j.status}
                    </span>
                  </div>
                  <div className={c.row}>
                    {j.accounts.map((id) => {
                      const a = accounts.find((a) => a.id === id);
                      return a ? (
                        <small key={id} className={c.row}>
                          <SocialIcon network={a.platform} />
                          {a.name}
                        </small>
                      ) : null;
                    })}
                  </div>
                  <p className="mt-1 line-clamp-2 text-text-2" title={j.brief}>
                    {j.mode === "automatic" ? "Automática" : "Supervisionada"} ·{" "}
                    {j.brief}
                  </p>
                </div>
                {j.status === "working" ? (
                  <span className="text-xs text-text-2">
                    Aguarde o fim da geração
                  </span>
                ) : (
                  <div className="ml-auto flex flex-wrap justify-end gap-2">
                    {j.postId && j.postState ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || libraryBusy || !!editing}
                        onClick={() => openPost(j.postId!)}
                      >
                        <PencilLine size={14} />
                        {["draft", "client_changes"].includes(j.postState)
                          ? "Editar rascunho"
                          : "Ver publicação"}
                      </Button>
                    ) : (
                      !j.postId &&
                      [
                        "waiting",
                        "review",
                        "blocked",
                        "expired",
                        "cancelled",
                      ].includes(j.status) && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy || !!editing}
                          onClick={() => {
                            report("");
                            startEdit(j);
                          }}
                        >
                          <PencilLine size={14} />
                          Editar
                        </Button>
                      )
                    )}
                    {j.status === "waiting" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !!editing}
                        onClick={() => run({ kind: "cancel", id: j.id })}
                      >
                        Cancelar geração
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-destructive"
                      disabled={busy || !!editing}
                      onClick={async () => {
                        if (
                          await askCrm({
                            title: "Excluir pauta?",
                            message:
                              "Excluir esta pauta da fila editorial?\n" +
                              j.brief.slice(0, 120) +
                              "\n" +
                              (j.status === "waiting"
                                ? "A geração pendente será cancelada."
                                : "Os rascunhos e publicações da biblioteca serão mantidos. Agendamentos externos não serão cancelados."),
                            confirmLabel: "Excluir pauta",
                            tone: "danger",
                          })
                        )
                          void run({
                            kind: "removeJob",
                            id: j.id,
                            revision: j.revision,
                          });
                      }}
                    >
                      <Trash2 size={14} />
                      Excluir
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
