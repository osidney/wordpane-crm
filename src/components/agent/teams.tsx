"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState } from "react";
import {
  Users,
  Plus,
  ArrowRight,
  Copy,
  LibraryBig,
  Trash2,
  Pencil,
  ArrowLeft,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import type { Team, GroupSnapshot, Agent, Directory } from "@/lib/agent-team";
import {
  snapshot,
  duplicateGroup,
  applyGroup,
  savePrivate,
  omitGroup,
} from "@/lib/agent-groups";
import { connected } from "@/lib/agent-install";
import { templates } from "@/lib/agent-catalog";
import { reviewFlow } from "@/lib/agent-flow-review";
import {
  box,
  grid,
  row,
  field,
  Field,
  Select,
  stamp,
  muted,
  Editor,
  Flow,
} from "./team-ui";
import { FlowBuilder } from "./flow-builder";

type Props = { team: Team; options: Directory; change: (next: Team) => void };
const uid = () => crypto.randomUUID();
const lab = { id: "test", name: "Somente laboratório" };
export function Teams({ newAgent, team, options, change }: Props & {newAgent:()=>void}) {
  const [draft, edit] = useState<GroupSnapshot>();
  const [privateView, toggle] = useState(false);
  const [query, search] = useState("");
  const [page, go] = useState(0);
  const [removing, remove] = useState<string>();
  const [notice, say] = useState("");
  const groups = team.groups ?? [];
  const items = privateView ? (team.library ?? []) : groups;
  const filtered = items.filter((t) =>
    (t.name + " " + t.goal).toLowerCase().includes(query.toLowerCase().trim()),
  );
  const last = Math.max(0, Math.ceil(filtered.length / 9) - 1);
  const index = Math.min(page, last);
  function open(item?: GroupSnapshot) {
    say("");
    edit(
      item ?? {
        id: uid(),
        name: "",
        goal: "",
        agents: [],
        rules: [],
        links: [],
      },
    );
  }
  function save(next: Team) {
    change(next);
    edit(undefined);
    toggle(false);
    go(0);
    search("");
    say(
      "Equipe aplicada ao rascunho. Confira a ordem global das regras e teste no Laboratório antes de publicar.",
    );
  }
  return (
    <section className="grid min-w-0 gap-4">
      <div className={row}>
        <div className="min-w-0 flex-[1_1_19rem]">
          <h2 className="text-lg font-bold">Minhas equipes</h2>
          <p className={muted}>
            Organize especialistas e distribua atendimentos entre equipes. A
            publicação é conjunta.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={newAgent}><Plus size={16}/>Novo agente</Button>
        <Button onClick={() => open()}>
          <Plus size={16} />
          Criar equipe
        </Button></div>
      </div>
      <div className={row}>
        <div className="flex flex-wrap gap-1 rounded-xl bg-subtle p-1">
          {["Equipes", "Biblioteca privada"].map((x, i) => (
            <Button
              key={x}
              size="sm"
              aria-pressed={privateView === !!i}
              variant={privateView === !!i ? "outline" : "ghost"}
              onClick={() => {
                toggle(!!i);
                search("");
                go(0);
                say("");
              }}
            >
              {x} ({i ? (team.library?.length ?? 0) : groups.length})
            </Button>
          ))}
        </div>
        <input
          className={field + " sm:max-w-xs"}
          type="search"
          aria-label="Pesquisar equipes"
          value={query}
          placeholder="Pesquisar equipes"
          onChange={(e) => {
            search(e.target.value);
            go(0);
          }}
        />
      </div>
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-brand-tint p-3 text-sm text-brand-text"
        >
          {notice}
        </p>
      )}
      {!filtered.length && (
        <div className={box + " text-center"}>
          <Users className="mx-auto mb-2 text-brand-text" />
          <strong>
            {query
              ? "Nenhuma equipe encontrada"
              : privateView
                ? "Sua biblioteca está vazia"
                : "Monte sua primeira equipe"}
          </strong>
          <p className={muted}>
            {query
              ? "Tente outro nome."
              : privateView
                ? "Salve uma equipe como modelo para reutilizá-la nesta empresa."
                : "Use agentes do zero, da biblioteca ou já cadastrados. Seus agentes e fluxos atuais permanecem disponíveis."}
          </p>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {filtered.slice(index * 9, index * 9 + 9).map((item) => {
          const data = "rules" in item ? item : snapshot(team, item);
          return (
            <div
              className={box + " flex flex-col gap-3 break-words"}
              key={item.id}
            >
              <div className="flex items-center gap-3">
                <span className={stamp + " p-2"}>
                  <Users size={18} />
                </span>
                <strong className="min-w-0">{item.name}</strong>
              </div>
              <p className={muted}>{item.goal}</p>
              <div className="flex flex-wrap gap-2">
                {data.agents.map((a, i) => (
                  <span className={stamp + " max-w-full truncate"} key={a.id}>
                    {i === 0 ? "Entrada · " : ""}
                    {a.name}
                  </span>
                ))}
              </div>
              <p className={muted}>
                {data.rules.length} regras · {data.links.length} transferências
              </p>
              <div className="mt-auto flex flex-wrap gap-2 border-t pt-3">
                {!privateView && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => open(data)}
                  >
                    <Pencil size={14} />
                    Editar
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={privateView ? "default" : "outline"}
                  onClick={() => open(duplicateGroup(data, team.agents))}
                >
                  <Copy size={14} />
                  {privateView ? "Usar modelo" : "Duplicar"}
                </Button>
                {!privateView && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      try {
                        change(savePrivate(team, data));
                        say(
                          "Modelo salvo no rascunho da biblioteca privada. Publique para conservar a cópia.",
                        );
                      } catch (e) {
                        say((e as Error).message);
                      }
                    }}
                  >
                    <LibraryBig size={14} />
                    Salvar modelo
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => remove(item.id)}
                >
                  <Trash2 size={14} />
                  Remover
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      {last > 0 && (
        <div className={row}>
          <PageControls page={index + 1} pages={last + 1}
            previous={<Button
            variant="outline"
            disabled={!index}
            onClick={() => go(index - 1)}
          ><PageLeft aria-hidden/><span>Anterior</span></Button>}
            next={<Button
            variant="outline"
            disabled={index === last}
            onClick={() => go(index + 1)}
          ><span>Próxima</span><PageRight aria-hidden/></Button>} />
        </div>
      )}
      {removing && (
        <CrmDialog
          title={privateView ? "Remover modelo" : "Remover equipe"}
          icon={Trash2}
          onClose={() => remove(undefined)}
          footer={
            <>
              <Button variant="outline" onClick={() => remove(undefined)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  const g = groups.find((v) => v.id === removing);
                  if (privateView)
                    change({
                      ...team,
                      library: team.library?.filter((t) => t.id !== removing),
                    });
                  else if (g) change(omitGroup(team, g));
                  remove(undefined);
                  say("Remoção aplicada ao rascunho.");
                }}
              >
                Remover do rascunho
              </Button>
            </>
          }
        >
          <p>
            Remover {items.find((i) => i.id === removing)?.name}?{" "}
            {privateView
              ? "As equipes já criadas serão preservadas."
              : "Os agentes serão mantidos. As regras e transferências da equipe e os encaminhamentos para esta equipe serão removidos. Revise os cenários antes de publicar."}
          </p>
        </CrmDialog>
      )}
      {draft && (
        <Builder
          initial={draft}
          team={team}
          options={options}
          change={save}
          close={() => edit(undefined)}
        />
      )}
    </section>
  );
}
const steps = [
  "Identificação",
  "Integrantes",
  "Entrada",
  "Fluxo",
  "Transferências",
  "Revisão",
];
function Builder({
  initial,
  team,
  options,
  change,
  close,
}: Props & { initial: GroupSnapshot; close: () => void }) {
  const [draft, edit] = useState(initial);
  const [page, go] = useState(0);
  const [error, warn] = useState("");
  const [agent, create] = useState<Agent>();
  const [channel, setChannel] = useState("test");
  const [funnel, setFunnel] = useState("");
  const [stage, setStage] = useState("");
  const [source, pick] = useState("");
  const [dest, target] = useState("");
  const [keywords, text] = useState("");
  const [template, choose] = useState("");
  const [discard, ask] = useState(false);
  const { agents, rules, links } = draft;
  const other = team.groups?.filter((g) => g.id !== draft.id) ?? [];
  const group = other.find((g) => g.id === dest);
  const current = team.groups?.find((g) => g.id === draft.id);
  const channels = [lab, ...connected(options)];
  const scoped = { ...team, agents, rules, links };
  function patch(fields: Partial<GroupSnapshot>) {
    edit({ ...draft, ...fields });
    warn("");
  }
  function add(a: Agent) {
    patch({ agents: [...agents, a] });
    create(undefined);
  }
  function next() {
    if (!draft.name.trim()) return warn("Informe um nome para a equipe.");
    if (page === 1 && !agents.length)
      return warn("Adicione pelo menos um agente.");
    if (page === 2 && !rules.length) generate();
    if (page < 5) {
      warn("");
      go(page + 1);
      return;
    }
    try {
      change(applyGroup(team, draft));
    } catch (e) {
      warn((e as Error).message);
    }
  }
  function generate() {
    const offset = Math.max(0, ...team.rules.map((r) => r.priority));
    patch({
      rules: agents.map((a, i) => ({
        id: uid(),
        agent: a.id,
        channel,
        funnel,
        stage,
        keywords: i
          ? (templates.find((t) => t.slug === a.policy?.template)?.keywords ??
            a.role)
          : "",
        priority: Math.min(999, offset + (i || agents.length)),
        enabled: true,
        from: 0,
        until: 24,
      })),
    });
  }
  function review() {
    try {
      const next = applyGroup(team, draft);
      const checks = reviewFlow(next).filter((i) =>
        rules.some((r) => r.id === i.ruleId),
      );
      return (
        <div className="grid gap-3">
          <h3 className="font-semibold">{draft.name}</h3>
          <p className={muted}>
            {agents.length} agentes · {rules.length} regras · {links.length}{" "}
            transferências
          </p>
          {agents.map((a) => (
            <div key={a.id} className="rounded-xl border p-3 text-sm">
              <strong>{a.name}</strong> · {a.role}
              <p className={muted}>
                {a.permissions.length} permissões ·{" "}
                {a.policy?.automatic?.length ?? 0} ações automáticas ·{" "}
                {a.policy?.monthlyBudget
                  ? "Orçamento de R$ " + a.policy.monthlyBudget
                  : "Sem teto mensal definido"}
              </p>
            </div>
          ))}
          {checks.map((i, k) => (
            <p key={k} className="text-sm text-warning-text">
              {i.message}
            </p>
          ))}
          {rules.some((r) => r.channel !== "test") && (
            <p className="text-sm text-warning-text">
              Há regras fora do Laboratório. Após publicar, elas seguirão o modo
              dos canais. Confira horários, conflitos e permissões.
            </p>
          )}
          <p className={muted}>
            Use o Laboratório após aplicar ao rascunho. As configurações de
            canais e os perfis compartilhados permanecem iguais.
          </p>
        </div>
      );
    } catch (e) {
      return <p role="alert">{(e as Error).message}</p>;
    }
  }
  function cancel() {
    if (initial === draft) close();
    else ask(true);
  }
  return (
    <CrmDialog
      wide
      stable
      icon={Users}
      title={current ? "Editar equipe" : "Criar equipe"}
      description={steps[page] + " · " + (page + 1) + " de 6"}
      onClose={cancel}
      footer={
        <>
          {error && (
            <span role="alert" className="mr-auto text-xs text-destructive">
              {error}
            </span>
          )}
          <Button variant="ghost" onClick={cancel}>
            Cancelar
          </Button>
          {page > 0 && (
            <Button
              variant="outline"
              onClick={() => {
                warn("");
                go(page - 1);
              }}
            >
              <ArrowLeft size={14} />
              Voltar
            </Button>
          )}
          <Button onClick={next}>
            {page === 5 ? (
              <>
                <Check size={14} />
                Aplicar ao rascunho
              </>
            ) : (
              <>
                Continuar
                <ArrowRight size={14} />
              </>
            )}
          </Button>
        </>
      }
    >
      <div key={page} className="grid min-w-0 gap-4">
        <div className="flex gap-1" aria-hidden>
          {steps.map((s, i) => (
            <span
              key={s}
              className={
                "h-1 flex-1 rounded-full " +
                (i <= page ? "bg-primary" : "bg-subtle")
              }
            />
          ))}
        </div>
        {page === 0 && (
          <>
            <Field label="Nome da equipe">
              <input
                className={field}
                value={draft.name}
                maxLength={160}
                placeholder="Ex. Atendimento comercial"
                onChange={(e) => patch({ name: e.target.value })}
              />
            </Field>
            <Field label="Objetivo">
              <textarea
                className={field}
                rows={4}
                value={draft.goal}
                maxLength={600}
                placeholder="Qual é a responsabilidade desta equipe?"
                onChange={(e) => patch({ goal: e.target.value })}
              />
            </Field>
            <p className={muted}>
              Monte uma equipe do zero ou combine modelos e perfis existentes.
              As cópias usam o Laboratório e não herdam autorizações
              automáticas, vínculos externos nem responsáveis humanos.
            </p>
          </>
        )}
        {page === 1 && (
          <>
            <Select
              label="Adicionar agente da empresa"
              options={team.agents.filter(
                (a) => !agents.some((v) => v.id === a.id),
              )}
              blank="Escolha um perfil compartilhado"
              value=""
              set={(id) => {
                const a = team.agents.find((v) => v.id === id);
                if (a) add(a);
              }}
            />
            <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <Select
                label="Modelo da biblioteca"
                options={templates.map((t) => ({
                  id: t.slug,
                  name: t.agent.name + " · " + t.agent.role,
                }))}
                value={template}
                blank="Selecione um modelo"
                set={choose}
              />
              <Button
                variant="outline"
                disabled={!template}
                onClick={() => {
                  const t = templates.find((t) => t.slug === template);
                  if (t) {
                    create({
                      ...structuredClone(t.agent),
                      id: uid(),
                      policy: {
                        ...t.agent.policy,
                        template: t.slug,
                        automatic: [],
                      },
                    });
                    choose("");
                  }
                }}
              >
                Personalizar modelo
              </Button>
            </div>
            <Button
              variant="outline"
              onClick={() =>
                create({
                  id: uid(),
                  name: "",
                  role: "",
                  instructions: "",
                  model: "",
                  tone: "Cordial e objetivo",
                  knowledge: "",
                  cost: 0,
                  enabled: true,
                  permissions: ["history"],
                })
              }
            >
              <Plus size={15} />
              Criar agente do zero
            </Button>
            {agents.map((a, i) => (
              <div key={a.id} className={row + " rounded-xl border p-3"}>
                <div>
                  <strong>{a.name}</strong>
                  <p className={muted}>
                    {a.role} · {a.enabled ? "Disponível" : "Pausado"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {!i ? (
                    <span className={stamp}>Entrada</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        patch({
                          agents: [a, ...agents.filter((x) => x.id !== a.id)],
                        })
                      }
                    >
                      Usar na entrada
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={"Retirar " + a.name}
                    onClick={() => {
                      if (
                        rules.some(
                          (r) =>
                            r.agent === a.id ||
                            r.graph?.nodes.some(
                              (n) => n.type === "target" && n.agent === a.id,
                            ),
                        ) ||
                        links.some(
                          (l) => l.source === a.id || l.target === a.id,
                        )
                      )
                        return warn(
                          "Remova as regras e transferências deste integrante em Fluxo e Transferências antes de retirá-lo.",
                        );
                      patch({ agents: agents.filter((x) => x.id !== a.id) });
                    }}
                  >
                    <Trash2 size={15} />
                  </Button>
                </div>
              </div>
            ))}
            <p className={muted}>
              A entrada identifica o destinatário de outras equipes. Para
              contatos novos, a ordem das regras determina o primeiro
              atendimento.
            </p>
          </>
        )}
        {page === 2 && (
          <>
            {rules.length ? (
              <>
                <strong>Fluxo personalizado · {rules.length} regras</strong>
                <p className={muted}>
                  Confira e edite cada canal, funil, etapa e horário na próxima
                  tela. As regras atuais serão preservadas.
                </p>
              </>
            ) : (
              <>
                <Select
                  label="Canal inicial"
                  options={channels}
                  value={channel}
                  set={setChannel}
                />
                <div className={grid}>
                  <Select
                    label="Funil"
                    options={options.funnels}
                    blank="Todos os funis"
                    value={funnel}
                    set={(v) => {
                      setFunnel(v);
                      setStage("");
                    }}
                  />
                  <Select
                    label="Etapa"
                    options={options.stages.filter((s) => s.funnel === funnel)}
                    blank="Todas as etapas"
                    value={stage}
                    set={setStage}
                  />
                </div>
                <p className={muted}>
                  Vamos sugerir regras por especialidade e uma entrada geral
                  para {agents[0]?.name}. Ajuste as condições e prioridades no
                  próximo passo. Os modos dos canais não serão alterados.
                </p>
              </>
            )}
          </>
        )}
        {page === 3 && (
          <FlowBuilder
            options={{ ...options, channels }}
            team={scoped}
            change={(t) => patch({ rules: t.rules })}
          />
        )}
        {page === 4 && (
          <>
            {other.length > 0 && (
              <div className={box + " grid gap-3"}>
                <strong>Transferir para outra equipe</strong>
                <div className={grid}>
                  <Select
                    label="Origem"
                    value={source}
                    options={agents}
                    blank="Escolha o agente"
                    set={pick}
                  />
                  <Select
                    label="Equipe de destino"
                    value={dest}
                    options={other}
                    blank="Escolha a equipe"
                    set={target}
                  />
                </div>
                <Field label="Palavras ou frases, separadas por vírgulas">
                  <input
                    className={field}
                    maxLength={160}
                    value={keywords}
                    onChange={(e) => text(e.target.value)}
                  />
                </Field>
                <p className={muted}>
                  A transferência requer aprovação e uma regra válida no destino
                  para o mesmo canal, horário e etapa. O vínculo usa o agente de
                  entrada selecionado agora.
                </p>
                <Button
                  variant="outline"
                  disabled={
                    !source ||
                    !agents.some((a) => a.id === source) ||
                    !group ||
                    group.agents[0] === source ||
                    !keywords.trim()
                  }
                  onClick={() => {
                    if (group) {
                      patch({
                        links: [
                          ...links,
                          {
                            id: uid(),
                            source,
                            target: group.agents[0]!,
                            targetGroup: group.id,
                            keywords,
                            mode: "review",
                            stage: "",
                          },
                        ],
                      });
                      text("");
                    }
                  }}
                >
                  Adicionar transferência
                </Button>
              </div>
            )}
            {links
              .filter((l) => l.targetGroup)
              .map((l) => (
                <div key={l.id} className={row}>
                  <span className="text-sm">
                    {agents.find((a) => a.id === l.source)?.name} →{" "}
                    {other.find((g) => g.id === l.targetGroup)?.name ??
                      "Indisponível"}{" "}
                    · {team.agents.find((a) => a.id === l.target)?.name} ·{" "}
                    {l.keywords}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      patch({ links: links.filter((x) => l.id !== x.id) })
                    }
                  >
                    Remover vínculo
                  </Button>
                </div>
              ))}
            <Flow
              team={{ ...scoped, links: links.filter((l) => !l.targetGroup) }}
              options={options}
              set={(t) =>
                patch({
                  links: [...links.filter((l) => l.targetGroup), ...t.links],
                })
              }
            />
          </>
        )}
        {page === 5 && review()}
      </div>
      {agent && (
        <Editor
          initial={agent}
          options={options}
          close={() => create(undefined)}
          submit={add}
        />
      )}
      {discard && (
        <CrmDialog confirmation="warning"
          icon={Trash2}
          title="Descartar edição?"
          onClose={() => ask(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => ask(false)}>
                Continuar editando
              </Button>
              <Button variant="destructive" onClick={close}>
                Descartar
              </Button>
            </>
          }
        >
          As mudanças desta janela ainda não foram aplicadas ao rascunho.
        </CrmDialog>
      )}
    </CrmDialog>
  );
}
