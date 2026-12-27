"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { askCrm } from "@/components/ui/ask-crm";
import { SectionPicker } from "../ui/section-picker";
import { AnswerDetails } from "./answer-details";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { useRef, useState, useEffect, type ReactNode } from "react";
import {
  PanelsTopLeft,
  Inbox,
  ChartNoAxesCombined,
  History,
  LayoutTemplate,
  Plug,
  Plus,
  ArrowLeft,
  Globe,
  Eye,
  Send,
  TrendingUp,
  ArrowUpRight,
  Copy,
  Save,
  Palette,
  Workflow,
  Layers,
  Monitor,
  Smartphone,
  Settings2,
  ArrowUp,
  ArrowDown,
  Trash2,
  User,
  Mail,
  Phone,
  Building2,
  IdCard,
  List,
  MessageSquare,
  Calendar,
  CircleDot,
  Type,
  SquareCheck,
  EyeOff,
  Contact,
  Columns3,
  Users,
  CalendarClock,
  ArrowDown as Down,
  Play,
  X,
  Pause,
  Zap,
  Check,
} from "lucide-react";
import {
  labels,
  targets,
  visitor,
  problem,
  type Design,
  type Field,
  type Kind,
} from "@/lib/form-studio";
import type { TeamDirectory } from "@/lib/work-queue";
import { Paper } from "./paper";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { FormVersions } from "./form-versions";
import { FormResults } from "./form-results";
import { sourceLabel } from "@/lib/form-traffic";
import type { FormInsights } from "@/server/forms/insights";
import { FormDirectory, FormStatus } from "./form-directory";
import { defaults, type FormItem as RecordForm, type Stage } from "./directory";
import { Button } from "@/components/ui/button";
import "./studio.css";

const icons = {
  name: User,
  email: Mail,
  phone: Phone,
  company: Building2,
  cpfCnpj: IdCard,
  select: List,
  message: MessageSquare,
  date: Calendar,
  radio: CircleDot,
  text: Type,
  accept: SquareCheck,
  hidden: EyeOff,
};
const kinds = Object.keys(labels) as Kind[];
const templates: [string, Kind[]][] = [
  ["Solicitação de orçamento", ["name", "phone", "email", "select", "message"]],
  ["Agendar demonstração", ["name", "email", "company", "phone", "date"]],
  ["Contato do site", ["name", "email", "message"]],
  ["Inscrição em webinar", ["name", "email", "accept"]],
  ["Pesquisa de satisfação", ["name", "email", "radio", "message"]],
  ["Cadastro de parceiros", ["name", "company", "cpfCnpj", "email", "phone"]],
];
function field(kind: Kind): Field {
  return {
    kind,
    id: crypto.randomUUID(),
    label:
      kind === "select"
        ? "Serviço de interesse"
        : kind === "name"
          ? "Nome completo"
          : kind === "accept"
            ? "Aceito receber comunicações"
            : labels[kind],
    required: ["name", "phone", "email", "select"].includes(kind),
    hint:
      (
        {
          name: "Seu nome completo",
          phone: "(00) 00000-0000",
          email: "voce@empresa.com.br",
          message: "Conte um pouco sobre seu projeto",
        } as Partial<Record<Kind, string>>
      )[kind] || "",
    target:
      kind === "select"
        ? "service"
        : Object.hasOwn(targets, kind)
          ? (kind as Field["target"])
          : "custom",
    choices:
      kind === "radio"
        ? "Ótimo\nBom\nRegular"
        : "Consultoria\nImplantação\nSuporte",
  };
}
const main = [
    "Formulários",
    "Respostas",
    "Resultados",
    "Modelos",
    "Integrações",
  ],
  editor = [
    "Construtor",
    "Aparência",
    "Automações",
    "Publicação",
    "Resultados",
    "Versões",
  ];
