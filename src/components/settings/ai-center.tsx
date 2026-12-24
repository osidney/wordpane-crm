"use client";
import { AiClient } from "./ai-client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  AudioLines,
  Bell,
  ChartColumn,
  CheckCircle2,
  ChevronRight,
  FlaskConical,
  Plug,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Workflow,
  Wallet,
  ArrowRight,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";

import {
  providers,
  vendors,
  modes,
  roles,
  supports,
  validFor,
  chooseModel,
  type Rule,
  type Vendor,
  type Dashboard,
  type Choice,
  type Connection,
  type Mode,
} from "@/lib/ai/center";
import "./ai-center.css";
const path = "/api/settings/ai/center";
const money = (v: number) =>
  v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: v < 1 ? 5 : 2,
  });
const empty: Choice = { id: "", model: "" };
const tabs = [
  ["Provedores", Plug],
  ["Modelos por função", Workflow],
  ["Uso e limites", ChartColumn],
  ["Laboratório", FlaskConical],
] as const;
type Trial = {
  model: string;
  error?: string;
  answer?: string;
  ms?: number;
  cost?: number | null;
};
type Result = {
  models?: string[];
  ms?: number;
  results?: Trial[];
  error?: { message: string };
};
const icon = (v: Vendor) =>
  providers[v][3] ? (
    <span className="mark">
      <Image
        width={32}
        height={32}
        unoptimized
        src={"/brand/ai/" + providers[v][3] + ".svg"}
        alt=""
      />
    </span>
  ) : (
    <Plug />
  );
