"use client";
import type { ReactNode } from "react";
import { useState } from "react";
import {
  Bot,
  Check,
  GripVertical,
  Plus,
  ArrowRight,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  tools,
  transfers,
  type Team,
  type Agent,
  type Rule,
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
  agent,
  set,
}: {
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
                permissions: e.target.checked
                  ? [...agent.permissions, key]
                  : agent.permissions.filter((t) => t !== key),
              })
            }
          />
          {tools[key]}
        </label>
      ))}
    </div>
  );
}
export function Editor({
  initial,
  close,
  submit,
}: {
  initial: Agent;
  close: () => void;
  submit: (a: Agent) => void;
}) {
  const [a, set] = useState(initial);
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
      <div className="grid gap-4">
        <div className={grid}>
          {input("name", "Nome")}
          {input("role", "Especialidade")}
          {input("tone", "Tom de voz")}
          {input("model", "Modelo de IA", false, "Padrão da empresa")}
        </div>
        {input(
          "instructions",
          "Instruções de atendimento",
          true,
          "Objetivo, perguntas de qualificação e quando chamar a equipe",
        )}
        {input(
          "knowledge",
          "Conhecimento exclusivo",
          true,
          "Informações sobre serviços, políticas e documentos",
        )}
        <div className={grid}>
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
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={a.enabled}
              onChange={(e) => set({ ...a, enabled: e.target.checked })}
            />
            Disponível para atendimento
          </label>
        </div>
        <h3 className="font-semibold">Permissões no CRM</h3>
        <Permissions agent={a} set={set} />
        <p className={muted}>
          A voz segue as configurações de áudio da empresa. Alterações de
          cadastro, etapa e tarefas exigem aprovação. Agenda, propostas,
          descontos e financeiro são encaminhados para revisão manual.
        </p>
      </div>
    </CrmDialog>
  );
}
export function Rules({
  team,
  options,
  set,
}: {
  team: Team;
  options: Directory;
  set: (team: Team) => void;
}) {
  const agents = team.agents;
  function patch(rule: Rule, change: Partial<Rule>) {
    set({
      ...team,
      rules: team.rules.map((r) => (r === rule ? { ...r, ...change } : r)),
    });
  }
  return (
    <section className={box}>
      <div className={row}>
        <div>
          <h2 className="font-semibold">Regras de atendimento</h2>
          <p className={muted}>
            A menor prioridade numérica é avaliada primeiro. Sem
            correspondência, a equipe assume.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={!agents.length}
          onClick={() =>
            set({
              ...team,
              rules: [
                ...team.rules,
                {
                  id: crypto.randomUUID(),
                  agent: agents[0]!.id,
                  priority: team.rules.length + 1,
                  enabled: true,
                  from: 0,
                  until: 24,
                  keywords: "",
                  channel: "",
                  funnel: "",
                  stage: "",
                },
              ],
            })
          }
        >
          <Plus size={16} />
          Nova regra
        </Button>
      </div>
      {team.rules.map((r) => (
        <div
          key={r.id}
          className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <Select
            label="Agente"
            value={r.agent}
            options={agents}
            set={(agent) => patch(r, { agent })}
          />
          <Select
            label="Conexão"
            blank="Todas com IA"
            value={r.channel}
            options={options.channels}
            set={(channel) => patch(r, { channel })}
          />
          <Select
            label="Funil"
            blank="Todos os funis"
            value={r.funnel}
            options={options.funnels}
            set={(funnel) => patch(r, { funnel, stage: "" })}
          />
          <Select
            label="Etapa"
            blank="Todas as etapas"
            value={r.stage}
            options={options.stages.filter(
              (s) => !r.funnel || s.funnel === r.funnel,
            )}
            set={(stage) => patch(r, { stage })}
          />
          <Field label="Cidade do contato">
            <input
              className={field}
              value={r.city ?? ""}
              placeholder="Todas as cidades"
              onChange={(e) => patch(r, { city: e.target.value })}
            />
          </Field>
          <Field label="Intenções separadas por vírgula">
            <input
              className={field}
              placeholder="Ex. preço, orçamento"
              value={r.keywords}
              onChange={(e) => patch(r, { keywords: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            {(["from", "until"] as const).map((k) => (
              <Field key={k} label={k === "from" ? "Das (h)" : "Até (h)"}>
                <input
                  type="number"
                  min={k === "from" ? 0 : 1}
                  max={k === "from" ? 23 : 24}
                  className={field}
                  value={r[k]}
                  onChange={(e) => patch(r, { [k]: +e.target.value })}
                />
              </Field>
            ))}
          </div>
          <Field label="Prioridade">
            <input
              className={field}
              type="number"
              min="1"
              max="999"
              value={r.priority}
              onChange={(e) => patch(r, { priority: +e.target.value })}
            />
          </Field>
          <div className={row}>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={r.enabled}
                onChange={(e) => patch(r, { enabled: e.target.checked })}
              />
              Ativa
            </label>
            <Button
              variant="ghost"
              aria-label="Remover regra"
              onClick={() =>
                set({ ...team, rules: team.rules.filter((x) => x !== r) })
              }
            >
              <Trash2 size={16} />
            </Button>
          </div>
        </div>
      ))}
    </section>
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
      {!team.links.length && (
        <p className={muted}>Nenhuma transferência configurada.</p>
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