const glyphs = [
  PanelsTopLeft,
  Inbox,
  ChartNoAxesCombined,
  LayoutTemplate,
  Plug,
  PanelsTopLeft,
  Palette,
  Workflow,
  Globe,
  ChartNoAxesCombined,
  History,
];
const api = "/api/settings/forms/studio";
function Dialog({
  close,
  children,
}: {
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog className="wf-dialog" ref={ref} onCancel={close}>
      <button aria-label="Fechar" className="wf-close" onClick={close}>
        <X />
      </button>
      {children}
    </dialog>
  );
}
export function Studio({
  initial,
  team,
  stages,
  canOpenPipeline,
  children,
}: {
  initial: RecordForm[];
  team: TeamDirectory;
  stages: Stage[];
  canOpenPipeline: boolean;
  children: ReactNode;
}) {
  const [items, list] = useState(initial),
    [record, open] = useState<RecordForm>(),
    [tab, go] = useState(0),
    [filters, setFilters] = useState(defaults),
    [scope, setScope] = useState(""),
    [modal, show] = useState(""),
    [mobile, narrow] = useState(false),
    [current, choose] = useState(""),
    [step, select] = useState(2),
    [dirty, mark] = useState(false),
    [busy, wait] = useState(false),
    [notice, tell] = useState(""),
    [base, setBase] = useState(""),
    [page, turn] = useState(0);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const drag = useRef(""),
    props = useRef<HTMLDivElement>(null);
  useEffect(() => setBase(location.origin), []);
  const d = record?.draft,
    x = d?.fields.find((f) => f.id === current),
    url = base + "/f/" + record?.id;
  function change(p: Partial<Design>) {
    if (record) {
      open({ ...record, draft: { ...record.draft, ...p } });
      mark(true);
      tell("");
    }
  }
  function update(p: Partial<Field>) {
    if (d)
      change({
        fields: d.fields.map((f) => (f.id === current ? { ...f, ...p } : f)),
      });
  }
  function edit(r: RecordForm, n = 0) {
    open(r);
    setScope("");
    go(n);
    choose(r.draft.fields[1]?.id || r.draft.fields[0]?.id || "");
    select(2);
    mark(!r.id);
    tell("");
    show("");
  }
  function create(title: string, fields: Kind[]) {
    edit({
      id: "",
      revision: 0,
      views: 0,
      total: 0,
      live: false,
      draft: {
        title,
        intro: "Preencha seus dados e nossa equipe entrará em contato.",
        button: title === templates[0]![0] ? "Solicitar orçamento" : "Enviar",
        success: "Recebemos sua solicitação. Obrigado!",
        fields: fields.map(field),
        color: "#007d3b",
        owner: team.current,
        stage: stages[0]?.id || "",
        rotate: false,
        minutes: 1440,
        whatsapp: "",
        greeting: "Olá! Acabei de preencher o formulário.",
        schedule: true,
      },
    });
  }
  function add(f: Field, to = "") {
    if (!d) return;
    const fields = d.fields.filter((a) => a.id !== f.id);
    const n = fields.findIndex((a) => a.id === to);
    fields.splice(n < 0 ? fields.length : n, 0, f);
    change({ fields });
    choose(f.id);
    show("");
  }
  function drop(id: string) {
    const k = drag.current;
    drag.current = "";
    if (!k || k === id) return;
    const f =
      d?.fields.find((a) => a.id === k) ??
      (kinds.includes(k as Kind) ? field(k as Kind) : null);
    if (f) add(f, id);
  }
  function move(by: number) {
    if (!x || !d) return;
    const fields = [...d.fields],
      i = fields.indexOf(x);
    if (!fields[i + by]) return;
    fields.splice(i, 1);
    fields.splice(i + by, 0, x);
    change({ fields });
  }
  async function removeForm({ id, revision, total, draft, live }: RecordForm) {
    if (busy) return;
    const warning = [
      `Excluir definitivamente o formulário “${draft.title}”?`,
      live && "O link e as incorporações em sites deixarão de funcionar.",
      total > 0 && `Respostas que serão apagadas: ${total}.`,
      "Os contatos e as negociações permanecerão no CRM.",
    ].filter(Boolean).join("\n\n");
    if (!(await askCrm({title:"Excluir formulário?", message:warning, confirmLabel:"Excluir formulário", tone:"danger"}))) return;
    wait(true);
    tell("");
    try {
      const res = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id, revision, total }),
      });
      const data = await res.json();
      if (!res.ok || data.id !== id)
        return tell(data.error?.message || "Falha ao excluir o formulário.");
      list((rows) => rows.filter((row) => row.id !== id));
      if (scope === id) setScope("");
      tell("Formulário excluído.");
    } catch {
      tell("Não foi possível confirmar a exclusão. Atualize a página.");
    } finally {
      wait(false);
    }
  }
  async function save(action: "save" | "pause" | "publish" = "save") {
    if (!record || !d || busy) return;
    if (action === "publish" && problem(d)) return tell(problem(d));
    wait(true);
    tell("");
    try {
      const res = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: record.id || undefined,
          revision: record.revision,
          action,
          draft: d,
        }),
      });
      const data = await res.json();
      if (!res.ok) return tell(data.error?.message || "Falha ao salvar.");
      const next = {
        ...record,
        ...data,
        draft: {
          ...d,
          paused: action === "pause" || (action === "save" && !!d.paused),
        },
      };
      list([next, ...items.filter((a) => a.id !== next.id)]);
      open(next);
      mark(false);
      tell(
        action === "save"
          ? "Rascunho salvo."
          : action === "pause"
            ? "Formulário pausado."
            : "Formulário publicado.",
      );
      if (action === "publish") go(3);
    } catch {
      tell("Falha de conexão. Tente novamente.");
    } finally {
      wait(false);
    }
  }
  const palette = (
    <div className="wf-palette">
      {kinds.map((k) => {
        const I = icons[k];
        return (
          <button
            key={k}
            draggable
            onDragStart={() => (drag.current = k)}
            onDragEnd={() => (drag.current = "")}
            onClick={() => add(field(k))}
          >
            <I />
            {labels[k]}
          </button>
        );
      })}
    </div>
  );
  const stage = stages.find((s) => s.id === d?.stage);
  const actions = d
    ? ([
        [Zap, "Formulário enviado", d.title],
        [
          Contact,
          "Cadastrar ou atualizar contato",
          "Identificar por WhatsApp e e-mail",
        ],
        [
          Columns3,
          "Criar negociação",
          stage ? stage.funnel + " → " + stage.name : "Primeira etapa aberta",
        ],
        [
          Users,
          "Atribuir responsável",
          d.rotate
            ? "Rodízio da equipe"
            : team.members.find((m) => m.id === d.owner)?.name,
        ],
        [
          MessageSquare,
          "Continuar no WhatsApp",
          d.whatsapp ? "Botão após o envio" : "Sem botão",
        ],
        [
          CalendarClock,
          "Agendar retorno",
          d.schedule
            ? "Próxima ação em " + d.minutes + " min"
            : "Sem agendamento",
        ],
      ] as const)
    : [];
  const selection = items.find((item) => item.id === scope);
  const subject = record ?? selection;
  const group = subject ? [subject] : items;
  const total = group.reduce((n, r) => n + r.total, 0);
  const views = group.reduce((n, r) => n + r.views, 0);
  const metrics = (
    <MetricGrid>
      {subject ? (
        <Metric icon={Layers} label="Campos" value={subject.draft.fields.length} />
      ) : (
        <Metric icon={Globe} label="Publicados" value={items.filter((item) => item.live).length.toLocaleString("pt-BR")} />
      )}
      <Metric icon={Eye} tone="blue" label="Visualizações" value={views.toLocaleString("pt-BR")} />
      <Metric icon={Send} tone="teal" label="Respostas" value={total.toLocaleString("pt-BR")} />
      <Metric icon={TrendingUp} tone="amber" label="Conversão"
        value={views ? (total / views).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 }) : "—"} />
    </MetricGrid>
  );
  const tabs = record ? editor : main;
  function changeTab(index: number) {
    go(index);
    tell("");
    if (!record && index !== 1 && index !== 2) setScope("");
  }
  const reportFilter = !record && (tab === 1 || tab === 2) && items.length > 0 && (
    <div className="wf-report-filter">
      <h2>{tab === 1 ? "Respostas" : "Resultados"}</h2>
      <select value={scope} aria-label="Filtrar por formulário" onChange={(e) => setScope(e.target.value)}>
        <option value="">Todos os formulários e integrações</option>
        {items.map((item) => <option value={item.id} key={item.id}>{item.draft.title}</option>)}
      </select>
      {selection && <button type="button" onClick={() => changeTab(0)}><ArrowLeft />Voltar à lista</button>}
    </div>
  );
  const preview = d && <Paper design={visitor(d)} />;
  return (
    <div className="wf-scroll">
      <div className="wf-layout">
        {record && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="wf-back justify-self-start"
            disabled={busy}
            onClick={async () => {
              if (!dirty || (await askCrm({title:"Descartar alterações?", message:"Descartar alterações não salvas?", confirmLabel:"Descartar e voltar", tone:"warning"}))) {
                open(undefined);
                mark(false);
                go(0);
                tell("");
              }
            }}
          >
            <ArrowLeft aria-hidden />
            Voltar aos formulários
          </Button>
        )}
        <div className="wp-workbar">
          <PageHeader icon={PanelsTopLeft} title={d?.title || "Formulários"}
            description={record ? <FormStatus item={record} /> : "Crie formulários, acompanhe as respostas e veja quais contatos viraram negócios."}
            actions={record ? (
              <>
                <Button variant="outline" onClick={() => show("preview")}><Eye size={16} />Visualizar</Button>
                <Button variant="outline" disabled={busy} onClick={() => save()}><Save size={16} />Salvar</Button>
                <Button disabled={busy} onClick={() => save("publish")}>
                  <Globe size={16} />{record.live ? "Publicar alterações" : "Publicar"}
                </Button>
              </>
            ) : (
              <>
                {tab !== 3 && <Button variant="outline" onClick={() => changeTab(3)}><LayoutTemplate size={16} />Usar modelo</Button>}
                <Button onClick={() => show("new")}><Plus size={16} />Novo formulário</Button>
              </>
            )}
          />
        <SectionPicker<number> label={record ? "Seção do editor" : "Área de formulários"} value={tab}
          options={tabs.map((label,value)=>({label,value,icon:glyphs[value+(record ? 5 : 0)]!}))}
          onChange={changeTab}>
          <nav className="wp-section-tabs" aria-label={record ? "Editor de formulário" : "Formulários"}>
            {tabs.map((t, n) => {
              const I = glyphs[n + (record ? 5 : 0)]!;
              return <button aria-pressed={tab === n} className={tab === n ? "active" : ""}
                key={t} onClick={() => changeTab(n)}><I />{t}</button>;
            })}
          </nav>
        </SectionPicker>
        </div>
        <div className="wf">
        {notice && (
          <div role="status" className="wf-note">
            {notice}
          </div>
        )}
        <fieldset disabled={busy} className="wf-stack">
          {!record && tab === 0 && (
            <>
              {metrics}
              <FormDirectory items={items} team={team} stages={stages}
                page={page} turn={turn} filters={filters} changeFilters={setFilters}
                edit={edit} remove={removeForm} models={() => changeTab(3)}
                report={(id, next) => { setScope(id); changeTab(next); }} />
            </>
          )}
          {!record && tab === 3 && (
            <div className="wf-models">
              {templates.map(([name, fields]) => (
                <button key={name} onClick={() => create(name, fields)}>
                  <i>
                    <LayoutTemplate />
                  </i>
                  <strong>{name}</strong>
                  <small>{fields.map((k) => labels[k]).join(" · ")}</small>Usar
                  modelo →
                </button>
              ))}
            </div>
          )}
          {!record && tab === 4 && (
            <div className="wf-card wf-pad">{children}</div>
          )}
          {reportFilter}
          {!record && tab === 1 && <Answers key={scope} id={selection?.id} canOpenPipeline={canOpenPipeline} />}
          {((record && tab === 4) || (!record && tab === 2)) && (
            <>
              {metrics}
              {record && !record.id ? (
                <p>Salve o formulário antes de acompanhar os resultados.</p>
              ) : (
                <Answers key={subject?.id} id={subject?.id} results canOpenPipeline={canOpenPipeline}
                  compare={record ? () => changeTab(5) : selection ? () => edit(selection, 5) : undefined} />
              )}
            </>
          )}
          {record && d && tab === 0 && (
            <div className="wf-editor">
              <section className="wf-card wf-tools">
                <h3>
                  <Layers />
                  Campos disponíveis
                </h3>
                {palette}
                <p className="wf-pad">
                  Clique ou arraste um campo para o formulário.
                </p>
              </section>
              <section className="wf-card">
                <div className="wf-bar">
                  <h2 className="grow">Prévia do formulário</h2>
                  <button
                    title="Computador"
                    className={!mobile ? "active" : ""}
                    onClick={() => narrow(false)}
                  >
                    <Monitor />
                  </button>
                  <button
                    title="Celular"
                    className={mobile ? "active" : ""}
                    onClick={() => narrow(true)}
                  >
                    <Smartphone />
                  </button>
                </div>
                <div
                  className="wf-canvas"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    drop("");
                  }}
                >
                  <div style={{ maxWidth: mobile ? 365 : 620, margin: "auto" }}>
                    <Paper
                      design={visitor(d)}
                      edit={{
                        active: current,
                        drag: (k) => (drag.current = k),
                        drop,
                        choose: (k) => {
                          choose(k);
                          if (innerWidth < 930)
                            props.current?.scrollIntoView({
                              behavior: "smooth",
                            });
                        },
                        pick: () => show("pick"),
                      }}
                    />
                  </div>
                </div>
              </section>
              <div className="wf-card" ref={props}>
                <h3>
                  <Settings2 />
                  Configurar campo
                </h3>
                <div className="wf-pad wf-stack">
                  {x ? (
                    <>
                      <b>{labels[x.kind]}</b>
                      <label>
                        Rótulo
                        <input
                          maxLength={60}
                          value={x.label}
                          onChange={(e) => update({ label: e.target.value })}
                        />
                      </label>
                      <label>
                        {x.kind === "hidden"
                          ? "Valor fixo"
                          : "Texto de exemplo"}
                        <input
                          value={x.hint}
                          onChange={(e) => update({ hint: e.target.value })}
                        />
                      </label>
                      {["select", "radio"].includes(x.kind) && (
                        <label>
                          Opções (uma por linha)
                          <textarea
                            rows={4}
                            value={x.choices}
                            onChange={(e) =>
                              update({ choices: e.target.value })
                            }
                          />
                        </label>
                      )}
                      <label>
                        <input
                          type="checkbox"
                          checked={x.required}
                          onChange={(e) =>
                            update({ required: e.target.checked })
                          }
                        />{" "}
                        Campo obrigatório
                      </label>
                      <label>
                        Vincular ao CRM
                        <select
                          value={x.target}
                          onChange={(e) =>
                            update({
                              target: e.target.value as Field["target"],
                            })
                          }
                        >
                          {Object.entries(targets).map(([k, t]) => (
                            <option key={k} value={k}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="wf-row">
                        <button
                          title="Mover para cima"
                          onClick={() => move(-1)}
                        >
                          <ArrowUp />
                        </button>
                        <button
                          title="Mover para baixo"
                          onClick={() => move(1)}
                        >
                          <ArrowDown />
                        </button>
                        <button
                          title="Duplicar campo"
                          onClick={() =>
                            add({
                              ...x,
                              id: crypto.randomUUID(),
                              target: "custom",
                              label: x.label + " (2)",
                            })
                          }
                        >
                          <Copy />
                        </button>
                        <button
                          title="Excluir campo"
                          onClick={() => {
                            change({ fields: d.fields.filter((a) => a !== x) });
                            choose("");
                          }}
                        >
                          <Trash2 color="#d84747" />
                        </button>
                      </div>
                    </>
                  ) : (
                    <p>Escolha um campo na prévia.</p>
                  )}
                  {d.fields
                    .filter((f) => f.kind === "hidden")
                    .map((f) => (
                      <button key={f.id} onClick={() => choose(f.id)}>
                        <EyeOff />
                        {f.label}
                      </button>
                    ))}
                </div>
              </div>
            </div>
          )}
          {record && d && tab === 1 && (
            <div className="wf-duo">
              <section className="wf-card wf-canvas">{preview}</section>
              <div className="wf-card">
                <h3>
                  <Palette />
                  Aparência
                </h3>
                <div className="wf-pad wf-stack">
                  {(
                    [
                      ["title", "Nome do formulário"],
                      ["intro", "Descrição"],
                      ["button", "Texto do botão"],
                      ["color", "Cor do botão"],
                      ["success", "Mensagem de confirmação"],
                    ] as const
                  ).map(([k, t]) => (
                    <label key={k}>
                      {t}
                      <input
                        type={k === "color" ? "color" : "text"}
                        value={d[k]}
                        onChange={(e) => change({ [k]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
          {record && d && tab === 2 && (
            <div className="wf-duo">
              <section className="wf-card">
                <div className="wf-bar">
                  <h2 className="grow">Após o preenchimento</h2>
                  <button onClick={() => show("simulate")}>
                    <Play />
                    Simular fluxo
                  </button>
                </div>
                <div className="wf-canvas">
                  {actions.map(([I, t, v], i) => (
                    <div key={t}>
                      {i > 0 && <Down className="wf-down" />}
                      <button
                        className={"wf-action " + (step === i ? "active" : "")}
                        onClick={() => select(i)}
                      >
                        <i>
                          <I />
                        </i>
                        <span className="grow">
                          {t}
                          <small>{v}</small>
                        </span>
                        <span
                          className={
                            "wf-tag " +
                            ((i === 4 && !d.whatsapp) ||
                            (i === 5 && !d.schedule)
                              ? ""
                              : "on")
                          }
                        >
                          {i === 0
                            ? "Gatilho"
                            : (i === 4 && !d.whatsapp) ||
                                (i === 5 && !d.schedule)
                              ? "Inativa"
                              : "Ativa"}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              </section>
              <section className="wf-card">
                <h3>
                  <Settings2 />
                  Configurar ação
                </h3>
                <div className="wf-pad wf-stack">
                  <b>{actions[step]?.[1]}</b>
                  {step === 0 && (
                    <p>
                      O fluxo começa após validar os campos e descartar envios
                      duplicados.
                    </p>
                  )}
                  {step === 1 && (
                    <p>
                      Se o WhatsApp e o e-mail apontarem para contatos
                      diferentes, revise o envio em Integrações.
                    </p>
                  )}
                  {step === 2 && (
                    <>
                      <label>
                        Funil de vendas
                        <select
                          value={stage?.fid || ""}
                          onChange={(e) =>
                            change({
                              stage:
                                stages.find((a) => a.fid === e.target.value)
                                  ?.id || "",
                            })
                          }
                        >
                          <option value="">Principal</option>
                          {Array.from(
                            new Map(stages.map((a) => [a.fid, a.funnel])),
                          ).map(([id, name]) => (
                            <option value={id} key={id}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Etapa de entrada
                        <select
                          value={d.stage}
                          onChange={(e) => change({ stage: e.target.value })}
                        >
                          {!stage && (
                            <option value="">Primeira etapa aberta</option>
                          )}
                          {stages
                            .filter((s) => s.fid === stage?.fid)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <p>
                        Se o contato já tiver uma negociação, o CRM preserva a
                        etapa e registra o novo pedido.
                      </p>
                    </>
                  )}
                  {step === 3 && (
                    <>
                      <label>
                        <input
                          type="checkbox"
                          checked={d.rotate}
                          onChange={(e) => change({ rotate: e.target.checked })}
                        />{" "}
                        Rodízio entre os membros da equipe
                      </label>
                      <label>
                        Responsável pela próxima ação
                        <select
                          value={d.owner}
                          onChange={(e) => change({ owner: e.target.value })}
                        >
                          {team.members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p>
                        O responsável fixo também atende os casos que exigem
                        revisão.
                      </p>
                    </>
                  )}
                  {step === 4 && (
                    <>
                      <p>
                        O visitante pode iniciar a conversa após enviar o
                        formulário. Deixe o número vazio para ocultar o botão.
                      </p>
                      <label>
                        WhatsApp da empresa com DDI
                        <input
                          inputMode="tel"
                          value={d.whatsapp}
                          onChange={(e) =>
                            change({
                              whatsapp: e.target.value.replace(/\D/g, ""),
                            })
                          }
                        />
                      </label>
                      <label>
                        Mensagem do visitante
                        <textarea
                          value={d.greeting}
                          onChange={(e) => change({ greeting: e.target.value })}
                        />
                      </label>
                    </>
                  )}
                  {step === 5 && (
                    <>
                      <label>
                        <input
                          type="checkbox"
                          checked={d.schedule}
                          onChange={(e) =>
                            change({ schedule: e.target.checked })
                          }
                        />{" "}
                        Criar próxima ação no funil de vendas
                      </label>
                      <label>
                        Prazo em minutos
                        <input
                          type="number"
                          min="1"
                          max="10080"
                          value={d.minutes}
                          onChange={(e) =>
                            change({ minutes: Number(e.target.value) })
                          }
                        />
                      </label>
                      <p>Uma ação já agendada será preservada.</p>
                    </>
                  )}
                  <button className="primary" onClick={() => save()}>
                    <Save />
                    Salvar automação
                  </button>
                </div>
              </section>
            </div>
          )}
          {record && tab === 5 && (
            <FormVersions key={record.id + ":" + record.revision} id={record.id} draft={record.draft}
              team={team} stages={stages} compareDraft={dirty || !!record.hasChanges}
              onResults={() => changeTab(4)} />
          )}
          {record && tab === 3 && (
            <section className="wf-card">
              <h3>
                <Globe />
                Publicação
              </h3>
              <div className="wf-pad wf-stack">
                {record.live ? (
                  <>
                    <p>
                      Os links usam a última versão publicada. Alterações salvas
                      como rascunho permanecem privadas.
                    </p>
                    <a href={url} target="_blank" rel="noreferrer">
                      Abrir formulário publicado ↗
                    </a>
                    {Object.entries({
                      "Link público": url,
                      Iframe:
                        '<iframe src="' +
                        url +
                        '" title="Formulário" style="width:100%;height:780px;border:0"></iframe>',
                      JavaScript:
                        '<script src="' +
                        base +
                        '/formulario.js" data-form="' +
                        record.id +
                        '"></script>',
                      "Pop-up":
                        '<script src="' +
                        base +
                        '/formulario.js" data-form="' +
                        record.id +
                        '" data-popup="Abrir formulário"></script>',
                    }).map(([t, v]) => (
                      <div className="wf-row" key={t}>
                        <label className="grow">
                          {t}
                          <input
                            readOnly
                            onFocus={(e) => e.target.select()}
                            value={v}
                          />
                        </label>
                        <button
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(v);
                              tell("Copiado.");
                            } catch {
                              tell("Selecione e copie o código manualmente.");
                            }
                          }}
                        >
                          <Copy />
                          Copiar
                        </button>
                      </div>
                    ))}
                    <button
                      onClick={async () => {
                        if (
                          (await askCrm({title:"Interromper envios?", message:"Interromper novos envios em todos os sites?", confirmLabel:"Interromper envios", tone:"warning"}))
                        )
                          save("pause");
                      }}
                    >
                      <Pause />
                      Pausar formulário
                    </button>
                  </>
                ) : (
                  <p>
                    Publique o formulário para liberar o link e os códigos de
                    incorporação.
                  </p>
                )}
              </div>
            </section>
          )}
        </fieldset>
        {modal && (
          <Dialog close={() => show("")}>
            {modal === "new" ? (
              <form
                className="wf-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  create(
                    String(new FormData(e.currentTarget).get("title")).trim(),
                    ["name", "phone", "email"],
                  );
                }}
              >
                <h2>Novo formulário</h2>
                <label>
                  Nome do formulário
                  <input
                    required
                    name="title"
                    maxLength={100}
                    placeholder="Ex. Pedido de orçamento"
                  />
                </label>
                <button type="submit" className="primary">
                  Criar formulário
                </button>
                <button
                  type="button"
                  onClick={() => {
                    show("");
                    go(3);
                  }}
                >
                  Escolher modelo
                </button>
              </form>
            ) : modal === "preview" ? (
              preview
            ) : modal === "pick" ? (
              palette
            ) : (
              <div className="wf-stack">
                <h2>Simular fluxo</h2>
                {actions.map(([, t, v], i) => (
                  <div className="wf-row" key={t}>
                    {(i === 4 && !d?.whatsapp) || (i === 5 && !d?.schedule) ? (
                      <Pause />
                    ) : (
                      <Check />
                    )}
                    {t} · {v}
                  </div>
                ))}
                <p>Nenhum dado foi enviado.</p>
              </div>
            )}
          </Dialog>
        )}
        </div>
      </div>
    </div>
  );
}
type Answer = {
  id: string;
  title: string;
  at: string;
  name: string;
  lead: string | null;
  source: string | null;
  version: number | null;
  details: Record<string, unknown>;
};
function Answers({ id, results, canOpenPipeline, compare }: { id?: string; results?: boolean; canOpenPipeline: boolean; compare?: () => void }) {
  const [page, turn] = useState(0),
    [data, set] = useState<FormInsights & {
      rows: Answer[];
      more: boolean;
    }>(),
    [error, fail] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    fail(false);
    set(undefined);
    fetch(api + "?page=" + page + (id ? "&id=" + encodeURIComponent(id) : "") + (results ? "" : "&rowsOnly=1"), { signal: c.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const next = await r.json();
        if (!c.signal.aborted) set(next);
      })
      .catch(() => {
        if (!c.signal.aborted) fail(true);
      });
    return () => c.abort();
  }, [page, id, attempt, results]);
  return (
    <section className="wf-card">
      <h3>
        <Inbox />
        {results ? "Resultados dos formulários" : "Respostas recebidas"}
      </h3>
      <div className="wf-pad wf-stack">
        {!id && results && <p>Os indicadores acima consideram apenas formulários visuais. Os negócios abaixo incluem também integrações.</p>}
        {results && data && (
          <>
            <FormResults data={data} sales={canOpenPipeline} compare={compare} />
            <h2>Respostas recebidas</h2>
          </>
        )}
        {error
          ? <EmptyState icon={Inbox} title="Não foi possível carregar as respostas." action={<button onClick={() => retry((n) => n + 1)}>Tentar novamente</button>} />
          : !data
            ? "Carregando…"
            : !data.rows.length
              ? <EmptyState icon={Inbox} title="Ainda não há respostas" description="Os envios recebidos vão aparecer aqui." />
              : data.rows.map((r) => (
                  <details className="wf-answer" key={r.id}>
                    <summary>
                      <span className="wf-answer-name">{r.name}</span>
                      <span className="wf-answer-title">{r.title}
                        <small>{sourceLabel(r.source)}{r.version ? " · V" + r.version : ""}</small>
                      </span>
                      <time dateTime={r.at}>{new Date(r.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</time>
                      <span className="wf-tag" data-state={r.lead ? "Publicado" : undefined}>
                        {r.lead ? "Vinculada" : "Sem vínculo"}
                      </span>
                    </summary>
                    <AnswerDetails value={r.details} />
                    {r.lead && canOpenPipeline && (
                      <a className="wf-open-lead" target="_blank" rel="noopener noreferrer" href={"/pipeline?oferta=" + encodeURIComponent(r.lead)}>
                        Abrir negociação <ArrowUpRight aria-hidden />
                      </a>
                    )}
                  </details>
                ))}
        {data && (page > 0 || data.more) && <div className="wf-row">
          <PageControls page={page + 1}
            previous={<button disabled={!page} onClick={() => turn(page - 1)}><PageLeft aria-hidden/><span>Anterior</span></button>}
            next={<button disabled={!data?.more} onClick={() => turn(page + 1)}><span>Próxima</span><PageRight aria-hidden/></button>} />
        </div>}
      </div>
    </section>
  );
}
