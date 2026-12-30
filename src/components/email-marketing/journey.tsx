"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ArrowLeft,
  Ban,
  CalendarCheck,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  FlaskConical,
  GitFork,
  History,
  Info,
  ListChecks,
  Mail,
  MousePointerClick,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCw,
  ShieldCheck,
  Tag,
  Tags,
  Workflow,
  X,
} from "lucide-react";
import {
  newJourney,
  journeyDelays,
  journeyDue,
  journeyIssue,
  journeyPath,
  type JourneyConfig,
  type JourneyData,
  type JourneyScenario,
  type Choice,
} from "@/lib/email-marketing/journey";
import "./journey.css";

type Step = "trigger" | "send" | "wait" | "condition" | "task" | "tag";
type Flow = JourneyData["flows"][number];
const stages = {
  trigger: [Tag, "Etiqueta adicionada", "--purple", "Entrada no fluxo"],
  send: [Mail, "Enviar e-mail", "--blue", "Mensagem"],
  wait: [Clock3, "Aguardar", "--amber", "Intervalo"],
  condition: [GitFork, "Clicou no e-mail?", "--purple", "Condição"],
  task: [ListChecks, "Criar tarefa", "--green", "Se houve clique"],
  tag: [Tags, "Aplicar etiqueta", "--blue", "Se não houve clique"],
} as const;
const tone = (value: string) => ({ "--jyTone": "var(" + value + ")" }) as CSSProperties;
const endpoint = "/api/email-marketing/journey";
const formName = "Novo fluxo";
const failure = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível carregar os fluxos.");
async function request<T>(body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(endpoint, {
    signal,
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error?.message || "Não foi possível carregar os fluxos.");
  return value;
}

export function Journey() {
  const [data, setData] = useState<JourneyData | null>(null);
  const [id, setId] = useState("");
  const [name, setName] = useState(formName);
  const [draft, setDraft] = useState(newJourney);
  const [edited, setEdited] = useState(false);
  const [step, setStep] = useState<Step>("trigger");
  const [test, setTest] = useState<JourneyScenario | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const side = useRef<HTMLElement>(null);
  function select(flow?: Flow) {
    setId(flow?.id ?? "");
    setName(flow?.name ?? formName);
    setDraft(flow?.config ?? newJourney());
    setStep(flow ? "task" : "trigger");
    setTest(null);
    setError("");
    setInfo("");
    setEdited(false);
  }
  useEffect(() => {
    const controller = new AbortController();
    request<JourneyData>(undefined, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
          select(res.flows[0]);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(failure(e));
      });
    return () => controller.abort();
  }, [retry]);
  if (!data)
    return (
      <div className="panel jyTop" role="status">
        {error || "Carregando automações…"}
        {error && (
          <button
            type="button"
            className="act"
            onClick={() => {
              setError("");
              setRetry((n) => n + 1);
            }}
          >
            <RotateCw size={15} />
            Tentar novamente
          </button>
        )}
      </div>
    );

  const catalog = data;
  const flow = catalog.flows.find((f) => f.id === id);
  const active = !!flow?.active;
  const history = data.history.filter((h) => h.journeyId === id);
  const label = (value: string) =>
    catalog.labels.find((l) => l.id === value)?.name ||
    (value ? "Etiqueta indisponível" : "Escolha a etiqueta");
  const template = catalog.templates.find((t) => t.id === draft.templateId);
  const tracked = template?.links.find((l) => l.url === draft.tracked)?.name;
  const delay = journeyDelays[draft.delay];
  const details = {
    trigger: label(draft.tag),
    send: template?.name || "Escolha o modelo",
    wait: delay,
    condition: draft.tracked ? `Link “${tracked || "indisponível"}”` : "Qualquer link",
    task: draft.title || "Digite o título",
    tag: label(draft.follow),
  };
  const errorForActivation = journeyIssue(draft, data);
  const update = (patch: Partial<JourneyConfig>) => {
    setEdited(true);
    setDraft({ ...draft, ...patch });
    setInfo("");
    setError("");
  };
  async function save(toggle = false) {
    if (busy) return;
    if (toggle && !active && errorForActivation) {
      setError(errorForActivation);
      return;
    }
    if (!toggle && !name.trim()) {
      setError("Dê um nome ao fluxo.");
      return;
    }
    const current = flow ? { id: flow.id, revision: flow.revision } : undefined;
    setBusy(true);
    setInfo("");
    setError("");
    try {
      const result = await request<{ id: string }>(
        toggle ? { op: "toggle", ...current, active: !active } : { op: "save", current, name, config: draft },
      );
      const next = await request<JourneyData>();
      setData(next);
      select(next.flows.find((f) => f.id === result.id));
      setStep(step);
      setInfo(
        toggle
          ? active
            ? "Fluxo pausado."
            : "Fluxo ativo para novas aplicações da etiqueta."
          : "Etapas salvas.",
      );
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  function focusInspector() {
    requestAnimationFrame(() => {
      if (side.current && side.current.parentElement!.clientWidth <= 780)
        side.current.scrollIntoView({ block: "nearest" });
    });
  }
  function node(key: Step) {
    const [Icon, title, color] = stages[key];
    const picked = !test && key === step;
    const state = test
      ? test === "unsubscribe" && key === "send"
        ? "blocked"
        : journeyPath(test).includes(key)
          ? "path"
          : "off"
      : picked
        ? "pick"
        : "idle";
    const Mark = state === "blocked" ? Ban : state === "path" ? CircleCheck : picked ? Pencil : ChevronRight;
    return (
      <button
        type="button"
        key={key}
        className="jyNode"
        data-state={state}
        aria-pressed={picked}
        style={tone(color)}
        onClick={() => {
          setStep(key);
          setTest(null);
          focusInspector();
        }}
      >
        <span className="jyMark">
          <Icon size={18} />
        </span>
        <span className="jyCopy">
          <strong>{title}</strong>
          <span>{details[key]}</span>
        </span>
        <Mark size={15} />
      </button>
    );
  }
  function field(title: string, value: string, choices: Choice[], change: (v: string) => void) {
    return (
      <label className="jyField">
        {title}
        <select disabled={active || busy} value={value} onChange={(e) => change(e.currentTarget.value)}>
          {!choices.some((c) => c.id === value) && (
            <option value={value} disabled>
              {value ? "Indisponível" : "Escolha uma opção"}
            </option>
          )}
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const owners = [
    ...(draft.service ? [{ id: "deal", name: "Responsável pela negociação" }] : []),
    { id: "contact", name: "Responsável pelo contato" },
    ...data.members,
  ];
  const [Icon, title, color, caption] = stages[step];
  const simulationOwner = owners.find((o) => o.id === draft.assignee)?.name;
  const scenarioResults = {
    unsubscribe: [
      ShieldCheck,
      "Envio bloqueado",
      "O contato cancelou a inscrição. O fluxo termina antes do envio.",
      "--amber",
    ],
    click: [
      ListChecks,
      "Tarefa em Meu Dia",
      [draft.title, simulationOwner, journeyDue[draft.due], draft.service].filter(Boolean).join(" · "),
      "--green",
    ],
    skip: [
      Tags,
      "Etiqueta aplicada",
      "“" + details.tag + "” no cadastro do contato. Nenhuma tarefa criada.",
      "--blue",
    ],
  } as const;
  const [ResultIcon, outcome, result, resultColor] = scenarioResults[test ?? "click"];
  const trace = ["Entrada pela etiqueta “" + details.trigger + "”"];
  if (test !== "unsubscribe")
    trace.push(
      "E-mail “" + details.send + "” entregue",
      "Espera de " + delay + " concluída",
      test === "click" ? "Clique registrado" : "Nenhum clique registrado",
    );
  return (
    <section className="panel jyPanel" aria-label="Automação de e-mail marketing">
      <div className="jyTop">
        <div className="jyHead">
          <span className="jyMark">
            <Workflow size={20} />
          </span>
          {data.flows.length > 0 && (
            <select
              value={id}
              aria-label="Selecionar fluxo"
              disabled={edited || busy}
              onChange={(e) => select(data.flows.find((f) => f.id === e.target.value))}
            >
              {!id && <option value="">Novo fluxo</option>}
              {data.flows.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
          {!data.flows.length && <h2>Novo fluxo</h2>}
          <span className={"badge" + (!active ? " amber" : "")}>
            {active ? "Ativo" : !flow ? "Rascunho" : "Pausado"}
          </span>
        </div>
        <div className="jyActions">
          {!!id && (
            <button className="act" type="button" disabled={busy || edited} onClick={() => select()}>
              <Plus size={15} />
              Novo fluxo
            </button>
          )}
          {flow && (
            <button className="act" type="button" disabled={busy || edited} onClick={() => save(true)}>
              {active ? <Pause size={15} /> : <Play size={15} />}
              {active ? "Pausar" : "Ativar"} fluxo
            </button>
          )}
          <button
            className="act green"
            type="button"
            onClick={() => {
              setTest(test ? null : "click");
              focusInspector();
            }}
          >
            {test ? <X size={16} /> : <FlaskConical size={16} />}
            {test ? "Sair do teste" : "Testar fluxo"}
          </button>
        </div>
      </div>
      {error && (
        <div className="jyFoot jyError" role="alert">
          {error}
        </div>
      )}
      {info && (
        <div className="jyFoot" role="status">
          <CircleCheck size={16} />
          {info}
        </div>
      )}
      <div className="jySpace">
        <div className="jyCanvas" role="group" aria-label="Etapas do fluxo">
          <div className="jySteps">{(["trigger", "send", "wait", "condition"] as const).map(node)}</div>
          <div className="jyFork">
            <div className="jyArm">
              <span>Sim</span>
              {node("task")}
            </div>
            <div className="jyArm">
              <span>Não</span>
              {node("tag")}
            </div>
          </div>
        </div>
        <section ref={side} className="jyInspect" aria-label="Configuração da etapa">
          {test ? (
            <>
              <div className="jyInspectTop">
                <span className="jyMark">
                  <FlaskConical size={19} />
                </span>
                <h3>Simular fluxo</h3>
              </div>
              <div className="jyForm">
                <div className="row">
                  <span className="jyAvatar">AR</span>
                  <div>
                    <strong>Ana Ribeiro</strong>
                    <div className="sub">Contato de exemplo</div>
                  </div>
                </div>
                <label className="jyField">
                  Cenário
                  <select value={test} onChange={(e) => setTest(e.target.value as JourneyScenario)}>
                    <option value="click">Clicou no link</option>
                    <option value="skip">Não clicou</option>
                    <option value="unsubscribe">Cancelou a inscrição</option>
                  </select>
                </label>
                <div aria-live="polite" className="jyTrace">
                  {trace.map((t) => (
                    <div key={t}>
                      <CircleCheck size={16} />
                      <span>{t}</span>
                    </div>
                  ))}
                  <div className="jyOutcome" style={tone(resultColor)}>
                    <ResultIcon size={18} />
                    <span>
                      <strong>{outcome}</strong>
                      {result}
                    </span>
                  </div>
                </div>
                {errorForActivation && (
                  <div className="sub">Etapa pendente para ativar o fluxo. {errorForActivation}</div>
                )}
                <div className="sub">Simulação sem envios ou alterações no CRM.</div>
                <button type="button" className="act" onClick={() => setTest(null)}>
                  <ArrowLeft size={15} />
                  Voltar à edição
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="jyInspectTop">
                <span className="jyMark" style={tone(color)}>
                  <Icon size={19} />
                </span>
                <div>
                  <div className="sub">{caption}</div>
                  <h3>{title}</h3>
                </div>
              </div>
              <form
                className="jyForm"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!active) void save();
                }}
              >
                {step === "trigger" && (
                  <>
                    <label className="jyField">
                      Nome do fluxo
                      <input
                        required
                        maxLength={100}
                        value={name}
                        disabled={active || busy}
                        onChange={(e) => {
                          setName(e.target.value);
                          setEdited(true);
                        }}
                      />
                    </label>
                    {field("Etiqueta do contato", draft.tag, data.labels, (tag) => update({ tag }))}
                    {field(
                      "Permitir entrada",
                      String(draft.once),
                      [
                        { id: "true", name: "Uma vez por contato" },
                        { id: "false", name: "A cada nova aplicação" },
                      ],
                      (once) => update({ once: once === "true" }),
                    )}
                    <Note>
                      {!data.labels.length
                        ? "Crie etiquetas em Contatos antes de ativar o fluxo."
                        : "A entrada começa quando a etiqueta é aplicada ao contato no CRM."}
                    </Note>
                  </>
                )}
                {step === "send" && (
                  <>
                    {field("E-mail da campanha", draft.templateId, data.templates, (templateId) =>
                      update({ templateId, tracked: "" }),
                    )}
                    <label className="jyField">
                      Assunto do e-mail
                      <input
                        maxLength={100}
                        value={draft.subject}
                        disabled={active || busy}
                        onChange={(e) => update({ subject: e.target.value })}
                      />
                    </label>
                    {!data.templates.length && (
                      <Note>Salve um modelo com link no Editor para usá-lo aqui.</Note>
                    )}
                    <div className="jyNote">
                      <ShieldCheck size={17} />
                      <span>
                        A cada envio, o CRM confere a permissão de marketing, a validade do endereço e os
                        bloqueios do contato.
                      </span>
                    </div>
                    <Note>O envio respeita o descadastro mesmo depois da entrada no fluxo.</Note>
                  </>
                )}
                {step === "wait" && (
                  <>
                    {field(
                      "Tempo de espera após o envio",
                      String(draft.delay),
                      Object.entries(journeyDelays).map(([id, name]) => ({ id, name })),
                      (delay) => update({ delay: Number(delay) as JourneyConfig["delay"] }),
                    )}
                    <Note>O contato permanece nesta etapa até o fim do intervalo.</Note>
                  </>
                )}
                {step === "condition" && (
                  <>
                    {field(
                      "Clique que conta como interesse",
                      draft.tracked,
                      [
                        { id: "", name: "Qualquer link" },
                        ...(template?.links ?? []).map((l) => ({ id: l.url, name: l.name + " · " + l.url })),
                      ],
                      (tracked) => update({ tracked }),
                    )}
                    <div className="jyNote">
                      <MousePointerClick size={17} />
                      <span>
                        Após {delay}, o CRM verifica o clique no e-mail “{details.send}”. Links de descadastro
                        ficam de fora.
                      </span>
                    </div>
                    <Note>O contato segue apenas um caminho por vez.</Note>
                  </>
                )}
                {step === "task" && (
                  <>
                    <label className="jyField">
                      Título da tarefa
                      <input
                        required
                        maxLength={150}
                        value={draft.title}
                        disabled={active || busy}
                        onChange={(e) => update({ title: e.target.value })}
                      />
                    </label>
                    {field("Responsável", draft.assignee, owners, (assignee) => update({ assignee }))}
                    {field(
                      "Negociação do contato",
                      draft.service,
                      [{ id: "", name: "Sem vínculo" }, ...data.services.map((name) => ({ id: name, name }))],
                      (service) =>
                        update({
                          service,
                          ...(!service && draft.assignee === "deal" ? { assignee: "contact" } : {}),
                        }),
                    )}
                    {field(
                      "Prazo",
                      String(draft.due),
                      journeyDue.map((name, i) => ({ id: String(i), name })),
                      (due) => update({ due: Number(due) }),
                    )}
                    <div className="jyNote">
                      <CalendarCheck size={17} />
                      <span>
                        A tarefa aparece em Meu Dia e na Agenda.{" "}
                        {draft.service &&
                          "O vínculo exige uma única negociação aberta para o serviço escolhido. "}
                        {["deal", "contact"].includes(draft.assignee) &&
                          "Se faltar responsável, a tarefa fica com quem salvou o fluxo."}
                      </span>
                    </div>
                  </>
                )}
                {step === "tag" && (
                  <>
                    {field(
                      "Etiqueta de acompanhamento",
                      draft.follow,
                      data.labels.filter((l) => l.writable && l.id !== draft.tag),
                      (follow) => update({ follow }),
                    )}
                    <Note>
                      A etiqueta é aplicada ao cadastro existente e pode alimentar uma lista dinâmica.
                    </Note>
                  </>
                )}
                {active ? (
                  <Note>Pause o fluxo para editar suas etapas.</Note>
                ) : (
                  <>
                    {edited && flow && history.some((h) => ["queued", "waiting"].includes(h.state)) && (
                      <Note>
                        Ao salvar, as esperas e os envios pendentes da versão anterior serão encerrados.
                      </Note>
                    )}
                    <button className="act green" type="submit" disabled={busy || !edited}>
                      <Check size={16} />
                      {busy ? "Salvando…" : "Salvar etapa"}
                    </button>
                    {edited && (
                      <button className="act" type="button" disabled={busy} onClick={() => select(flow)}>
                        Descartar alterações
                      </button>
                    )}
                  </>
                )}
              </form>
            </>
          )}
        </section>
      </div>
      <div className="jyFoot">
        <ShieldCheck size={16} />
        <span>
          {active
            ? "Somente contatos com permissão de marketing. Descadastros e endereços bloqueados ficam de fora."
            : flow
              ? "Fluxo pausado. Nenhum novo envio será iniciado."
              : "Salve as etapas e ative o fluxo quando estiver pronto."}
        </span>
      </div>
      {flow && (
        <details className="jyLog">
          <summary>
            <History size={16} />
            Histórico do fluxo
          </summary>
          {history.length ? (
            history.map((h) => (
              <div key={h.id} className="jyEvent">
                <b>{h.contact}</b>
                <span>{h.summary}</span>
                <time dateTime={h.createdAt}>{new Date(h.createdAt).toLocaleString("pt-BR")}</time>
              </div>
            ))
          ) : (
            <p>Nenhuma entrada registrada.</p>
          )}
        </details>
      )}
    </section>
  );
}
function Note({ children }: { children: string }) {
  return (
    <div className="jyNote">
      <Info size={17} />
      <span>{children}</span>
    </div>
  );
}
