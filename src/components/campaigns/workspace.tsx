"use client";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  CheckCheck,
  ChevronRight,
  Copy,
  FileText,
  Layers3,
  Megaphone,
  MessageCircle,
  Plus,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { UazapiInteractive } from "@/components/inbox/uazapi-interactive";
import { emptySegment } from "@/lib/wa-campaign";
import { Editor, FilterFields } from "./editor";
import { request, labels, type Overview, type CampaignRow } from "./types";
import "./workspace.css";
type Result = {
  name: string;
  phone: string;
  step: number;
  state: string;
  detail: string | null;
  replied: string | null;
  conversation_id: string | null;
  receipt: string | null;
};
function Report({ row, back }: { row: CampaignRow; back: () => void }) {
  const [page, P] = useState(0),
    [result, R] = useState<{ rows: Result[]; more: boolean } | null>(null),
    [error, E] = useState(""),
    [v, V] = useState(0);
  useEffect(() => {
    let active = true;
    R(null);
    E("");
    request<{ rows: Result[]; more: boolean }>(
      "?id=" + row.id + "&page=" + page,
    )
      .then((d) => active && R(d))
      .catch((e) => active && E(e.message));
    return () => {
      active = false;
    };
  }, [row.id, page, v]);
  return (
    <section className="campaign-panel">
      <div className="campaign-heading">
        <div>
          <small>Resultados por destinatário</small>
          <h2>{row.name}</h2>
        </div>
        <div className="flex gap-2">
          <CreateLinkedTask kind="campaign" id={row.id} title={"Acompanhar campanha " + row.name} />
            <Button variant="outline" onClick={() => V(v + 1)}>
            Atualizar
          </Button>
          <Button variant="ghost" onClick={back}>
            Voltar
          </Button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p>Consultando envios…</p>}
      {result?.rows.map((r) => (
        <article className="campaign-report" key={r.phone + r.step}>
          <div>
            <strong>{r.name}</strong>
            <small>
              {r.phone} · {r.step === 1 ? "Primeira mensagem" : "Retorno"}
            </small>
          </div>
          <div>
            <span className="campaign-pill">
              {r.replied
                ? "Respondeu"
                : labels[r.receipt || r.state] || labels[r.state] || r.state}
            </span>
            {r.detail && <small>{r.detail}</small>}
          </div>
          {r.conversation_id && (
            <Link
              className="text-brand-text"
              href={
                "/inbox?conversation=" + encodeURIComponent(r.conversation_id)
              }
            >
              Abrir conversa
            </Link>
          )}
        </article>
      ))}
      {result && !result.rows.length && (
        <p>A campanha ainda não tem destinatários programados.</p>
      )}
      <div className="flex gap-2">
        {page > 0 && (
          <Button variant="outline" onClick={() => P(page - 1)}>
            Anterior
          </Button>
        )}
        {result?.more && (
          <Button variant="outline" onClick={() => P(page + 1)}>
            Próxima página
          </Button>
        )}
      </div>
    </section>
  );
}
export function CampaignWorkspace({ initialId }: { initialId?: string }) {
  const opened = useRef(false);
  const [data, D] = useState<Overview | null>(null),
    [version, V] = useState(0),
    [tab, T] = useState("Campanhas"),
    [editing, E] = useState<CampaignRow | null | undefined>(),
    [report, R] = useState<CampaignRow | null>(null),
    [err, N] = useState(""),
    [busy, B] = useState(false),
    [filter, F] = useState("all");
  const [segment, S] = useState(emptySegment),
    [name, Name] = useState(""),
    [phone, Phone] = useState(""),
    [permission, Perm] = useState("allow"),
    [source, Source] = useState("");
  const refresh = () => V((v) => v + 1);
  useEffect(() => {
    let alive = true;
    request<Overview>()
      .then((d) => {
        if (!alive) return;
        D(d);
        if (initialId && !opened.current) {
          opened.current = true;
          const row = d.campaigns.find((c) => c.id === initialId);
          if (!row) N("Esta campanha está indisponível.");
          else if (row.state === "draft") E(row);
          else R(row);
        }
      })
      .catch((e) => alive && N(e.message));
    return () => {
      alive = false;
    };
  }, [version, initialId]);
  const run = async (fn: () => Promise<void>) => {
    B(true);
    N("");
    try {
      await fn();
      refresh();
    } catch (e) {
      N(e instanceof Error ? e.message : "Falha na operação.");
    } finally {
      B(false);
    }
  };
  const cs = data?.campaigns || [];
  return (
    <main className="campaign-page">
      <div className="campaign-wrap">
        <header className="campaign-heading">
          <div>
            <h1>Campanhas</h1>
            <p>Mensagens de WhatsApp da equipe</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              aria-label="Atualizar campanhas"
              variant="outline"
              onClick={refresh}
            >
              <RefreshCw size={15} />
            </Button>
            <Button
              onClick={() => {
                T("Campanhas");
                E(null);
                R(null);
                N("");
              }}
            >
              <Plus size={16} />
              Nova campanha
            </Button>
          </div>
        </header>
        {err && (
          <p role="status" className="campaign-review">
            {err}
          </p>
        )}
        {!data ? (
          <p>Carregando campanhas…</p>
        ) : (
          <>
            <div className="campaign-metrics">
              {[
                {
                  label: "Mensagens enviadas",
                  n: cs.reduce((a, c) => a + c.sent, 0),
                  icon: CheckCheck,
                },
                {
                  label: "Campanhas programadas",
                  n: cs.filter((c) => c.state === "scheduled").length,
                  icon: CalendarClock,
                },
                {
                  label: "Respostas por campanha",
                  n: cs.reduce((a, c) => a + c.replies, 0),
                  icon: MessageCircle,
                },
                {
                  label: "Rascunhos",
                  n: cs.filter((c) => c.state === "draft").length,
                  icon: FileText,
                },
              ].map(({ label, n, icon: Icon }) => (
                <section key={label}>
                  <span>
                    <Icon size={17} />
                    {label}
                  </span>
                  <strong>{n}</strong>
                </section>
              ))}
            </div>
            <nav className="campaign-tabs" aria-label="Áreas de campanhas">
              {["Campanhas", "Públicos", "Modelos", "Resultados"].map((t) => (
                <button
                  key={t}
                  aria-pressed={t === tab}
                  onClick={() => {
                    T(t);
                    E(undefined);
                    R(null);
                    N("");
                  }}
                >
                  {t}
                </button>
              ))}
            </nav>
            {tab === "Campanhas" &&
              (editing !== undefined ? (
                <Editor
                  key={editing?.id || "new"}
                  data={data}
                  row={editing}
                  refresh={refresh}
                  close={() => E(undefined)}
                />
              ) : report ? (
                <Report row={report} back={() => R(null)} />
              ) : (
                <section className="campaign-panel">
                  <div className="campaign-heading">
                    <h2>Suas campanhas</h2>
                    <select
                      aria-label="Filtrar por situação"
                      value={filter}
                      onChange={(e) => F(e.target.value)}
                    >
                      <option value="all">Todas as situações</option>
                      {["draft", "scheduled", "paused", "completed"].map(
                        (k) => (
                          <option key={k} value={k}>
                            {labels[k]}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  {!cs.some((c) => filter === "all" || c.state === filter) && (
                    <div className="campaign-empty">
                      <Megaphone size={26} />
                      <h3>
                        {cs.length
                          ? "Nenhuma campanha nessa situação"
                          : "Crie sua primeira campanha"}
                      </h3>
                      <p>
                        Selecione a conexão, escolha o público e revise a
                        mensagem antes de enviar.
                      </p>
                    </div>
                  )}
                  {cs
                    .filter((c) => filter === "all" || c.state === filter)
                    .map((c) => (
                      <article key={c.id} className="campaign-row">
                        <div>
                          <h3>{c.name}</h3>
                          <small>
                            {data.connections.find(
                              (n) => n.id === c.spec.sender,
                            )?.name || c.spec.sender}{" "}
                            ·{" "}
                            {c.due
                              ? new Date(c.due).toLocaleString("pt-BR")
                              : "Sem agendamento"}
                          </small>
                        </div>
                        <span className="campaign-pill">{labels[c.state]}</span>
                        <div>
                          <strong>{c.sent} envios</strong>
                          <small>{c.total} destinatários</small>
                          {c.spec.cadence && <small>{c.spec.cadence.batchSize} por lote · pausa de {c.spec.cadence.pauseMinutes} min</small>}
                          {c.state==="scheduled" && c.resumeAt && new Date(c.resumeAt).getTime()>Date.now() && <small>Em intervalo até {new Date(c.resumeAt).toLocaleString("pt-BR")}</small>}
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          {c.state === "draft" ? (
                            <button onClick={() => E(c)}>Editar</button>
                          ) : (
                            <button onClick={() => R(c)}>
                              Ver resultados{" "}
                              <ChevronRight className="inline" size={14} />
                            </button>
                          )}
                          {["scheduled", "paused"].includes(c.state) && (
                            <button
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  await request("", {
                                    op:
                                      c.state === "paused" ? "resume" : "pause",
                                    id: c.id,
                                  });
                                })
                              }
                            >
                              {c.state === "paused" ? "Retomar" : "Pausar"}
                            </button>
                          )}
                          <button
                            disabled={busy}
                            aria-label={"Duplicar " + c.name}
                            title="Duplicar campanha"
                            onClick={() =>
                              void run(async () => {
                                await request("", {
                                  op: "duplicate",
                                  id: c.id,
                                });
                              })
                            }
                          >
                            <Copy size={16} />
                          </button>
                        </div>
                      </article>
                    ))}
                </section>
              ))}
            {tab === "Resultados" &&
              (report ? (
                <Report row={report} back={() => R(null)} />
              ) : (
                <section className="campaign-panel">
                  <h2>Desempenho das campanhas</h2>
                  <p>
                    Entregas e leituras aparecem quando a conexão confirma o
                    recebimento. Cada resposta é atribuída à campanha mais
                    recente da conversa nos últimos sete dias.
                  </p>
                  {!cs.some((c) => c.state !== "draft") && (
                    <p>
                      Acompanhe os resultados após programar a primeira
                      campanha.
                    </p>
                  )}
                  {cs
                    .filter((c) => c.state !== "draft")
                    .map((c) => (
                      <article key={c.id} className="campaign-report">
                        <div>
                          <h3>{c.name}</h3>
                          <small>{labels[c.state]}</small>
                        </div>
                        <div className="flex flex-wrap gap-4">
                          {[
                            ["Envios", c.sent],
                            ["Entregas", c.delivered],
                            ["Leituras", c.seen],
                            ["Respostas", c.replies],
                            ["A conferir", c.attention],
                          ].map(([label, value]) => (
                            <div key={label}>
                              <strong>{value}</strong>
                              <small>{label}</small>
                            </div>
                          ))}
                        </div>
                        <button
                          className="text-brand-text"
                          onClick={() => R(c)}
                        >
                          Ver destinatários
                        </button>
                      </article>
                    ))}
                </section>
              ))}
            {tab === "Públicos" && (
              <>
                <section className="campaign-panel">
                  <div className="campaign-heading">
                    <h2>Públicos salvos</h2>
                    <Layers3 size={19} />
                  </div>
                  {data.segments.map((f) => (
                    <button
                      className="campaign-chip"
                      key={f.id}
                      onClick={() => {
                        S(f.filters);
                        Name(f.name);
                      }}
                    >
                      {f.name}
                    </button>
                  ))}
                  <label>
                    Nome do público
                    <input
                      placeholder="Ex.: Propostas sem resposta"
                      value={name}
                      onChange={(e) => Name(e.target.value)}
                    />
                  </label>
                  <FilterFields data={data} value={segment} onChange={S} />
                  <Button
                    disabled={busy || !name.trim()}
                    onClick={() =>
                      void run(async () => {
                        await request("", {
                          op: "segment",
                          name,
                          filters: segment,
                        });
                        N("Público salvo.");
                      })
                    }
                  >
                    Salvar público
                  </Button>
                </section>
                <section className="campaign-panel">
                  <h2>Permissão de contato</h2>
                  <p>
                    Registre a origem da autorização para campanhas. O cliente
                    também pode responder SAIR pelo WhatsApp.
                  </p>
                  <div className="campaign-fields">
                    <label>
                      Telefone com DDI
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => Phone(e.target.value)}
                      />
                    </label>
                    <label>
                      Permissão
                      <select
                        value={permission}
                        onChange={(e) => Perm(e.target.value)}
                      >
                        <option value="allow">Autorizou campanhas</option>
                        <option value="deny">Descadastrado</option>
                      </select>
                    </label>
                    <label>
                      Origem da autorização ou solicitação
                      <input
                        value={source}
                        onChange={(e) => Source(e.target.value)}
                        placeholder="Ex.: formulário de ofertas de 03/12"
                      />
                    </label>
                  </div>
                  <Button
                    disabled={busy || !phone || source.trim().length < 3}
                    onClick={() =>
                      void run(async () => {
                        await request("", {
                          op: "permission",
                          phone: phone.replace(/\D/g, ""),
                          allowed: permission === "allow",
                          source,
                        });
                        N("Permissão registrada.");
                        Phone("");
                        Source("");
                      })
                    }
                  >
                    Registrar permissão
                  </Button>
                </section>
              </>
            )}
            {tab === "Modelos" && (
              <section className="campaign-panel">
                <div className="campaign-heading">
                  <h2>Modelos Uazapi</h2>
                  <UazapiInteractive libraryOnly onSent={refresh} />
                </div>
                {!data.models.length && (
                  <p>
                    Crie um modelo com botões ou carrossel para reutilizar nas
                    campanhas.
                  </p>
                )}
                {data.models.map((m) => (
                  <div className="campaign-report" key={m.id}>
                    <strong>{m.name}</strong>
                    <span>
                      {m.content.type === "buttons" ? "Botões" : "Carrossel"}
                    </span>
                  </div>
                ))}
                <div className="campaign-heading border-t pt-4">
                  <h2>Modelos oficiais de marketing</h2>
                  {data.connections.some((c) => c.id === "meta") && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await request("", { op: "sync" });
                          N("Modelos sincronizados.");
                        })
                      }
                    >
                      Sincronizar com a Meta
                    </button>
                  )}
                  <Link className="text-brand-text" href="/settings/templates">
                    Gerenciar modelos
                  </Link>
                </div>
                {data.official.length ? (
                  data.official.map((m) => (
                    <div className="campaign-report" key={m.id}>
                      <strong>{m.name}</strong>
                      <span>{m.language} · Aprovado</span>
                    </div>
                  ))
                ) : (
                  <p>Nenhum modelo de marketing aprovado disponível.</p>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
