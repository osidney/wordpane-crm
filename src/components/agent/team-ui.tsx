"use client";
import NextLink from "next/link";
import { specialties, specialtyKeys, type Specialty } from "@/lib/agent-expertise";
import { AgentVoice } from "./agent-voice";
import {verticalCatalog,verticalIds} from "@/lib/verticals";
import { Portrait } from "./portrait";
import { SourcePreview, importDraft, type SourceDraft } from "./source-preview";
import { Retrieval } from "./retrieval";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { Bot, Check, GripVertical, ArrowRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  tools,
  transfers,
  type Team,
  type Agent,
  type Scene,
  type Link,
  type Directory,
  type Option,
} from "@/lib/agent-team";
export const box = "min-w-0 rounded-2xl border bg-card p-4 sm:p-5 shadow-sm";
export const row = "flex flex-wrap items-center justify-between gap-3";
export const grid = "grid gap-3 sm:grid-cols-2";
export const muted = "text-xs leading-5 text-text-2";
export const field =
  "mt-1.5 block w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-sm font-normal text-foreground focus:ring-2 focus:ring-ring";
export const stamp =
  "inline-flex items-center gap-1 rounded-lg bg-brand-tint px-2 py-1 text-xs font-semibold text-brand-text";
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block min-w-0 text-xs font-semibold">
      {label}
      {children}
    </label>
  );
}
export function Select({
  label,
  options,
  value,
  set,
  blank,
}: {
  label: string;
  options: Option[];
  value: string;
  set: (s: string) => void;
  blank?: string;
}) {
  return (
    <Field label={label}>
      <select
        className={field}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {blank && <option value="">{blank}</option>}
        {value && !options.some((o) => o.id === value) && (
          <option value={value}>Indisponível</option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
export function entries(record: Record<string, string>) {
  return Object.entries(record).map(([id, name]) => ({ id, name }));
}
export function Permissions({
  modules,
  agent,
  set,
}: {
  modules?:Directory["businessModules"];
  agent: Agent;
  set: (a: Agent) => void;
}) {
  return (
    <div className={grid}>
      {(Object.keys(tools) as Agent["permissions"]).map((key) => (
        <label
          key={key}
          className="flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs"
        >
          <input
            type="checkbox"
            checked={agent.permissions.includes(key)}
            onChange={(e) =>
              set({
                ...agent,
                policy: e.target.checked
                  ? agent.policy
                  : {
                      ...agent.policy,
                      automatic: agent.policy?.automatic?.filter(
                        (k) => k !== key,
                      ),
                    },
                permissions: e.target.checked
                  ? [...agent.permissions, key]
                  : agent.permissions.filter((t) => t !== key),
              })
            }
          />
          {tools[key]}
        </label>
      ))}
      <details className="rounded-xl border p-3 text-sm sm:col-span-2">
        <summary className="cursor-pointer font-semibold">Consultar módulos do negócio · {agent.policy?.businessModules?.length??0}</summary>
        <p className="my-2 text-xs text-text-2">Autorize o envio ao provedor de IA de informações resumidas dos registros deste contato. A consulta não altera os registros. Habilite operações assistidas caso a equipe possa revisar e confirmar uma ação na conversa. Clínicas, Estéticas e Advocacia exigem o modo Copiloto e revisão humana.</p>
        <div className={grid}>{verticalIds.map(id=>{
          const selected=agent.policy?.businessModules??[];
          const checked=selected.includes(id),available=modules?.includes(id);
          const operations=agent.policy?.businessActions??[];
          const enabled=operations.includes(id);
          const without=operations.filter(v=>v!==id);
          return <div key={id} className="grid gap-2 rounded-lg border p-2 text-xs">
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={checked} disabled={!checked&&!available} onChange={()=>set({...agent,policy:{...agent.policy,businessModules:checked?selected.filter(v=>v!==id):[...selected,id],businessActions:without}})}/>
              {verticalCatalog[id].name}{!available&&" · Inativo"}
            </label>
            {checked && available && <label className="flex items-center gap-2 text-text-2">
              <input type="checkbox" checked={enabled} onChange={()=>set({...agent,policy:{...agent.policy,businessActions:enabled?without:[...operations,id]}})}/>
              Operações com confirmação em {verticalCatalog[id].name}
            </label>}
          </div>;
        })}</div>
      </details>
    </div>
  );
}
export function Editor({
  initial,
  options,
  close,
  submit,
}: {
  initial: Agent;
  options: Directory;
  close: () => void;
  submit: (a: Agent) => void;
}) {
  const [a, set] = useState(initial);
  const [tab, select] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  function input(
    key: "name" | "role" | "model" | "instructions" | "tone" | "knowledge",
    title: string,
    large = false,
    hint = "",
  ) {
    const props = {
      className: field,
      value: a[key],
      placeholder: hint,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => set({ ...a, [key]: e.target.value }),
    };
    return (
      <Field label={title}>
        {large ? (
          <textarea {...props} rows={4} />
        ) : (
          <input {...props} maxLength={160} />
        )}
      </Field>
    );
  }
  return (
    <CrmDialog
      wide
      icon={Bot}
      title={initial.name || "Novo agente"}
      description="Defina a especialidade e os limites de atuação."
      onClose={close}
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button
            disabled={!a.name.trim() || !a.role.trim()}
            onClick={() => submit(a)}
          >
            <Check size={15} />
            Aplicar ao rascunho
          </Button>
        </>
      }
    >
      <div className="agent-editor flex h-[min(38rem,calc(100dvh-15rem))] min-h-52 flex-col gap-4">
        <nav className="wp-section-tabs">
          {[
            "Perfil",
            "Inteligência e voz",
            "Conhecimento",
            "Disponibilidade",
            "Permissões",
          ].map((label, i) => (
            <button
              className={
                "rounded-lg px-3 py-2 text-sm font-semibold " +
                (i === tab
                  ? "bg-card text-brand-text shadow-sm"
                  : "text-text-2")
              }
              key={label}
              aria-pressed={tab === i}
              onClick={() => { if (panel.current) panel.current.scrollTop = 0; select(i); }}
            >
              {label}
            </button>
          ))}
        </nav>
        <div ref={panel} className="grid min-h-0 auto-rows-max content-start gap-4 overflow-y-auto overscroll-contain p-1">
        {tab === 0 && (
          <>
            <div className={grid}>
              {input("name", "Nome")}
              {input("role", "Especialidade")}
              {input("tone", "Tom de voz")}
            </div>
            {input(
              "instructions",
              "Instruções de atendimento",
              true,
              "Objetivo, perguntas de qualificação e quando chamar a equipe",
            )}
          </>
        )}
        {tab === 2 &&
          input(
            "knowledge",
            "Conhecimento exclusivo",
            true,
            "Informações sobre serviços, políticas e documentos",
          )}
        {tab === 1 && (
          <div className={grid}>
            {input("model", "Modelo de IA", false, "Padrão da empresa")}
            <Field label="Custo estimado por resposta (R$)">
              <input
                className={field}
                type="number"
                step=".001"
                min="0"
                value={a.cost}
                onChange={(e) => set({ ...a, cost: Number(e.target.value) })}
              />
            </Field>
          </div>
        )}
        {tab === 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={a.enabled}
              onChange={(e) => set({ ...a, enabled: e.target.checked })}
            />
            Disponível para atendimento
          </label>
        )}
        {tab === 4 && <Permissions modules={options.businessModules} agent={a} set={set} />}
        <Controls tab={tab} a={a} set={set} options={options} />
        </div>
      </div>
    </CrmDialog>
  );
}
export function LeadPriority({
  value,
  change,
}: {
  value: Scene["leadPriority"];
  change: (v: Scene["leadPriority"]) => void;
}) {
  return (
    <Field label="Prioridade da negociação">
      <select
        className={field}
        value={value ?? ""}
        onChange={(e) =>
          change((e.target.value || undefined) as Scene["leadPriority"])
        }
      >
        <option value="">Sem prioridade</option>
        <option value="alta">Alta</option>
        <option value="media">Média</option>
        <option value="baja">Baixa</option>
      </select>
    </Field>
  );
}
export function Flow({
  team,
  options,
  set,
}: {
  team: Team;
  options: Directory;
  set: (t: Team) => void;
}) {
  const [source, pick] = useState("");
  const targets = [...team.agents, { id: "human", name: "Equipe humana" }];
  function connect(target: string, from = source) {
    if (!from || target === from) return;
    set({
      ...team,
      links: [
        ...team.links,
        {
          id: crypto.randomUUID(),
          source: from,
          target,
          mode: "silent",
          keywords: "",
          stage: "",
        },
      ],
    });
    pick("");
  }
  function patch(link: Link, update: Partial<Link>) {
    set({
      ...team,
      links: team.links.map((l) => (l === link ? { ...l, ...update } : l)),
    });
  }
  return (
    <div className={box}>
      <h2 className="font-semibold">Fluxo de transferências</h2>
      <p className={muted}>
        Arraste um agente sobre outro ou toque na origem e depois no destino.
        Apenas uma transferência por mensagem. O destino precisa estar
        disponível na conexão e no horário.
      </p>
      <div className="my-4 flex flex-wrap gap-3 rounded-xl border border-dashed bg-subtle p-4">
        {targets.map((a) => (
          <Button
            key={a.id}
            draggable={a.id !== "human"}
            variant={source === a.id ? "default" : "outline"}
            onDragStart={(e) => {
              e.dataTransfer.setData("text/plain", a.id);
              pick(a.id);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (source) connect(a.id);
            }}
            onClick={() =>
              source && source !== a.id
                ? connect(a.id)
                : pick(a.id === source || a.id === "human" ? "" : a.id)
            }
          >
            {a.id !== "human" && <GripVertical size={15} />}
            {a.name}
          </Button>
        ))}
      </div>
      {!!team.links.length && (
        <div className="mb-4 grid gap-3 rounded-xl border p-3">
          <h3 className="font-semibold">Mapa de atendimento</h3>
          {team.links.map((l) => (
            <div
              key={l.id}
              className="grid min-w-0 items-center gap-2 text-sm sm:grid-cols-[1fr_auto_2fr_auto_1fr]"
            >
              <span className={stamp}>
                {targets.find((t) => t.id === l.source)?.name}
              </span>
              <ArrowRight className="hidden sm:block" size={14} />
              <span className="break-words rounded-lg bg-subtle px-3 py-2">
                {l.keywords || "Defina uma intenção"}
              </span>
              <ArrowRight className="hidden sm:block" size={14} />
              <span className="font-semibold">
                {targets.find((t) => t.id === l.target)?.name}
                <small className="block font-normal">
                  {l.target === "human"
                    ? options.members
                        ?.filter((m) => l.members?.includes(m.id))
                        .map((m) => m.name)
                        .join(", ")
                    : transfers[l.mode]}
                </small>
              </span>
            </div>
          ))}
        </div>
      )}
      {!team.links.length && (
        <p className={muted}>Nenhuma transferência explícita configurada. As regras e os fluxos ainda podem trocar o agente durante a conversa.</p>
      )}
      {team.links.map((l) => (
        <div key={l.id} className="grid gap-3 border-t py-4">
          <div className={row}>
            <strong className="flex items-center gap-3">
              <span className={stamp}>
                {team.agents.find((a) => a.id === l.source)?.name}
              </span>
              <ArrowRight size={16} />
              {targets.find((a) => a.id === l.target)?.name}
            </strong>
            <Button
              aria-label="Excluir transferência"
              variant="ghost"
              onClick={() =>
                set({ ...team, links: team.links.filter((x) => x !== l) })
              }
            >
              <Trash2 size={16} />
            </Button>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            <Field label="Quando identificar">
              <input
                className={field}
                value={l.keywords}
                placeholder="Ex. boleto, segunda via"
                onChange={(e) => patch(l, { keywords: e.target.value })}
              />
            </Field>
            {l.target === "human" && (
              <div className="lg:col-span-2">
                <b>Distribuir entre atendentes</b>
                <p className={muted}>
                  Sem seleção, o responsável atual permanece. Entre os
                  selecionados com acesso, recebe quem tem menos conversas
                  abertas.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {options.members?.map((m) => (
                    <label className="rounded-lg border px-3 py-2" key={m.id}>
                      <input
                        type="checkbox"
                        checked={l.members?.includes(m.id) ?? false}
                        onChange={(e) =>
                          patch(l, {
                            members: e.target.checked
                              ? [...(l.members ?? []), m.id]
                              : l.members?.filter((x) => x !== m.id),
                          })
                        }
                      />{" "}
                      {m.name}
                    </label>
                  ))}
                </div>
              </div>
            )}
            {l.target !== "human" && (
              <>
                <Select
                  label="Tipo de transferência"
                  options={entries(transfers)}
                  value={l.mode}
                  set={(mode) => patch(l, { mode: mode as Link["mode"] })}
                />
                <Select
                  label="Sugerir mudança de etapa"
                  options={options.stages}
                  blank="Manter etapa"
                  value={l.stage}
                  set={(stage) => patch(l, { stage })}
                />
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
type Policy = NonNullable<Agent["policy"]>;
function Controls({
  tab,
  a,
  set,
  options,
}: {
  tab: number;
  a: Agent;
  set: (v: Agent) => void;
  options: Directory;
}) {
  const p = a.policy ?? {};
  const update = (delta: Policy) => set({ ...a, policy: { ...p, ...delta } });
  const [date, setDate] = useState("");
  const [url, setUrl] = useState("");
  const [status, report] = useState("");
  const [loading, wait] = useState(false);
  const docs = p.documents ?? [];
  const [draft, reviewSource] = useState<SourceDraft>();
  async function importSource(source: string | File) {
    wait(true);
    report("Lendo fonte…");
    try {
      const result = await importDraft(source);
      if (docs.length >= 5 && !docs.some((d) => d.name === result.name)) {
        report("Remova uma das cinco fontes antes de importar outra.");
        return;
      }
      reviewSource(result);
      report("");
    } catch (error) {
      report(
        error instanceof Error
          ? error.message
          : "Não foi possível ler a fonte.",
      );
    } finally {
      wait(false);
    }
  }
  function num(
    key: keyof Policy,
    label: string,
    min: number,
    max: number,
    step = 1,
    hint = "Padrão",
  ) {
    return (
      <Field label={label}>
        <input
          type="number"
          className={field}
          min={min}
          max={max}
          step={step}
          value={String(p[key] ?? "")}
          placeholder={hint}
          onChange={(e) =>
            update({
              [key]: e.target.value === "" ? undefined : Number(e.target.value),
            })
          }
        />
      </Field>
    );
  }
  function text(key: keyof Policy, label: string, hint: string) {
    return (
      <Field label={label}>
        <input
          className={field}
          value={String(p[key] ?? "")}
          maxLength={180}
          placeholder={hint}
          onChange={(e) => update({ [key]: e.target.value })}
        />
      </Field>
    );
  }
  async function photo(file: File) {
    try {
      if (file.size > 5000000) throw Error();
      const img = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 112;
      const size = Math.min(img.width, img.height);
      canvas
        .getContext("2d")!
        .drawImage(
          img,
          (img.width - size) / 2,
          (img.height - size) / 2,
          size,
          size,
          0,
          0,
          112,
          112,
        );
      img.close();
      update({ photo: canvas.toDataURL("image/jpeg", 0.85) });
      report("");
    } catch {
      report("Selecione uma imagem de até 5 MB.");
    }
  }
  if (tab === 0)
    return (
      <>
        <div className="flex flex-wrap items-center gap-3">
          <Field label="Foto do agente">
            <input
              className={field}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void photo(f);
              }}
            />
          </Field>
          {(p.photo || (p.template && !p.hidePortrait)) && (
            <>
              <Portrait policy={p} className="size-12 rounded-xl"/>
              <Button variant="ghost" onClick={()=>update({photo:undefined,hidePortrait:true})}>Remover foto</Button>
            </>
          )}
          {p.template && (p.photo || p.hidePortrait) && (
            <Button variant="outline" onClick={()=>update({photo:undefined,hidePortrait:false})}>Restaurar retrato</Button>
          )}
        </div>
        <p role="alert">{status}</p>
        <div className="grid gap-2 rounded-xl border bg-subtle p-3">
          <Field label="Especialidade e método de trabalho">
            <select className={field} value={p.specialty ?? ""} onChange={e=>update({specialty:(e.target.value || undefined) as Specialty | undefined})}>
              <option value="">Usar apenas o perfil configurado</option>
              {specialtyKeys.map(key=><option key={key} value={key}>{specialties[key].label}</option>)}
            </select>
          </Field>
          {p.specialty && <p className="text-sm">{specialties[p.specialty].method}</p>}
          <p className={muted}>O método orienta as respostas sem liberar ações. Teste o perfil no Laboratório antes de publicar.</p>
        </div>
        <div className={grid}>
          {text("department", "Departamento", "Comercial")}
          {text("language", "Idioma", "Português do Brasil")}
          {text("goal", "Objetivo", "Qualificar e identificar a necessidade")}
          {text("greeting", "Apresentação inicial", "Olá, como posso ajudar?")}
        </div>
      </>
    );
  if (tab === 1)
    return (
      <>
        <h3 className="font-semibold">Respostas e memória</h3>
        <div className="grid gap-3 rounded-xl border bg-subtle p-3">
          <label className="flex items-start gap-2">
            <input
              className="mt-1"
              type="checkbox"
              checked={!!p.memory && a.permissions.includes("history")}
              disabled={!a.permissions.includes("history")}
              onChange={(e) => update({ memory: e.target.checked })}
            />
            <span>
              Usar memória aprovada do contato
              <small className={"block " + muted}>
                Requer acesso ao histórico. A equipe revisa e salva o que o
                agente pode lembrar nas próximas conversas.
              </small>
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input
              className="mt-1"
              type="checkbox"
              checked={!!p.split}
              onChange={(e) => update({ split: e.target.checked })}
            />
            <span>
              Dividir respostas longas
              <small className={"block " + muted}>
                Até três mensagens, com pausa entre elas. Respostas por voz e
                pedidos de confirmação continuam inteiros.
              </small>
            </span>
          </label>
          {text(
            "fallbackModel",
            "Modelo alternativo",
            "Identificador de outro modelo do mesmo provedor",
          )}
          <p className={muted}>
            Usado na última tentativa de resposta. Erros de credencial e saldo
            exigem revisão da conexão.
          </p>
        </div>
        <div className={grid}>
          {num(
            "minScore",
            "Nota mínima para publicação automática · 0 a 100",
            0,
            100,
            1,
            "Desativada",
          )}
          {num("temperature", "Criatividade · 0 a 1", 0, 1, 0.1)}
          {num(
            "length",
            "Limite de caracteres · 50 a 2.000",
            50,
            2000,
            1,
            "2.000",
          )}
          {num("history", "Mensagens anteriores · 1 a 40", 1, 40, 1, "16")}
          {num("delay", "Espera adicional em segundos · 0 a 10", 0, 10, 1, "0")}
        </div>
        <p className={muted}>
          A nota mínima exige um teste aprovado do perfil nesta sessão antes de
          publicar com canais automáticos. A memória usa o histórico e o resumo
          da conversa quando autorizados. Respostas acima do limite vão para a
          equipe.
        </p>
        <div className={grid}>
          {num(
            "inputRate",
            "R$ por milhão de tokens de entrada",
            0,
            100000,
            0.01,
          )}
          {num(
            "outputRate",
            "R$ por milhão de tokens de saída",
            0,
            100000,
            0.01,
          )}
        </div>
        <p className={muted}>
          Informe as duas tarifas para estimar o custo pelo consumo informado
          pelo provedor. Na ausência desses dados, vale o custo fixo.
        </p>
        {num(
          "monthlyBudget",
          "Orçamento mensal estimado (R$)",
          0,
          1000000,
          0.01,
          "Sem limite",
        )}
        <p className={muted}>
          Ao atingir a estimativa, os próximos atendimentos automáticos vão para
          a equipe. Informe custos no perfil para acompanhar o uso. Zero
          desativa o limite.
        </p>
        <AgentVoice agent={a} update={update}>
          <div className={grid}>
            {text("voiceId", "ID da voz do provedor", "Voz da empresa")}
            {num("speed", "Velocidade · 0,7 a 1,2", 0.7, 1.2, 0.05, "1")}
          </div>
        </AgentVoice>
      </>
    );
  if (tab === 2)
    return (
      <>
        <div className={grid}>
          <Field label="Página pública">
            <input
              className={field}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
            />
          </Field>
          <Field label="PDF, DOCX ou TXT · até 5 MB">
            <input
              className={field}
              disabled={loading}
              type="file"
              accept=".pdf,.docx,.txt"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importSource(f);
                e.target.value = "";
              }}
            />
          </Field>
        </div>
        <div>
          <Button
            variant="outline"
            disabled={loading || !url.trim()}
            onClick={() => importSource(url.trim())}
          >
            Importar página
          </Button>
        </div>
        <p className={muted}>
          Até cinco fontes por agente. PDFs até a página 60, com até 12 páginas
          digitalizadas por arquivo. Revise os trechos importados e remova dados
          privados. Reimporte o arquivo com o mesmo nome para substituir o
          texto.
        </p>
        <p role="status">{status}</p>
        {draft && (
          <SourcePreview
            source={draft}
            onCancel={() => reviewSource(undefined)}
            onApply={(doc) => {
              update({
                documents: [...docs.filter((d) => d.name !== doc.name), doc],
              });
              reviewSource(undefined);
              setUrl("");
              report("Fonte aplicada ao rascunho.");
            }}
          />
        )}
        {docs.map((d) => (
          <details className="min-w-0 rounded-xl border p-3" key={d.name}>
            <summary className="cursor-pointer break-all font-semibold">
              {d.name}
            </summary>
            <textarea
              aria-label={"Texto de " + d.name}
              className={field}
              rows={6}
              maxLength={30000}
              value={d.body}
              onChange={(e) =>
                update({
                  documents: docs.map((x) =>
                    x === d ? { ...x, body: e.target.value } : x,
                  ),
                })
              }
            />
            <div className="mt-2 flex gap-2">
              {d.name.startsWith("https://") && (
                <Button
                  disabled={loading}
                  variant="outline"
                  onClick={() => importSource(d.name)}
                >
                  Atualizar
                </Button>
              )}
              <Button
                disabled={loading}
                variant="ghost"
                onClick={() =>
                  update({ documents: docs.filter((x) => x !== d) })
                }
              >
                Remover
              </Button>
            </div>
          </details>
        ))}
        <Retrieval agent={a} />
      </>
    );
  if (tab === 3) {
    const days = p.days ?? [0, 1, 2, 3, 4, 5, 6];
    return (
      <>
        <h3 className="font-semibold">Dias de atendimento</h3>
        <div className="flex flex-wrap gap-2">
          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((day, i) => (
            <button
              type="button"
              key={day}
              aria-pressed={days.includes(i)}
              className={
                "rounded-xl border px-4 py-2 font-semibold " +
                (days.includes(i) ? "bg-brand-tint text-brand-text" : "")
              }
              onClick={() =>
                update({
                  days: days.includes(i)
                    ? days.filter((x) => x !== i)
                    : [...days, i],
                })
              }
            >
              {day}
            </button>
          ))}
        </div>
        <p className={muted}>
          Os horários são definidos em Canais e regras. Valem o dia local da
          empresa e as exceções abaixo.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Feriado ou folga">
            <input
              className={field}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Button
            variant="outline"
            disabled={!date}
            onClick={() => {
              update({
                exceptions: [
                  ...new Set([...(p.exceptions ?? []), date]),
                ].sort(),
              });
              setDate("");
            }}
          >
            Adicionar exceção
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {p.exceptions?.map((x) => (
            <button
              className={stamp}
              key={x}
              onClick={() =>
                update({ exceptions: p.exceptions?.filter((v) => v !== x) })
              }
            >
              {x.split("-").reverse().join("/")} ×
            </button>
          ))}
        </div>
        {num(
          "maxTurns",
          "Limite de interações por conversa em 24 horas · 0 a 200",
          0,
          200,
          1,
          "Sem limite",
        )}
        <p className={muted}>
          Ao atingir o limite, a equipe assume o atendimento automático. Use
          zero para desativar o limite.
        </p>
      </>
    );
  }
  const auto = p.automatic ?? [];
  return (
    <>
      <label className="flex items-start gap-3 rounded-xl border bg-brand-tint p-3">
        <input
          className="mt-1"
          type="checkbox"
          checked={!!p.sequence}
          onChange={(e) => update({ sequence: e.target.checked })}
        />
        <span className="font-semibold">
          Permitir sequência de ações
          <small className={"block font-normal " + muted}>
            Até cinco ações. Se uma exigir revisão, a equipe aprova o plano
            completo. Agenda e cobrança continuam separadas. A mudança de etapa
            cancela retornos, por isso essas ações ficam em planos distintos.
          </small>
        </span>
      </label>
      <h3 className="font-semibold">Execução no modo automático</h3>
      <p className={muted}>
        Autorize cada ferramenta acima. Por padrão, a equipe precisa aprovar a
        ação. Na execução automática, o agente pode responder ao registrar a
        ação. Avanços de etapa registram apenas a ação. O follow-up fica para
        revisão antes do envio. Respostas simples podem sair sem aprovação,
        inclusive sobre imagens e documentos autorizados para análise.
        Ações baseadas nesses anexos continuam em revisão.
      </p>
      {(
        [
          "task",
          "followup",
          "qualify",
          "stage",
          "booking",
          "offer",
          "billing",
          "discount",
        ] as const
      ).map((k) => (
        <label key={k} className={row + " rounded-xl border p-3"}>
          {tools[k]}
          <select
            className="rounded-lg border bg-background p-2"
            disabled={!a.permissions.includes(k)}
            value={
              !a.permissions.includes(k)
                ? "off"
                : auto.includes(k)
                  ? "auto"
                  : "review"
            }
            onChange={(e) =>
              update({
                automatic:
                  e.target.value === "auto"
                    ? [...auto, k]
                    : auto.filter((x) => x !== k),
              })
            }
          >
            {!a.permissions.includes(k) && (
              <option value="off">Desativada</option>
            )}
            <option value="review">Com aprovação</option>
            <option value="auto">Automática</option>
          </select>
        </label>
      ))}
      {a.permissions.includes("booking") && (
        <section className="col-span-full space-y-3 rounded-xl border bg-card p-4">
          <h3 className="font-semibold">Agendamentos</h3>
          {options.calendarActive === false && (
            <p role="status" className="rounded-xl border bg-background p-3 text-sm">
              <strong>Agenda inativa.</strong> Ative a Agenda nos módulos do CRM para o agente consultar horários, enviar convites e reservar reuniões.
            </p>
          )}
          <p className={muted}>{auto.includes("booking")
            ? "Em canais automáticos, o agente pode reservar sem aprovação da equipe quando o cliente pedir uma data e hora livres por texto. Exemplo de pedido direto — Agende uma reunião para 25/08 às 14h. Se faltar uma escolha, o agente oferece horários ou o link da agenda."
            : "Para reservar sem aprovação da equipe, selecione Automática em Agendar com confirmação e use o canal em modo Automático."}</p>
          <p className={muted}>A Agenda da empresa define expediente, duração, calendário e Meet. O agente respeita sempre o prazo mais restritivo.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Como oferecer horários">
              <select className={field} value={p.bookingMode ?? "choice"}
                onChange={e => update({ bookingMode: e.target.value as Policy["bookingMode"] })}>
                <option value="text">Somente por mensagem</option>
                <option value="link">Link individual primeiro</option>
                <option value="both">Horários e link</option>
                <option value="choice">Link quando solicitado</option>
              </select>
            </Field>
            <Field label="Anfitrião da reunião">
              <select className={field} value={p.bookingHost ?? ""} onChange={e => update({ bookingHost: e.target.value || undefined })}>
                <option value="">Sem anfitrião fixo</option>
                {options.members?.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
            {a.permissions.includes("stage") && auto.includes("stage") && (
              <Field label="Etapa após a reserva">
                <select className={field} value={p.bookingStage ?? ""} onChange={e => update({ bookingStage: e.target.value || undefined })}>
                  <option value="">Avanço padrão da Agenda</option>
                  {options.stages.filter(s => s.kind === "open" && p.destinations?.includes(s.id)).map(s =>
                    <option key={s.id} value={s.id}>{options.funnels.find(f=>f.id===s.funnel)?.name} · {s.name}</option>)}
                </select>
              </Field>
            )}
            {num("bookingNotice", "Antecedência mínima em horas", 0, 72, 1, "Da Agenda")}
            {num("bookingDays", "Prazo máximo em dias", 1, 60, 1, "Da Agenda")}
            {num("bookingCount", "Sugestões por mensagem", 1, 5, 1, "3")}
          </div>
          <div className={muted}>
            <p>{p.bookingMode === "text" ? "O agente sugere horários e confirma a escolha na conversa, sem enviar links de agendamento."
              : p.bookingMode === "link" ? "O agente envia primeiro o convite individual. Se o cliente pedir horários, continua pela conversa."
              : p.bookingMode === "both" ? "O agente oferece horários junto com o convite individual. Nas próximas consultas, só repete o link se o cliente pedir."
              : "O agente sugere horários na conversa e envia o convite individual quando o cliente pede o link."}</p>
            {p.bookingMode !== "text" && <p className="mt-1">O convite vale por 24 horas e requer Agenda ativa, negociação vinculada e Agenda interna ou Google Agenda. Sem convite, o agente pode sugerir horários se conseguir consultar a agenda.</p>}
          </div>
          {(["bookingReschedule","bookingCancel"] as const).map(key => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!p[key]} onChange={e => update({[key]:e.target.checked})}/>
              {key === "bookingCancel" ? "Permitir cancelamento com código de confirmação" : "Permitir reagendamento com confirmação"}
            </label>
          ))}
          <div className="space-y-1.5 rounded-xl bg-subtle p-3">
            <h4 className="text-sm font-semibold">Confirmação e lembretes</h4>
            <p className={muted}>
              Para definir os avisos na conversa, os botões do WhatsApp e os convites por e-mail,{" "}
              <NextLink href="/settings/modules/calendar#lembretes" target="_blank" rel="noopener"
                className="font-semibold text-brand-text underline underline-offset-2">
                configure as confirmações e os lembretes da Agenda ↗
              </NextLink>
            </p>
            <p className={muted}>
              O responsável pela conversa pode ativar “Reuniões e lembretes” em{" "}
              <NextLink href="/perfil" target="_blank" rel="noopener"
                className="font-semibold text-brand-text underline underline-offset-2">
                Meu perfil → Notificações ↗
              </NextLink>
            </p>
          </div>
        </section>
      )}
      {a.permissions.includes("followup") &&
        num("hours", "Retorno em horas · 1 a 168", 1, 168, 1, "24")}
      {a.permissions.includes("stage") && auto.includes("stage") && (
        <>
          <div className="col-span-full">
            <b>Etapas autorizadas para avanço automático</b>
            <p className={muted}>Libere também o avanço nas regras de IA do funil. O agente só pode avançar para etapas abertas e com os critérios atendidos. Ganhos e perdas ficam com a equipe.</p>
          </div>
          {options.stages.filter(s=>s.kind==="open" || p.destinations?.includes(s.id)).map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                checked={p.destinations?.includes(s.id) ?? false}
                onChange={(e) =>
                  update({
                    destinations: e.target.checked
                      ? [...(p.destinations ?? []), s.id]
                      : p.destinations?.filter((id) => id !== s.id),
                  })
                }
              />{" "}
              {options.funnels.find((f) => f.id === s.funnel)?.name} · {s.name}{s.kind !== "open" && " · indisponível"}
            </label>
          ))}
        </>
      )}
      {auto.includes("billing") && (
        <Field label="Teto da cobrança por oferta (R$)">
          <input
            className={field}
            type="number"
            min={0}
            step=".01"
            value={(p.chargeLimit ?? 0) / 100}
            onChange={(e) =>
              update({ chargeLimit: Math.round(Number(e.target.value) * 100) })
            }
          />
        </Field>
      )}
      {auto.includes("discount") &&
        num(
          "discountPercent",
          "Desconto fixo no rascunho (%) · até 50",
          0,
          50,
          1,
          "0",
        )}
      <p className={muted}>
        Na Agenda, o cliente pode escolher pelo número da opção, pelo dia e horário ou pelo convite disponível.
        A cobrança exige confirmação por código, oferta pré-autorizada, cadastro válido e teto maior que zero.
        Propostas e descontos geram rascunhos de um item do catálogo, sem envio.
        Ative a consulta ao catálogo para essas ações.
      </p>
    </>
  );
}
