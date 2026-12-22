"use client";
import { MaskedInput } from "@/components/ui/masked-input";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { Report } from "./report";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Pause, Play, Pencil, ChartColumn,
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
  Search,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { UazapiInteractive } from "@/components/inbox/uazapi-interactive";
import { emptySegment } from "@/lib/wa-campaign";
import { Editor, FilterFields } from "./editor";
import { request, labels, type Overview, type CampaignRow } from "./types";
import "./workspace.css";
export function CampaignWorkspace({ initialId }: { initialId?: string }) {
  const opened = useRef(false);
  const [data, D] = useState<Overview | null>(null),
    [version, V] = useState(0),
    [tab, T] = useState("Campanhas"),
    [editing, E] = useState<CampaignRow | null | undefined>(),
    [report, R] = useState<CampaignRow | null>(null),
    [err, N] = useState(""),
    [busy, B] = useState(false),
    [filter, F] = useState("all"),
    [search, setSearch] = useState("");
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
  const searchText = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
  const filtered = cs.filter((c) =>
    (filter === "all" || c.state === filter) && searchText(c.name).includes(searchText(search.trim())),
  );
  if (data && editing !== undefined && tab === "Campanhas") {
    return (
      <main className="campaign-page">
        <div className="campaign-wrap">
          {err && <p role="status" className="campaign-review">{err}</p>}
          <Editor key={editing?.id || "new"} data={data} row={editing} refresh={refresh} close={() => E(undefined)} />
        </div>
      </main>
    );
  }
  return (
    <main className="campaign-page">
      <div className="campaign-wrap">
        <div className="campaign-bar wp-workbar">
          <header className="campaign-heading campaign-masthead crm-brand-band crm-light-heading">
            <div className="campaign-heading-identity">
              <span className="campaign-editor-mark crm-band-icon" aria-hidden><Megaphone /></span>
              <div><h1>Campanhas</h1><p className="crm-band-muted">Mensagens de WhatsApp da equipe</p></div>
            </div>
            <div className="crm-band-actions flex flex-wrap items-center gap-2">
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
          {data && (
            <nav className="campaign-tabs" aria-label="Áreas de campanhas">
              {([["Campanhas", Megaphone], ["Públicos", Users], ["Modelos", FileText], ["Resultados", ChartColumn]] as const).map(([t, Icon]) => (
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
                  <Icon size={16} aria-hidden /> {t}
                </button>
              ))}
            </nav>
          )}
        </div>
        {err && (
          <p role="status" className="campaign-review">
            {err}
          </p>
        )}
        {!data ? (
          <p>Carregando campanhas…</p>
        ) : (
          <>
            <MetricGrid>
              {[
                {
                  label: "Mensagens enviadas",
                  n: cs.reduce((a, c) => a + c.sent, 0),
                  icon: CheckCheck,
                },
                {
                  label: "Campanhas programadas",
                  tone: "scheduled",
                  n: cs.filter((c) => c.state === "scheduled").length,
                  icon: CalendarClock,
                },
                {
                  label: "Respostas por campanha",
                  tone: "replies",
                  n: cs.reduce((a, c) => a + c.replies, 0),
                  icon: MessageCircle,
                },
                {
                  label: "Rascunhos",
                  n: cs.filter((c) => c.state === "draft").length,
                  icon: FileText,
                },
              ].map(({ label, n, tone, icon: Icon }) => (
                <Metric key={label} icon={Icon} label={label} value={n}
                  tone={tone === "scheduled" ? "blue" : tone === "replies" ? "teal" : undefined} />
              ))}
            </MetricGrid>
            {tab === "Campanhas" &&
              (report ? (
                <Report row={report} back={() => R(null)} />
              ) : (
                <section className="campaign-panel campaign-directory">
                  <div className="campaign-heading">
                    <h2 className="flex items-center gap-2">Suas campanhas <span className="wp-count" aria-live="polite">{filtered.length}</span></h2>
                    <div className="campaign-directory-filters">
                    <div className="campaign-search">
                      <Search size={15} aria-hidden />
                      <input aria-label="Buscar campanhas" placeholder="Buscar pelo nome" value={search} onChange={(e) => setSearch(e.target.value)} />
                    </div>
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
                  </div>
                  {!filtered.length && (
                    <div className="campaign-empty">
                      <Megaphone size={26} />
                      <h3>
                        {cs.length
                          ? "Nenhuma campanha corresponde aos filtros"
                          : "Crie sua primeira campanha"}
                      </h3>
                      {cs.length ? (
                        <Button variant="outline" onClick={() => { setSearch(""); F("all"); }}>Limpar filtros</Button>
                      ) : (
                        <p>Selecione a conexão, escolha o público e revise a mensagem antes de enviar.</p>
                      )}
                    </div>
                  )}
                  <div className="campaign-directory-grid">
                    {filtered.map((c) => (
                      <article key={c.id} className="campaign-tile" data-state={c.state}>
                        <header className="campaign-tile-heading">
                          <span className="campaign-editor-icon"><Megaphone size={19} aria-hidden /></span>
                          <div className="campaign-tile-title">
                            <div className="campaign-tile-name">
                              <h3>{c.name}</h3>
                              <span className="campaign-pill">{labels[c.state]}</span>
                            </div>
                            <small>{data.connections.find((n) => n.id === c.spec.sender)?.name || (c.spec.sender ? "Conexão indisponível" : "Sem conexão")}</small>
                          </div>
                        </header>
                        <div className="campaign-tile-schedule">
                          <small><CalendarClock size={14} aria-hidden />{(c.due || c.spec.startsAt)
                            ? new Date((c.due || c.spec.startsAt)!).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})
                            : "Sem agendamento"}</small>
                          {c.spec.deliveryRules?.dailyLimit && <small>{c.todayAttempts} de {c.spec.deliveryRules.dailyLimit} envios hoje</small>}
                          {c.state === "scheduled" && c.spec.deliveryRules?.dailyLimit && c.todayAttempts >= c.spec.deliveryRules.dailyLimit
                            ? <small>Limite diário atingido</small>
                            : c.state === "scheduled" && !c.inWindow && <small>Aguardando a janela de envio</small>}
                          {c.spec.cadence && <small>{c.spec.cadence.batchSize} por lote · pausa de {c.spec.cadence.pauseMinutes} min</small>}
                          {c.state==="scheduled" && c.resumeAt && new Date(c.resumeAt).getTime()>Date.now() && <small>Em intervalo até {new Date(c.resumeAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</small>}
                        </div>
                        <dl className="campaign-tile-stats">
                          <div><dt><Users size={14} aria-hidden /> Público</dt><dd>{c.total}</dd></div>
                          <div><dt><CheckCheck size={14} aria-hidden /> Enviadas</dt><dd>{c.sent}</dd></div>
                          <div><dt><MessageCircle size={14} aria-hidden /> Respostas</dt><dd>{c.replies}</dd></div>
                        </dl>
                        <div className="campaign-tile-actions">
                          {c.state === "draft" ? (
                            <Button variant="outline" size="sm" onClick={() => E(c)}><Pencil size={14}/>Editar</Button>
                          ) : (
                            <Button size="sm" onClick={() => R(c)}>
                              Ver resultados{" "}
                              <ChevronRight size={14} />
                            </Button>
                          )}
                          {["scheduled", "paused"].includes(c.state) && (
                            <Button variant="outline" size="sm"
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
                              {c.state === "paused" ? <><Play size={14}/>Retomar</> : <><Pause size={14}/>Pausar</>}
                            </Button>
                          )}
                          <Button variant="outline" size="sm"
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
                            <Copy size={15} />
                          </Button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            {tab === "Resultados" &&
              (report ? (
                <Report row={report} back={() => R(null)} />
              ) : (
                <section className="campaign-panel">
                  <h2><span className="campaign-editor-icon"><ChartColumn aria-hidden /></span>Desempenho das campanhas</h2>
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
                          <span className="campaign-pill">{labels[c.state]}</span>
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
                          className="rounded-lg bg-brand-tint px-3 py-2 font-semibold text-brand-text"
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
                    <h2><span className="campaign-editor-icon"><Layers3 aria-hidden /></span>Públicos salvos <span className="wp-count">{data.segments.length}</span></h2>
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
                  <h2><span className="campaign-editor-icon"><Users aria-hidden /></span>Permissão de contato</h2>
                  <p>
                    Registre a origem da autorização para campanhas. O cliente
                    também pode responder SAIR pelo WhatsApp.
                  </p>
                  <div className="campaign-fields">
                    <label>
                      Telefone com DDI
                      <MaskedInput mask="international" type="tel"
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
                  <h2><span className="campaign-editor-icon"><FileText aria-hidden /></span>Modelos Uazapi <span className="wp-count">{data.models.length}</span></h2>
                  <UazapiInteractive libraryOnly onSent={refresh}
                    catalogAccounts={data.connections.filter(connection=>connection.id.startsWith("uaz:"))
                      .map(connection=>({id:connection.id.slice(4),name:connection.name}))}/>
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
                  <h2><span className="campaign-editor-icon"><FileText aria-hidden /></span>Modelos oficiais de marketing <span className="wp-count">{data.official.length}</span></h2>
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