const sections: Record<string, string> = {
  support: "Respostas aos clientes e agentes",
  prospecting: "Pesquisa e abordagem comercial",
  documents: "Análise de documentos e revisão de propostas",
  management: "Meu dia, agenda e inteligência",
  marketing: "Análise de campanhas e tráfego",
  social: "Legendas, comentários e pautas",
  lab: "Avaliação automática de conversas",
  audio: "Transcrição de mensagens recebidas",
  image: "Quando a origem em Marca e modelos é CRM",
  default: "Para as funções de texto sem escolha própria",
};
function Network() {
  return (
    <svg className="art" viewBox="0 0 400 140" aria-hidden="true">
      <g fill="none" stroke="#6eedb9" strokeWidth="1.4">
        <path d="M62 30H102Q116 30 116 44V56Q116 70 133 70H180M62 110H102Q116 110 116 96V83Q116 70 133 70M220 70H268Q284 70 284 54V46Q284 30 300 30H340M268 70Q284 70 284 86V94Q284 110 300 110H340" />
        <circle cx="200" cy="70" r="53" opacity=".18" />
        <circle cx="200" cy="70" r="44" opacity=".33" />
      </g>
      {[0, 1, 2, 3, 4].map((i) => {
        const x = [62, 62, 338, 338, 200][i]!,
          y = [30, 110, 30, 110, 70][i]!,
          r = i === 4 ? 32 : 21;
        return (
          <g key={i}>
            <rect
              x={x - r}
              y={y - r}
              width={2 * r}
              height={2 * r}
              fill="white"
              rx={r * 0.55}
            />
            <image
              x={x - r * 0.63}
              y={y - r * 0.63}
              width={r * 1.26}
              height={r * 1.26}
              href={
                i === 4
                  ? "/brand/wordpane/symbol.png"
                  : "/brand/ai/" + providers[vendors[i]!][3] + ".svg"
              }
            />
          </g>
        );
      })}
    </svg>
  );
}
async function request(body?: object, month = "") {
  const resp = await fetch(
    path + (month ? "?month=" + encodeURIComponent(month) : ""),
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await resp.json();
  if (!resp.ok)
    throw new Error(data.error?.message || "Falha ao consultar a central.");
  return data;
}
type Form = Omit<Connection, "last4" | "updated" | "id"> & {
  id?: string;
  token: string;
};
const fresh = (v: Vendor): Form => ({
  vendor: v,
  name: providers[v][0],
  base: "",
  token: "",
  model: "",
  input: 0,
  output: 0,
});
export function AiCenter({ initial }: { initial?: string }) {
  const [tab, setTab] = useState(
      initial === "modelos"
        ? 1
        : initial === "uso"
          ? 2
          : initial === "laboratorio"
            ? 3
            : 0,
    ),
    [data, setData] = useState<Dashboard>(),
    [modal, setModal] = useState(""),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [err, setErr] = useState(""),
    [term, setTerm] = useState(""),
    [filter, setFilter] = useState(""),
    [form, setForm] = useState<Form>(fresh("openai")),
    [tested, setTested] = useState(""),
    [catalog, setCatalog] = useState<string[]>([]),
    [role, setRole] = useState("default"),
    [rule, setRule] = useState<Rule>({ ...empty, mode: "custom" }),
    [budget, setBudget] = useState(0),
    [choices, setChoices] = useState<Choice[]>([empty, empty]),
    [prompt, setPrompt] = useState(""),
    [criterion, setCriterion] = useState("Clareza, precisão e próximo passo"),
    [results, setResults] = useState<Trial[]>([]),
    [by, setBy] = useState<"provider" | "agent" | "kind" | "model">("provider");
  useEffect(() => {
    let live = true;
    request()
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setErr(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    setTab(
      initial === "modelos"
        ? 1
        : initial === "uso"
          ? 2
          : initial === "laboratorio"
            ? 3
            : 0,
    );
  }, [initial]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMsg("");
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }
  const updateLegacy = useCallback((model: string) => {
    setData((current) =>
      current && current.legacy !== model
        ? { ...current, legacy: model }
        : current,
    );
  }, []);
  if (!data)
    return (
      <div className="wpai">
        {err ? <p role="alert">{err}</p> : "Carregando a Central de IA…"}
      </div>
    );
  const d = data,
    all = d.connections,
    find = (id?: string) => all.find((c) => c.id === id),
    selected = find(d.rules.default?.id);
  const names: Record<string, string> = {
    ...roles,
    ...Object.fromEntries(d.agents.map((a) => ["agent:" + a.id, a.name])),
  };
  const reset = () => {
    setMsg("");
    setErr("");
    setTested("");
    setCatalog([]);
    setForm(fresh("openai"));
    setModal("");
  };
  const post = (body: object): Promise<Result> =>
    request({ ...body, revision: d.revision });
  const save = (body: object) =>
    run(async () => {
      await post(body);
      const updated = await request();
      setData(updated);
      reset();
      setMsg("Configuração salva.");
    });
  const edit = (v: Vendor, c?: Connection) => {
    reset();
    setForm(c ? { ...c, token: "" } : fresh(v));
    setModal("connect");
  };
  const patch = (change: Partial<Form>) => {
    setForm({ ...form, ...change });
    setTested("");
    setErr("");
    if ("base" in change || "token" in change) setCatalog([]);
  };
  const canUse = (r: string) => all.filter((c) => supports(r, c.vendor));
  const route = (r: string) => {
    reset();
    setRole(r);
    const c = canUse(r)[0];
    setRule(
      d.rules[r] ?? {
        mode: "custom",
        id: c?.id || "",
        model: ["image", "audio"].includes(r) ? "" : c?.model || "",
      },
    );
    setModal("route");
  };
  const available = vendors.filter(
    (v) =>
      (!filter || (filter === "yes") === all.some((c) => c.vendor === v)) &&
      [...providers[v], ...all.filter((c) => c.vendor === v).map((c) => c.name)]
        .join(" ")
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  );
  const notice = err ? (
    <p className="danger" role="alert">
      {err}
    </p>
  ) : msg ? (
    <p role="status">{msg}</p>
  ) : null;
  const field = (
    q: Choice,
    change: (q: Choice) => void,
    r: string,
    key: string,
    omit?: string,
  ) => (
    <ModelField
      key={key}
      value={q}
      onChange={change}
      role={r}
      options={canUse(r).filter((c) => c.id !== omit)}
      list={async (id) => (await post({ action: "list", id })).models || []}
      name={key}
      mode={key === "Principal" ? rule.mode : "custom"}
    />
  );
  const fallback = d.rules.default?.model || d.legacy || d.environmentModel;
  const amount = d.usage.reduce((n, u) => n + u.cost, 0),
    calls = d.usage.reduce((n, u) => n + u.calls, 0),
    missing = d.usage.reduce((n, u) => n + u.unknown, 0);
  const days = Array.from(
    {
      length: new Date(+d.period.slice(0, 4), +d.period.slice(5), 0).getDate(),
    },
    (_, i) =>
      d.usage
        .filter((u) => Number(u.day.slice(-2)) === i + 1)
        .reduce((n, u) => n + u.cost, 0),
  );
  const slices = Array.from(new Set(d.usage.map((u) => u[by])))
    .map((k) => {
      const items = d.usage.filter((x) => x[by] === k);
      return {
        k,
        cost: items.reduce((a, x) => a + x.cost, 0),
        calls: items.reduce((a, x) => a + x.calls, 0),
        failed: items.reduce((a, x) => a + x.failed, 0),
        tokens: items.reduce((a, x) => a + x.tokens, 0),
      };
    })
    .sort((a, b) => b.cost - a.cost);
  const isMedia = ["audio", "image"].includes(role);
  function dialog(title: string, body: ReactNode, footer?: ReactNode) {
    return (
      <CrmDialog
        title={title}
        icon={modal === "budget" ? Bell : modal === "route" ? Workflow : Plug}
        busy={busy}
        onClose={reset}
        footer={
          <div className="wpai row">
            <button disabled={busy} onClick={reset}>
              Cancelar
            </button>
            {footer}
          </div>
        }
      >
        <div className="wpai form">
          <fieldset disabled={busy}>{body}</fieldset>
          {notice}
          {busy && <small role="status">Aguarde…</small>}
        </div>
      </CrmDialog>
    );
  }
  return (
    <div className="space-y-5">
      <div className="wpai">
        <header>
          <div>
            <h1>Central de IA</h1>
            <p>
              Gerencie suas conexões e escolha qual modelo usar em cada área do
              CRM.
            </p>
          </div>
          <button
            className="primary"
            disabled={busy}
            onClick={() => {
              reset();
              setModal("add");
            }}
          >
            <Plus />
            Adicionar conexão
          </button>
        </header>
        <nav>
          {tabs.map(([text, Icon], i) => (
            <button
              key={text}
              disabled={busy}
              className={tab === i ? "on" : ""}
              aria-pressed={tab === i}
              onClick={() => {
                reset();
                setTab(i);
                if (i === 2)
                  void run(async () =>
                    setData(await request(undefined, d.period)),
                  );
              }}
            >
              <Icon />
              {text}
            </button>
          ))}
          <Link href="/settings/ai?aba=voz">
            <AudioLines aria-hidden /> Áudio e voz <ChevronRight aria-hidden />
          </Link>
        </nav>
        {!modal && notice}
        {tab === 0 && (
          <>
            <div className="banner">
              <div>
                <div className="over">Modelo padrão do CRM</div>
                <h2>
                  {selected
                    ? selected.name + " · " + fallback
                    : d.legacy ||
                      d.environmentModel ||
                      (all.length
                        ? "Escolha o modelo padrão"
                        : "Conecte sua primeira IA")}
                </h2>
                <p>
                  {all.length}{" "}
                  {all.length === 1 ? "conexão salva" : "conexões salvas"} na
                  Central{" "}
                  {d.legacy && !selected
                    ? "· Configuração anterior preservada"
                    : !fallback
                      ? "· Defina o padrão após conectar."
                      : ""}
                </p>
                <button
                  onClick={() =>
                    all.length ? route("default") : setModal("add")
                  }
                >
                  <SlidersHorizontal />
                  {all.length ? "Alterar padrão" : "Escolher provedor"}
                </button>
              </div>
              <Network />
            </div>
            <div className="between section">
              <h2>Provedores de IA</h2>
              <div className="row">
                <div className="field">
                  <Search />
                  <input
                    aria-label="Buscar provedor"
                    placeholder="Buscar provedor"
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                  />
                </div>
                <select
                  aria-label="Filtrar provedores"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">Todos</option>
                  <option value="yes">Conectados</option>
                  <option value="no">Disponíveis</option>
                </select>
              </div>
            </div>
            <div className="grid">
              {available.map((v) => {
                const [name, desc, tags, , , detail] = providers[v],
                  saved = all.filter((c) => c.vendor === v);
                return (
                  <div key={v} className="card">
                    <div className="between">
                      <div className="row">
                        {icon(v)}
                        <div>
                          <h3>{name}</h3>
                          <small>{desc}</small>
                        </div>
                      </div>
                      <span className={"pill " + (saved.length ? "green" : "")}>
                        {saved.length ? (
                          <>
                            <CheckCircle2 />
                            Conectado
                          </>
                        ) : (
                          "Disponível"
                        )}
                      </span>
                    </div>
                    <p>{detail}</p>
                    <div className="meta">
                      {tags.split(" · ").map((t) => (
                        <span key={t}>{t}</span>
                      ))}
                    </div>
                    {saved.map((c) => (
                      <div key={c.id} className="between bottom">
                        <small>
                          {c.name} · •••• {c.last4}
                          {selected?.id === c.id ? " · Padrão" : ""}
                        </small>
                        <button onClick={() => edit(v, c)}>
                          <Settings2 />
                          Gerenciar
                        </button>
                      </div>
                    ))}
                    {!saved.length && (
                      <div className="between bottom">
                        <small>Chave de API própria</small>
                        <button
                          className="green"
                          aria-label={"Conectar " + name}
                          onClick={() => edit(v)}
                        >
                          <Plus />
                          Conectar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {!available.length && <p>Nenhum provedor encontrado.</p>}
            <div className="note row">
              <ShieldCheck />
              Chaves criptografadas no servidor. A conexão só entra em uso ao
              ser atribuída a uma função.
            </div>
          </>
        )}
        {tab === 1 && (
          <>
            <div className="between section">
              <div>
                <h2>Modelos por função</h2>
                <p>
                  A escolha do agente tem prioridade sobre a função. Sem
                  escolha, vale o padrão do CRM.
                </p>
              </div>
              <button onClick={() => setTab(0)}>
                <Plug />
                Ver provedores
              </button>
            </div>
            {!all.length && (
              <p>
                Adicione uma conexão na Central para personalizar as funções.
                {d.legacy && " Sua configuração anterior continua disponível."}
              </p>
            )}
            {[Object.keys(roles), d.agents.map((a) => "agent:" + a.id)].map(
              (keys, i) =>
                keys.length > 0 && (
                  <div key={i} className="block">
                    {i === 1 && <h2 className="section">Agentes publicados</h2>}
                    <article>
                      {keys.map((r) => {
                        const a = d.rules[r],
                          c = find(a?.id);
                        return (
                          <div className="line" key={r}>
                            <div>
                              <b>{names[r]}</b>
                              <small>{sections[r] || "Agente da equipe"}</small>
                            </div>
                            <div className="row">
                              {c && icon(c.vendor)}
                              {c?.name || "Herdado"}
                            </div>
                            <div>
                              {a?.model ||
                                (["image", "audio"].includes(r)
                                  ? "Configuração do módulo"
                                  : i
                                    ? "Modelo da função"
                                    : fallback || "Sem padrão")}
                              <small>
                                {a && modes[a.mode]}
                                {a?.backup &&
                                  " · Reserva: " + find(a.backup.id)?.name}
                              </small>
                            </div>
                            <button onClick={() => route(r)}>
                              <Settings2 />
                              Alterar
                            </button>
                          </div>
                        );
                      })}
                    </article>
                  </div>
                ),
            )}
            <Link className="note row" href="/agent">
              Gerenciar equipe e permissões <ArrowRight />
            </Link>
          </>
        )}
        {tab === 2 && (
          <>
            <div className="between section">
              <div>
                <h2>Consumo do mês</h2>
                <p>
                  Custos estimados em reais, conforme as tarifas informadas e as
                  reservas do CRM.
                </p>
              </div>
              <div className="row">
                <input
                  type="month"
                  aria-label="Mês"
                  disabled={busy}
                  value={d.period}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v)
                      void run(async () =>
                        setData(await request(undefined, v)),
                      );
                  }}
                />
                <button
                  onClick={() => {
                    reset();
                    setBudget(d.budget);
                    setModal("budget");
                  }}
                >
                  <SlidersHorizontal />
                  Ajustar alerta
                </button>
              </div>
            </div>
            <div className="grid">
              {[
                [
                  Wallet,
                  "Custo estimado",
                  calls === missing ? "Sem estimativa" : money(amount),
                  missing + " sem preço",
                ],
                [
                  Activity,
                  "Requisições",
                  calls.toLocaleString("pt-BR"),
                  "Inclui testes e tentativas",
                ],
                [
                  Bell,
                  "Orçamento mensal",
                  d.budget ? money(d.budget) : "Não definido",
                  d.budget
                    ? Math.round((amount / d.budget) * 100) +
                      "% utilizado · Alerta em 80%"
                    : "Configure um aviso sem bloqueio",
                ],
              ].map(([K, name, v, detail]) => {
                const Icon = K as typeof Wallet;
                return (
                  <div className="card" key={String(name)}>
                    <div className="between">
                      <b>{String(name)}</b>
                      <span className="tile">
                        <Icon />
                      </span>
                    </div>
                    <div>
                      <b className="metric">{String(v)}</b>
                      <small>{String(detail)}</small>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="split">
              <article className="pad">
                <h3>Custo diário estimado</h3>
                {amount > 0 ? (
                  <>
                    <div className="chart">
                      {days.map((n, i) => (
                        <i
                          key={i}
                          title={i + 1 + " · " + money(n)}
                          style={{
                            height: (100 * n) / Math.max(...days) + "%",
                          }}
                        />
                      ))}
                    </div>
                    <div className="between">
                      {[1, 5, 10, 15, 20, 25, days.length].map((x) => (
                        <small key={x}>{x}</small>
                      ))}
                    </div>
                  </>
                ) : (
                  <p>
                    Sem custos registrados neste período. Informe as tarifas ao
                    configurar o modelo.
                  </p>
                )}
              </article>
              <article className="pad">
                <select
                  aria-label="Agrupar por"
                  value={by}
                  onChange={(e) => setBy(e.target.value as typeof by)}
                >
                  <option value="provider">Por provedor</option>
                  <option value="agent">Por agente</option>
                  <option value="kind">Por função</option>
                  <option value="model">Por modelo</option>
                </select>
                {slices.map(({ k, cost, calls, tokens, failed }) => (
                  <div className="bottom" key={k}>
                    <div className="between">
                      <b>
                        {(by === "agent"
                          ? names["agent:" + k]
                          : by === "kind"
                            ? names[k] || k
                            : by === "provider"
                              ? providers[k as Vendor]?.[0]
                              : k) ||
                          k ||
                          "Sem agente"}
                      </b>
                      {money(cost)}
                    </div>
                    <small>
                      {calls} chamadas · {tokens} tokens · {failed} falhas
                    </small>
                  </div>
                ))}
                {!calls && <p>Sem requisições.</p>}
              </article>
            </div>
            <Link href="/agent#custos" className="note row">
              Gerenciar limites de bloqueio e reservas <ArrowRight />
            </Link>
          </>
        )}

        {tab === 3 && (
          <>
            <h2>Laboratório comparativo</h2>
            <p>
              Compare até três modelos de texto com uma situação fictícia. Não
              inclua dados de clientes. Cada chamada pode gerar cobrança.
            </p>
            <fieldset disabled={busy} className="block">
              <div className="grid">
                {choices.map((c, i) => (
                  <div key={i} className="card">
                    {field(
                      c,
                      (v) => {
                        setResults([]);
                        setChoices(choices.map((a, j) => (i === j ? v : a)));
                      },
                      "lab",
                      "Modelo " + (i + 1),
                    )}
                  </div>
                ))}
              </div>
              <button
                onClick={() => {
                  setResults([]);
                  setChoices(
                    choices.length === 2
                      ? [...choices, empty]
                      : choices.slice(0, 2),
                  );
                }}
              >
                {choices.length === 2
                  ? "Adicionar terceiro modelo"
                  : "Remover terceiro modelo"}
              </button>
              <label>
                Situação simulada
                <textarea
                  rows={4}
                  maxLength={3200}
                  value={prompt}
                  placeholder="Um cliente pediu desconto antes de receber uma proposta. Como você responderia?"
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    setResults([]);
                  }}
                />
              </label>
              <label>
                Critérios para avaliar a resposta
                <input
                  maxLength={600}
                  value={criterion}
                  onChange={(e) => {
                    setCriterion(e.target.value);
                    setResults([]);
                  }}
                />
              </label>
              <button
                className="primary"
                disabled={
                  prompt.trim().length < 3 || choices.some((c) => !c.model)
                }
                onClick={() =>
                  run(async () => {
                    setResults([]);
                    setResults(
                      (
                        await post({
                          action: "compare",
                          choices,
                          prompt,
                          criterion,
                        })
                      ).results || [],
                    );
                  })
                }
              >
                <FlaskConical />
                {busy ? "Comparando…" : "Comparar respostas"}
              </button>
            </fieldset>
            <div className="grid section">
              {results.map((r, i) => (
                <div className="card" key={i}>
                  <b>
                    {find(choices[i]?.id)?.name} · {r.model}
                  </b>
                  {r.error ? (
                    <p>{r.error}</p>
                  ) : (
                    <>
                      <small>
                        {r.ms} ms ·{" "}
                        {r.cost == null ? "Sem tarifa" : money(r.cost)}
                      </small>
                      <div style={{ whiteSpace: "pre-wrap" }}>
                        {answer(r.answer)}
                      </div>
                      <label>
                        Adequação aos critérios
                        <select defaultValue="">
                          <option value="">Avaliar nesta sessão</option>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n}>{n} / 5</option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {modal === "add" &&
          dialog(
            "Adicionar conexão",
            vendors.map((v) => (
              <button key={v} className="choice" onClick={() => edit(v)}>
                {icon(v)}
                {providers[v][0]}
                <ChevronRight />
              </button>
            )),
          )}
        {modal === "connect" &&
          dialog(
            providers[form.vendor][0],
            <>
              <label>
                Nome da conexão
                <input
                  maxLength={60}
                  value={form.name}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              {form.vendor === "custom" && (
                <label>
                  URL base HTTPS
                  <input
                    disabled={!!form.id}
                    value={form.base}
                    onChange={(e) => patch({ base: e.target.value })}
                  />
                  <small>
                    O administrador do servidor deve autorizar o endereço em
                    AI_CUSTOM_BASE_URLS.
                  </small>
                </label>
              )}
              <label>
                Chave de API
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder={
                    form.id
                      ? "Manter chave •••• " + find(form.id)?.last4
                      : "Cole a chave do provedor"
                  }
                  value={form.token}
                  onChange={(e) => patch({ token: e.target.value })}
                />
                <small>
                  A chave é criptografada no servidor. Use uma chave de API, não
                  a senha da sua conta.
                </small>
              </label>
              <label>
                Modelo de texto
                <input
                  list="ai-models"
                  placeholder="Consulte ou digite o código do modelo"
                  value={form.model}
                  onChange={(e) => patch({ model: e.target.value })}
                />
                <datalist id="ai-models">
                  {catalog
                    .filter((m) => validFor("default", m))
                    .map((x) => (
                      <option key={x} value={x} />
                    ))}
                </datalist>
              </label>
              <button
                onClick={() =>
                  run(async () => {
                    const values =
                      (await post({ ...form, action: "catalog" })).models || [];
                    setCatalog(values);
                    setMsg(
                      values.length +
                        " modelos encontrados. Digite no campo para filtrar.",
                    );
                  })
                }
              >
                <RefreshCw />
                Consultar modelos
              </button>
              <details>
                <summary>Tarifas do modelo em reais</summary>
                <small>
                  Por milhão de tokens. Informe as duas tarifas para estimar o
                  custo deste modelo. Zero significa preço desconhecido.
                </small>
                {(["input", "output"] as const).map((k) => (
                  <label key={k}>
                    {k === "input" ? "Entrada" : "Saída"}
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={form[k]}
                      onChange={(e) => patch({ [k]: Number(e.target.value) })}
                    />
                  </label>
                ))}
              </details>
              <div className="status">
                <b>{tested || "Validar antes de salvar"}</b>
                <p>
                  O teste e o salvamento consultam o modelo com uma mensagem
                  curta. Cada consulta pode gerar cobrança. Salvar não altera o
                  padrão.
                </p>
                <button
                  disabled={!form.model}
                  onClick={() =>
                    run(async () => {
                      const r = await post({ ...form, action: "test" });
                      setTested("Teste concluído em " + r.ms + " ms");
                    })
                  }
                >
                  Testar conexão
                </button>
              </div>
              {form.id && (
                <button className="danger" onClick={() => setModal("delete")}>
                  <Trash2 />
                  Remover conexão
                </button>
              )}
            </>,
            <button
              className="primary"
              disabled={busy || !form.model || !form.name}
              onClick={() => save({ ...form, action: "save" })}
            >
              {busy ? "Aguarde…" : "Validar e salvar"}
            </button>,
          )}
        {modal === "delete" &&
          dialog(
            "Remover conexão?",
            <p>
              A chave de {form.name} será excluída da Central. Conexões em uso
              precisam ser desvinculadas primeiro.
            </p>,
            <button
              disabled={busy}
              className="danger"
              onClick={() => save({ action: "delete", id: form.id })}
            >
              Remover
            </button>,
          )}
        {modal === "budget" &&
          dialog(
            "Alerta de consumo",
            <label>
              Orçamento mensal em reais
              <input
                type="number"
                min="0"
                step=".01"
                value={budget}
                onChange={(e) => setBudget(+e.target.value)}
              />
              <small>
                Os proprietários recebem um aviso quando o consumo estimado
                alcançar 80%. O alerta não bloqueia chamadas. Use zero para
                desativar.
              </small>
            </label>,
            <button
              disabled={busy}
              className="primary"
              onClick={() => save({ action: "budget", budget })}
            >
              Salvar alerta
            </button>,
          )}
        {modal === "route" &&
          dialog(
            names[role] || "Escolher modelo",
            <>
              {!isMedia && (
                <label>
                  Preferência
                  <select
                    value={rule.mode}
                    onChange={(e) =>
                      setRule({
                        ...rule,
                        mode: e.target.value as Mode,
                        model:
                          e.target.value === "custom"
                            ? find(rule.id)?.model || ""
                            : "",
                      })
                    }
                  >
                    {Object.entries(modes).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  {rule.mode !== "custom" && (
                    <small>
                      Consulte o catálogo para sugerir uma família de modelos
                      pelo nome. Revise a sugestão antes de salvar. Não há
                      garantia de preço ou desempenho.
                    </small>
                  )}
                </label>
              )}
              {field(
                rule,
                (v) =>
                  setRule({
                    ...rule,
                    ...v,
                    backup: v.id === rule.backup?.id ? undefined : rule.backup,
                  }),
                role,
                "Principal",
              )}
              {!isMedia && (
                <>
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={!!rule.backup}
                      disabled={!rule.backup && all.length < 2}
                      onChange={(e) => {
                        const c = all.find((a) => a.id !== rule.id);
                        setRule({
                          ...rule,
                          backup:
                            e.target.checked && c
                              ? { id: c.id, model: c.model }
                              : undefined,
                        });
                      }}
                    />
                    Autorizar conexão de contingência
                  </label>
                  <small>
                    Ao ativar, você permite enviar o mesmo contexto ao outro
                    provedor em caso de falha de rede, tempo esgotado, erro 429
                    ou 5xx nas chamadas internas de texto. Os limites de
                    orçamento continuam valendo.
                  </small>
                  {rule.backup &&
                    field(
                      rule.backup,
                      (backup) => setRule({ ...rule, backup }),
                      role,
                      "Reserva",
                      rule.id,
                    )}
                </>
              )}
              {role === "image" && (
                <p>
                  No Estúdio, selecione a origem CRM em Marca e modelos. Chaves
                  próprias do Estúdio têm prioridade.
                </p>
              )}
              {role === "audio" && (
                <p>
                  Ative as transcrições em Áudio e voz. A escolha aqui substitui
                  o modelo de transcrição, sem alterar a voz de saída.
                </p>
              )}
              {d.rules[role] && (
                <button
                  onClick={() => save({ action: "route", role, rule: null })}
                >
                  Voltar a herdar configuração
                </button>
              )}
            </>,
            <button
              disabled={
                busy ||
                !rule.id ||
                !rule.model ||
                (!!rule.backup && !rule.backup.model)
              }
              className="primary"
              onClick={() => save({ action: "route", role, rule })}
            >
              Salvar escolha
            </button>,
          )}
      </div>
      {d.legacy && (
        <details className="rounded-xl border p-4">
          <summary className="cursor-pointer text-sm font-semibold">
            Configuração anterior de IA
          </summary>
          <p className="my-3 text-sm text-muted-foreground">
            Usada quando não há uma escolha específica ou padrão na Central.
            Mantenha a chave anterior para os fluxos que ainda dependem dela.
          </p>
          <AiClient
            onLegacyChange={updateLegacy}
            onRemoved={(environmentModel) => {
              setData(
                (current) =>
                  current && { ...current, legacy: "", environmentModel },
              );
              setMsg("Chave removida.");
            }}
          />
        </details>
      )}
    </div>
  );
}
function answer(text?: string) {
  try {
    const x = JSON.parse(text || "");
    if (typeof x.resposta === "string") return x.resposta;
  } catch {}
  return text;
}
function ModelField({
  name,
  value,
  options,
  role,
  onChange,
  list,
  mode = "custom",
}: {
  name: string;
  value: Choice;
  options: Connection[];
  role: string;
  onChange: (q: Choice) => void;
  list: (id: string) => Promise<string[]>;
  mode?: Mode;
}) {
  const [models, setModels] = useState<string[]>([]),
    [message, setMessage] = useState(""),
    [loading, setLoading] = useState(false);
  const media = ["image", "audio"].includes(role);
  if (!options.length)
    return <p>Adicione uma conexão compatível em Provedores.</p>;
  return (
    <fieldset disabled={loading}>
      <label>
        {name} · Conexão
        <select
          value={value.id}
          onChange={(e) => {
            const c = options.find((o) => o.id === e.target.value)!;
            setMessage("");
            setModels([]);
            onChange({
              id: c.id,
              model: media || mode !== "custom" ? "" : c.model,
            });
          }}
        >
          <option disabled value="">
            Selecione a conexão
          </option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.last4}
            </option>
          ))}
        </select>
      </label>
      <label>
        Modelo
        <input
          disabled={!value.id}
          placeholder={media ? "Código do modelo de mídia" : "Código do modelo"}
          list={name.replaceAll(" ", "-")}
          value={value.model}
          onChange={(e) => onChange({ id: value.id, model: e.target.value })}
        />
        <datalist id={name.replaceAll(" ", "-")}>
          {models.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      <button
        disabled={!value.id}
        onClick={async () => {
          setLoading(true);
          try {
            const m = (await list(value.id)).filter((x) => validFor(role, x));
            setModels(m);
            const model = chooseModel(m, mode, value.model);
            if (!model && mode !== "custom") {
              setMessage(
                "Nenhuma sugestão para esta preferência. Escolha o modelo manualmente.",
              );
              return;
            }
            if (mode !== "custom") onChange({ id: value.id, model });
            setMessage(
              m.length +
                " opções. Digite para filtrar." +
                (mode === "custom" ? "" : " Confira o modelo escolhido."),
            );
          } catch {
            setMessage(
              "Falha ao consultar o catálogo. Confira a chave ou informe o modelo.",
            );
          } finally {
            setLoading(false);
          }
        }}
      >
        <RefreshCw />
        {loading
          ? "Consultando…"
          : mode === "custom"
            ? "Consultar modelos"
            : "Sugerir modelo"}
      </button>
      <small>{message}</small>
    </fieldset>
  );
}
