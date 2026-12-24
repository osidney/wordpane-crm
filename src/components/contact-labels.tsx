"use client";
import { useEffect, useState } from "react";
import {
  LabelNav,
  LabelDashboard,
  PolicyEditor,
  source,
} from "./label-dashboard";
import { LabelSegments } from "./label-segments";
import { LabelWorkflows } from "./label-workflows";
import { defaults } from "@/lib/contact-labels";
import Link from "next/link";
import {
  Tags,
  Search,
  ArrowRight,
  Clock3,
  Workflow,
  Plus,
  Check,
  Pencil,
  Archive,
  History,
  Sparkles,
  Save,
  Trash2,
} from "lucide-react";
import {
  colors,
  hexPattern,
  labelColor,
  events,
  termsFor,
  type Catalog,
  type Label,
} from "@/lib/contact-labels";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
const endpoint = "/api/labels";
const control = "min-w-0 rounded-xl border bg-background px-3 py-2 text-sm";
const card = "space-y-4 rounded-2xl border bg-background p-5 shadow-sm";
const line = "flex flex-wrap items-center gap-2";
const section = "flex items-center gap-2 font-semibold";
const empty: Catalog = {
  labels: [],
  links: {},
  views: [],
  rules: [],
  sales: false,
  admin: false,
  edit: false,
};
let pending: Promise<Catalog> | undefined;
async function load(overview: boolean) {
  const r = await fetch(endpoint + (overview ? "?overview" : ""), {
    cache: "no-store",
  });
  if (!r.ok) throw Error("Não foi possível consultar as etiquetas.");
  return r.json();
}
export function useLabels(overview = false) {
  const [data, set] = useState(empty),
    [error, err] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let seq = 0;
    const reload = () => {
      const id = ++seq;
      const result = overview
        ? load(true)
        : (pending ??= load(false).finally(() => {
            pending = undefined;
          }));
      result
        .then((d) => {
          if (id === seq) {
            set(d);
            err("");
          }
        })
        .catch((e) => {
          if (id === seq) err(e.message);
        });
    };
    reload();
    window.addEventListener("crm-labels", reload);
    window.addEventListener("focus", reload);
    return () => {
      seq++;
      window.removeEventListener("crm-labels", reload);
      window.removeEventListener("focus", reload);
    };
  }, [overview]);
  async function post(q: object) {
    if (busy) return;
    setBusy(true);
    err("");
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(q),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error?.message || "Revise as informações.");
      pending = undefined;
      window.dispatchEvent(new Event("crm-labels"));
      return result;
    } catch (e) {
      err(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setBusy(false);
    }
  }
  return { ...data, error, busy, post };
}
export function LabelChip({
  label,
  compact = false,
}: {
  label: Label;
  compact?: boolean;
}) {
  const c = labelColor(label);
  return (
    <span
      style={{
        backgroundColor: `color-mix(in srgb, ${c} 11%,var(--bg))`,
        color: `color-mix(in srgb, ${c} ${label.hex ? 30 : 70}%,var(--text))`,
      }}
      className={
        compact
          ? "inline-flex min-w-0 items-center gap-1 rounded-md px-1.5 text-[11px] leading-[18px] font-semibold"
          : "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold"
      }
    >
      <span
        style={{ background: c }}
        className={
          (compact ? "size-1.5" : "size-2") +
          " shrink-0 rounded-full ring-1 ring-current/20"
        }
      />
      <span className="truncate">{label.name}</span>
    </span>
  );
}
export function Chips({
  data,
  id,
  max = 2,
  compact = false,
}: {
  data: Catalog;
  id: string;
  max?: number;
  compact?: boolean;
}) {
  const list = data.labels.filter((l) => data.links[id]?.includes(l.id));
  return list.length ? (
    <span
      className={
        compact
          ? "flex min-w-0 items-center gap-1"
          : "my-1 flex min-w-0 flex-wrap items-center gap-1"
      }
      title={list.map((l) => l.name).join(", ")}
    >
      {list.slice(0, max).map((l) => (
        <LabelChip key={l.id} label={l} compact={compact} />
      ))}
      {list.length > max && <small>+{list.length - max}</small>}
    </span>
  ) : null;
}
export function LabelFilter({
  data,
  value,
  onChange,
  all = "Todas as etiquetas",
}: {
  data: Catalog;
  value: string;
  onChange: (v: string) => void;
  all?: string;
}) {
  return !data.labels.length && !value ? null : (
    <select
      aria-label="Etiqueta"
      value={value}
      className={control + " max-w-full"}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{all}</option>
      {data.labels.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name} · {l.category}
        </option>
      ))}
    </select>
  );
}
export function LabelSelector(props: {
  value: string;
  onChange: (v: string) => void;
  all?: string;
}) {
  const data = useLabels();
  return <LabelFilter {...props} data={data} />;
}
export function ContactLabels({ id }: { id: string }) {
  const d = useLabels(),
    [search, set] = useState(""),
    [suggest, show] = useState<string[]>(),
    [history, setHistory] = useState<
      {
        actor: string;
        author: string;
        added: boolean;
        name: string;
        created_at: string;
      }[]
    >();
  const [expanded, expand] = useState(false);
  if (!d.labels.length && !d.admin) return null;
  const assigned = d.links[id]?.length ?? 0;
  const options = d.labels.filter((l) =>
    (l.category + " " + l.name)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  return (
    <div
      className="mt-3 min-w-0 border-t pt-2 text-sm"
      role="group"
      aria-label="Etiquetas do contato"
    >
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
          <Tags size={15} className="text-brand-text" aria-hidden />
          Etiquetas
        </span>
        {!d.labels.length ? (
          <Link
            className="text-xs font-semibold text-brand-text"
            href="/settings/etiquetas"
          >
            Criar etiqueta
          </Link>
        ) : (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => {
              expand(!expanded);
              set("");
            }}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-brand-text hover:bg-brand-tint"
          >
            {expanded ? (
              <>
                <Check size={14} />
                Concluir
              </>
            ) : d.edit ? (
              <>
                {assigned ? <Pencil size={14} /> : <Plus size={14} />}
                {assigned ? "Editar etiquetas" : "Adicionar etiqueta"}
              </>
            ) : (
              "Ver etiquetas"
            )}
          </button>
        )}
      </div>
      <Chips data={d} id={id} max={expanded ? d.labels.length : 3} />
      {expanded && (
        <div className="mt-2 grid min-w-0 grid-cols-1 gap-2 rounded-xl border bg-background p-3">
          <p className="text-xs text-muted-foreground">
            As etiquetas acompanham o contato em todas as negociações.
            {d.edit &&
              " Clique para adicionar ou remover. O CRM salva na hora."}
          </p>
          {d.labels.length > 0 && (
            <>
              <input
                type="search"
                className={control}
                value={search}
                aria-label="Buscar etiqueta"
                placeholder="Buscar etiqueta"
                onChange={(e) => set(e.target.value)}
              />
              <div className="max-h-56 overflow-y-auto">
                {!options.length && (
                  <p className="py-2 text-xs text-muted-foreground">
                    Nenhuma etiqueta encontrada.
                  </p>
                )}
                {options.map((l) => {
                  const active = !!d.links[id]?.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      aria-label={(active ? "Remover " : "Adicionar ") + l.name}
                      aria-pressed={active}
                      disabled={!d.edit || d.busy}
                      className="flex w-full items-center justify-between gap-1 rounded-lg p-1.5 hover:bg-secondary aria-pressed:bg-brand-tint"
                      onClick={() => {
                        setHistory(undefined);
                        void d.post({
                          op: "apply",
                          contacts: [id],
                          id: l.id,
                          add: !active,
                        });
                      }}
                    >
                      <LabelChip label={l} />
                      {active ? <Check size={16} /> : <Plus size={16} />}
                    </button>
                  );
                })}
              </div>
              {d.edit && (
                <details>
                  <summary className="cursor-pointer text-brand-text">
                    <Sparkles className="inline" size={14} /> Sugerir com IA
                  </summary>
                  <p className="my-2 text-xs">
                    Envia trechos das últimas quatro mensagens recebidas do
                    contato à IA de atendimento. Aplique as sugestões
                    manualmente.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={d.busy}
                    onClick={async () =>
                      show(
                        (await d.post({ op: "suggest", contact: id }))
                          ?.suggestions,
                      )
                    }
                  >
                    Analisar mensagens
                  </Button>
                  {suggest && <p>{suggest.join(" · ") || "Sem sugestão."}</p>}
                </details>
              )}
              <button
                type="button"
                className={section}
                onClick={async () => {
                  if (history) return setHistory(undefined);
                  const r = await fetch(
                    endpoint + "?history=" + encodeURIComponent(id),
                  );
                  if (r.ok) setHistory(await r.json());
                }}
              >
                <History size={14} /> Histórico
              </button>
              {history && (
                <div className="max-h-48 overflow-auto text-xs">
                  {!history.length && "Sem alterações."}
                  {history.map((h, i) => (
                    <p key={i} className="border-b py-2">
                      {h.added ? "+" : "−"} {h.name} ·{" "}
                      {h.author ||
                        events[h.actor.slice(5) as keyof typeof events] ||
                        source(h.actor)}
                      <br />
                      {new Date(h.created_at).toLocaleString("pt-BR")}
                    </p>
                  ))}
                </div>
              )}
            </>
          )}
          {d.admin && (
            <Link className="text-brand-text" href="/settings/etiquetas">
              Gerenciar etiquetas →
            </Link>
          )}
          {d.error && <p role="alert">{d.error}</p>}
        </div>
      )}
    </div>
  );
}
type Data = ReturnType<typeof useLabels>;
export function LabelTools({
  d,
  ids,
  filter,
  select,
  clear,
}: {
  d: Data;
  ids: string[];
  filter: string[];
  select: (v: string[]) => void;
  clear: () => void;
}) {
  const [name, set] = useState(""),
    [label, pick] = useState(""),
    [manage, toggle] = useState(false);
  if (!d.labels.length && !d.admin) return null;
  return (
    <div className="space-y-2 border-b px-4 py-2 text-sm">
      <div className={line}>
        <button
          type="button"
          className={section + " text-brand-text"}
          onClick={() => toggle(!manage)}
        >
          <Tags size={16} />
          Etiquetas {filter.length || ""}
        </button>
        {d.views.map((v) => (
          <button
            type="button"
            className="rounded-lg border px-2 py-1"
            key={v.name}
            onClick={() => {
              select(v.labels);
              set(v.name);
              toggle(true);
            }}
          >
            {v.name}
          </button>
        ))}
        {filter.length > 0 && (
          <button
            type="button"
            onClick={() => {
              select([]);
              set("");
            }}
          >
            Limpar filtros
          </button>
        )}
        {ids.length > 0 && (
          <>
            <b>{ids.length} selecionados</b>
            <LabelFilter
              data={d}
              value={label}
              onChange={pick}
              all="Selecionar etiqueta"
            />
            {[true, false].map((add) => (
              <Button
                type="button"
                key={String(add)}
                size="sm"
                variant="outline"
                disabled={!label || d.busy}
                onClick={async () => {
                  if (
                    await d.post({ op: "apply", contacts: ids, id: label, add })
                  )
                    clear();
                }}
              >
                {add ? "Aplicar" : "Remover"}
              </Button>
            ))}
          </>
        )}
        {d.admin && (
          <Link
            className="ml-auto text-xs font-semibold text-brand-text"
            href="/settings/etiquetas"
          >
            Gerenciar etiquetas →
          </Link>
        )}
      </div>
      {manage && (
        <div className={line}>
          <span>Contém todas</span>
          {d.labels.map((l) => (
            <button
              type="button"
              key={l.id}
              aria-pressed={filter.includes(l.id)}
              className={
                filter.includes(l.id) ? "rounded-lg ring-2 ring-brand" : ""
              }
              onClick={() =>
                select(
                  filter.includes(l.id)
                    ? filter.filter((x) => x !== l.id)
                    : [...filter, l.id],
                )
              }
            >
              <LabelChip label={l} />
            </button>
          ))}
          <input
            value={name}
            onChange={(e) => set(e.target.value)}
            className={control}
            placeholder="Nome do segmento"
          />
          <Button
            size="sm"
            disabled={!name.trim() || !filter.length || d.busy}
            onClick={() => d.post({ op: "view", name, labels: filter })}
          >
            Salvar segmento
          </Button>
          {d.views.some((v) => v.name === name) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => d.post({ op: "view", name, labels: [] })}
            >
              Excluir segmento
            </Button>
          )}
        </div>
      )}
      {d.error && <p role="alert">{d.error}</p>}
    </div>
  );
}
const blank = {
  ...defaults,
  id: undefined as string | undefined,
  name: "",
  category: "Relacionamento",
  color: 3,
  hex: null as string | null,
};
export function LabelCenter() {
  const d = useLabels(true),
    [tab, go] = useState(0),
    [merge, choose] = useState(""),
    [target, to] = useState(""),
    [editor, open] = useState<typeof blank>(),
    [creating, showRule] = useState(false),
    [group, filterGroup] = useState(""),
    [event, trigger] = useState("instagram"),
    [terms, set] = useState(""),
    [label, pick] = useState(""),
    [remove, change] = useState(false),
    [hours, time] = useState(0),
    [sample, test] = useState(""),
    [query, search] = useState(""),
    [confirm, ask] = useState<{ op: string; id: string }>();
  const text = event === "instagram" || event === "message";
  const visible = d.labels.filter(
    (l) =>
      (!group || group === l.category) &&
      (l.name + " " + l.category)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const chosen = d.labels.find((l) => l.id === label);
  const invalidHex = editor?.hex != null && !hexPattern.test(editor.hex);
  function newRule(id = "") {
    pick(id);
    trigger("instagram");
    set("");
    test("");
    change(false);
    time(0);
    showRule(true);
  }
  return (
    <div className="space-y-5">
      <header className={line}>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Central de etiquetas
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Organize os contatos e defina quando classificá-los.
          </p>
        </div>
        {d.admin && (
          <Button className="ml-auto" onClick={() => open(blank)}>
            <Plus size={16} />
            Nova etiqueta
          </Button>
        )}
      </header>
      {d.error && !editor && !creating && <p role="alert">{d.error}</p>}
      <LabelNav tab={tab} go={go} admin={d.admin} />
      {(tab === 0 || tab === 4) && (
        <LabelDashboard d={d} results={tab === 4} go={go} />
      )}
      {tab === 3 && d.admin && <LabelSegments />}
      {tab === 2 && d.admin && <LabelWorkflows />}
      {tab === 1 && (
        <section className={card}>
          <div className={line}>
            <h2 className={section + " mr-auto"}>
              <span className="rounded-xl bg-brand-tint p-2 text-brand-text">
                <Tags size={18} />
              </span>
              Etiquetas{" "}
              <small className="rounded-lg bg-muted px-2 py-1">
                {d.labels.length}
              </small>
            </h2>
            <label className="relative min-w-0 max-sm:w-full">
              <Search
                size={15}
                className="absolute left-3 top-3 text-muted-foreground"
              />
              <input
                className={control + " w-full pl-9"}
                aria-label="Buscar etiquetas"
                placeholder="Buscar etiquetas"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <select
              className={control + " max-w-full sm:max-w-48 max-sm:w-full"}
              aria-label="Filtrar por grupo"
              value={group}
              onChange={(e) => filterGroup(e.target.value)}
            >
              <option value="">Todos os grupos</option>
              {[
                ...new Set(
                  d.labels.map((l) => l.category).concat(group ? [group] : []),
                ),
              ].map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </div>
          {!visible.length && (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              {query || group
                ? "Nenhuma etiqueta corresponde aos filtros."
                : "Comece com uma etiqueta como “Cliente VIP” ou “Prefere áudio”."}
            </p>
          )}
          <div className="divide-y border-t">
            {visible.map((l) => {
              const n = d.rules.filter((r) => r.label_id === l.id).length;
              return (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center gap-x-5 gap-y-2 py-4 last:pb-0"
                >
                  <div className="min-w-0 flex-[1_1_12rem]">
                    <LabelChip label={l} />
                    <p className="mt-1 break-words text-xs text-muted-foreground">
                      {[
                        l.category,
                        l.dynamic_kind && "Dinâmica",
                        l.ai_mode === "auto" && "IA autônoma",
                        l.ai_mode === "assisted" && "IA assistida",
                        l.block_campaigns && "Sem campanhas",
                        l.human_only && "Humano",
                        l.ttl_days ? l.ttl_days + " dias" : "",
                        l.apply_team && "Equipe restrita",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <Link
                      className="font-semibold text-brand-text hover:underline"
                      href={"/contacts?etiqueta=" + l.id}
                    >
                      {l.count} {l.count === 1 ? "contato" : "contatos"}
                    </Link>
                    {d.sales && <span>{l.won} com venda</span>}
                    {d.admin && (
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <Workflow size={15} />
                        {n} {n === 1 ? "regra" : "regras"}
                      </span>
                    )}
                  </div>
                  {d.admin && (
                    <div className="ml-auto flex">
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Criar regra"
                        aria-label={"Criar regra para " + l.name}
                        onClick={() => newRule(l.id)}
                      >
                        <Workflow size={16} />
                        <Plus size={12} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Editar"
                        aria-label={"Editar " + l.name}
                        onClick={() =>
                          open({ ...blank, ...l, hex: l.hex ?? null })
                        }
                      >
                        <Pencil size={15} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Mesclar etiqueta"
                        aria-label={"Mesclar " + l.name}
                        disabled={d.labels.length < 2}
                        onClick={() => {
                          choose(l.id);
                          to("");
                        }}
                      >
                        <ArrowRight size={15} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Arquivar"
                        aria-label={"Arquivar " + l.name}
                        onClick={() => ask({ op: "archive", id: l.id })}
                      >
                        <Archive size={15} />
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {d.sales && visible.length > 0 && (
            <p className="border-t pt-3 text-xs text-muted-foreground">
              “Com venda” inclui contatos com negociação ganha. Um contato pode
              ter várias etiquetas.
            </p>
          )}
        </section>
      )}
      {merge && d.admin && (
        <CrmDialog
          title="Mesclar etiquetas"
          icon={Tags}
          onClose={() => choose("")}
          footer={
            <Button
              disabled={!target || d.busy}
              onClick={async () => {
                if (await d.post({ op: "merge", id: merge, target }))
                  choose("");
              }}
            >
              Mesclar e arquivar origem
            </Button>
          }
        >
          <div className="grid gap-4 text-sm">
            <p>
              Transfira os vínculos de{" "}
              <b>{d.labels.find((l) => l.id === merge)?.name}</b> para outra
              etiqueta e arquive a original. O histórico será mantido. Use
              apenas etiquetas simples sem regras, campanhas ou segmentos
              vinculados.
            </p>
            <select
              aria-label="Destino da mesclagem"
              className={control}
              value={target}
              onChange={(e) => to(e.target.value)}
            >
              <option value="">Escolha o destino</option>
              {d.labels
                .filter((l) => l.id !== merge)
                .map((l) => (
                  <option value={l.id} key={l.id}>
                    {l.name}
                  </option>
                ))}
            </select>
            {d.error && <p role="alert">{d.error}</p>}
          </div>
        </CrmDialog>
      )}
      {tab === 2 && d.admin && (
        <section className={card}>
          <div className={line}>
            <h2 className={section + " mr-auto"}>
              <span className="rounded-xl bg-brand-tint p-2 text-brand-text">
                <Workflow size={18} />
              </span>
              Regras de automação{" "}
              <small className="rounded-lg bg-muted px-2 py-1">
                {d.rules.length}
              </small>
            </h2>
            <Button
              variant="outline"
              disabled={!d.labels.length}
              onClick={() => newRule()}
            >
              <Plus size={16} />
              Nova regra
            </Button>
          </div>
          {!d.rules.length ? (
            <div className="rounded-xl bg-brand-tint p-5 text-sm">
              <strong>Classifique contatos automaticamente</strong>
              <p className="mt-1">
                {d.labels.length
                  ? "Por exemplo, aplique uma etiqueta quando alguém comentar “quero” no Instagram e crie uma tarefa para a equipe acompanhar."
                  : "Crie a primeira etiqueta para configurar uma regra."}
              </p>
            </div>
          ) : (
            d.rules.map((r) => {
              const target = d.labels.find((l) => l.id === r.label_id);
              return (
                <div key={r.id} className={line + " border-t pt-4 text-sm"}>
                  <div className="min-w-0 flex-[1_1_16rem] break-words">
                    <strong>{events[r.event]}</strong>
                    {r.terms.length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Contém {r.terms.map((t) => "“" + t + "”").join(" ou ")}
                      </p>
                    )}
                  </div>
                  <div className={line + " min-w-0 flex-[1_1_14rem]"}>
                    <ArrowRight size={16} className="text-brand-text" />
                    {r.remove ? "Remover" : "Aplicar"}
                    {target && <LabelChip label={target} />}
                    {r.hours > 0 && (
                      <small className="flex w-full items-center gap-1 text-muted-foreground">
                        <Clock3 size={13} />
                        Tarefa em {r.hours} h
                      </small>
                    )}
                  </div>
                  <span className="rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand-text">
                    Ativa
                  </span>
                  <Button
                    aria-label="Excluir regra"
                    variant="ghost"
                    onClick={() => ask({ op: "stop", id: r.id })}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              );
            })
          )}
        </section>
      )}
      {creating && d.admin && (
        <CrmDialog
          title="Nova regra"
          icon={Workflow}
          busy={d.busy}
          onClose={() => showRule(false)}
          footer={
            <Button
              disabled={d.busy || !chosen || (text && !termsFor(terms).length)}
              onClick={async () => {
                if (
                  await d.post({
                    op: "rule",
                    event,
                    terms,
                    remove,
                    hours,
                    id: label,
                  })
                ) {
                  showRule(false);
                  set("");
                  test("");
                }
              }}
            >
              Ativar regra
            </Button>
          }
        >
          <div className="grid min-w-0 grid-cols-1 gap-4">
            <p className="text-sm text-muted-foreground">
              As regras valem para novos eventos de contatos identificados e não
              enviam mensagens.
            </p>
            <label className="grid gap-2 text-sm">
              1. Quando acontecer
              <select
                className={control + " w-full"}
                value={event}
                onChange={(e) => trigger(e.target.value)}
              >
                {Object.entries(events).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {text && (
              <>
                <label className="grid gap-2 text-sm">
                  Se contiver qualquer trecho
                  <input
                    className={control + " w-full"}
                    value={terms}
                    onChange={(e) => set(e.target.value)}
                    maxLength={300}
                    placeholder="Separe por vírgulas. Ex. quero, curso"
                  />
                </label>
                <details className="text-sm">
                  <summary className="cursor-pointer text-brand-text">
                    Testar regra
                  </summary>
                  <input
                    className={control + " my-2 w-full"}
                    value={sample}
                    placeholder="Mensagem de exemplo"
                    onChange={(e) => test(e.target.value)}
                  />
                  {sample &&
                    (termsFor(terms).some((t) =>
                      sample.toLowerCase().includes(t),
                    )
                      ? "Corresponde"
                      : "Não corresponde")}
                </details>
              </>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <span className="text-sm sm:col-span-2">
                2. Ação sobre o contato
              </span>
              <select
                className={control + " w-full"}
                aria-label="Ação"
                value={+remove}
                onChange={(e) => change(!!+e.target.value)}
              >
                <option value="0">Aplicar ao contato</option>
                <option value="1">Remover do contato</option>
              </select>
              <LabelFilter
                data={d}
                value={label}
                all="Escolha uma etiqueta"
                onChange={pick}
              />
            </div>
            <label className="grid gap-2 text-sm">
              3. Criar tarefa na minha agenda após
              <select
                className={control + " w-full"}
                value={hours}
                onChange={(e) => time(+e.target.value)}
              >
                {[0, 1, 4, 12, 24, 48, 72, 168].map((h) => (
                  <option key={h} value={h}>
                    {h
                      ? h + (h === 1 ? " hora" : " horas")
                      : "Não criar tarefa"}
                  </option>
                ))}
              </select>
            </label>

            {chosen && (
              <div className="space-y-2 rounded-xl bg-brand-tint p-4 text-sm">
                <strong>Resumo da regra</strong>
                <div className={line}>
                  {remove ? "Remover" : "Aplicar"} <LabelChip label={chosen} />
                  {hours > 0 && <span>e criar tarefa em {hours} h</span>}
                </div>
              </div>
            )}
            {d.error && <p role="alert">{d.error}</p>}
          </div>
        </CrmDialog>
      )}
      {editor && (
        <CrmDialog
          title={editor.id ? "Editar etiqueta" : "Nova etiqueta"}
          icon={Tags}
          onClose={() => open(undefined)}
          footer={
            <Button
              disabled={
                d.busy ||
                invalidHex ||
                !editor.name.trim() ||
                !editor.category.trim()
              }
              onClick={async () => {
                if (await d.post({ ...editor, op: "save" })) {
                  open(undefined);
                  go(1);
                }
              }}
            >
              <Save size={15} />
              Salvar etiqueta
            </Button>
          }
        >
          <div className="grid gap-4">
            <label className="grid gap-2">
              Nome
              <input
                autoFocus
                className={control}
                maxLength={48}
                value={editor.name}
                onChange={(e) => open({ ...editor, name: e.target.value })}
              />
            </label>
            <label className="grid gap-2">
              Grupo
              <input
                className={control}
                list="groups"
                maxLength={48}
                value={editor.category}
                onChange={(e) => open({ ...editor, category: e.target.value })}
              />
            </label>
            <datalist id="groups">
              {[
                ...new Set([
                  "Interesses",
                  "Preferências",
                  "Relacionamento",
                  ...d.labels.map((l) => l.category),
                ]),
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </datalist>
            <fieldset className="min-w-0 space-y-3">
              <legend className="font-semibold">Cor da etiqueta</legend>{" "}
              <div className={line}>
                {colors.map((c, i) => (
                  <button
                    key={c}
                    aria-label={"Cor " + (i + 1)}
                    aria-pressed={editor.hex === null && i === editor.color}
                    className="grid size-8 place-items-center rounded-full text-white"
                    style={{ background: c }}
                    onClick={() => open({ ...editor, color: i, hex: null })}
                  >
                    {editor.hex === null && editor.color === i && (
                      <Check size={16} />
                    )}
                  </button>
                ))}
              </div>
              <div className={line}>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="color"
                    aria-label="Cor personalizada"
                    className="size-10 cursor-pointer rounded-lg border bg-background p-1"
                    value={labelColor(editor)}
                    onChange={(e) => open({ ...editor, hex: e.target.value })}
                  />
                  Personalizada
                </label>
                <input
                  className={control + " w-28 font-mono"}
                  aria-label="Código hexadecimal"
                  aria-invalid={invalidHex}
                  value={editor.hex ?? colors[editor.color]}
                  onChange={(e) =>
                    open({ ...editor, hex: e.target.value.trim() })
                  }
                  placeholder="#087053"
                />
              </div>
              {invalidHex && (
                <p role="alert" className="text-sm text-destructive">
                  Use # e seis dígitos hexadecimais, como #087053.
                </p>
              )}
            </fieldset>
            <PolicyEditor
              d={d}
              v={editor}
              update={(p) => open({ ...editor, ...p })}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
              <span className="text-sm text-muted-foreground">Prévia</span>
              <LabelChip
                label={{
                  ...editor,
                  id: "preview",
                  name: editor.name.trim() || "Minha etiqueta",
                  count: 0,
                  won: 0,
                }}
              />
            </div>
            {d.error && <p role="alert">{d.error}</p>}
          </div>
        </CrmDialog>
      )}
      {confirm && (
        <CrmDialog
          icon={Archive}
          title={
            confirm.op === "archive" ? "Arquivar etiqueta?" : "Excluir regra?"
          }
          onClose={() => ask(undefined)}
          footer={
            <Button
              disabled={d.busy}
              onClick={async () => {
                if (await d.post(confirm)) ask(undefined);
              }}
            >
              Confirmar
            </Button>
          }
        >
          O histórico será mantido. Arquivar uma etiqueta encerra as regras
          associadas.
        </CrmDialog>
      )}
    </div>
  );
}
