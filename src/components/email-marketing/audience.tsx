"use client";

import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import {
  ArrowRight,
  Ban,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  History,
  ListFilter,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Tags,
  Users,
  X,
} from "lucide-react";
import { initials } from "@/lib/utils";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { PageControls } from "@/components/ui/page-controls";
import {
  reasons,
  states,
  type AudienceContact,
  type AudienceFilter,
  type AudienceIndex,
  type AudienceRule,
  type ContactDetail,
  type Status,
  type Preview,
} from "@/lib/email-marketing/audience";
import { ConsentPanel, requestAudience, errorText } from "./contact";
import type { EmailPermissions } from "./client";
import "./audience.css";

const fields = {
  tag: { name: "Etiqueta", icon: Tags, ops: ["contém", "não contém"] },
  orders: { name: "Compras", icon: ShoppingBag, ops: ["pelo menos", "menos de"] },
  days: { name: "Última compra", icon: CalendarDays, ops: ["nos últimos", "há mais de"] },
  region: { name: "Estado", icon: MapPin, ops: ["é", "não é"] },
};
const tabs = { all: "Todos", yes: "Aptos", no: "Excluídos" };
const standard: AudienceFilter = { match: "all", rules: [] };
const presets: { id: string; name: string; filter: AudienceFilter }[] = [
  { id: "all", name: "Todos os contatos", filter: standard },
  {
    id: "repeat",
    name: "Clientes recorrentes",
    filter: { match: "all", rules: [{ field: "orders", value: 2, inverse: false }] },
  },
  {
    id: "first",
    name: "Primeira compra",
    filter: {
      match: "all",
      rules: [
        { field: "orders", value: 1, inverse: false },
        { field: "orders", value: 2, inverse: true },
      ],
    },
  },
  {
    id: "idle",
    name: "Clientes inativos",
    filter: { match: "all", rules: [{ field: "days", value: 90, inverse: true }] },
  },
];
const count = (n: number) => n.toLocaleString("pt-BR");
function newRule(field: string, labels: AudienceIndex["labels"]): AudienceRule {
  if (field === "tag" && labels.length) return { field, value: labels[0]!.id, inverse: false };
  if (field === "days") return { field, value: 30, inverse: false };
  if (field === "region") return { field, value: "SP", inverse: false };
  return { field: "orders", value: 1, inverse: false };
}
function Rule({
  rule,
  index,
  labels,
  onChange,
  onRemove,
}: {
  rule: AudienceRule;
  index: number;
  labels: AudienceIndex["labels"];
  onChange: (r: AudienceRule) => void;
  onRemove: () => void;
}) {
  const n = index + 1,
    { field, value, inverse } = rule;
  const { icon: Icon, ops } = fields[field];
  return (
    <div className="auRule">
      <span className="auFieldIcon">
        <Icon size={15} />
        <select
          aria-label={"Campo da condição " + n}
          value={field}
          onChange={(e) => onChange(newRule(e.target.value, labels))}
        >
          {Object.entries(fields).map(([k, v]) => (
            <option value={k} key={k} disabled={k === "tag" && !labels.length}>
              {v.name}
            </option>
          ))}
        </select>
      </span>
      <select
        data-au-col="1"
        aria-label={"Critério da condição " + n}
        value={Number(inverse)}
        onChange={(e) => onChange({ ...rule, inverse: e.target.value === "1" })}
      >
        {ops.map((op, k) => (
          <option value={k} key={op}>
            {op}
          </option>
        ))}
      </select>
      <select
        data-au-col="2"
        aria-label={"Valor da condição " + n}
        value={value}
        onChange={(e) =>
          onChange(
            field === "orders" || field === "days"
              ? { field, inverse, value: Number(e.target.value) }
              : { field, inverse, value: e.target.value },
          )
        }
      >
        {field === "tag" && (
          <>
            {!labels.some((t) => t.id === value) && (
              <option disabled value={value}>
                Etiqueta indisponível
              </option>
            )}
            {labels.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </>
        )}
        {field === "region" &&
          Object.entries(states).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        {field === "days" &&
          Array.from(new Set([7, 15, 30, 60, 90, 180, 365, value])).map((x) => (
            <option value={x} key={x}>
              {x} dias
            </option>
          ))}
        {field === "orders" &&
          Array.from(new Set([1, 2, 3, 5, 10, 20, value])).map((x) => (
            <option value={x} key={x}>
              {x} {x === 1 ? "compra" : "compras"}
            </option>
          ))}
      </select>
      <button className="auRemove" onClick={onRemove} aria-label={"Remover condição " + n}>
        <X size={16} />
      </button>
    </div>
  );
}

function Identity({ contact: c }: { contact: AudienceContact }) {
  return (
    <span className="row auIdentity">
      <span className="auAvatar" aria-hidden data-tone={c.contactId.charCodeAt(0) % 4}>
        {initials(c.name)}
      </span>
      <span>
        <b>{c.name || "Sem nome"}</b>
        <small className="sub">{c.email || "Sem e-mail"}</small>
      </span>
    </span>
  );
}
function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={"badge " + (status === "yes" ? "" : status === "duplicate" ? "gray" : "amber")}>
      {status === "yes" ? <CircleCheck size={13} /> : <Ban size={13} />}
      {reasons[status]}
    </span>
  );
}
const locationText = (c: AudienceContact) => [c.city, c.region].filter(Boolean).join(" · ") || "—";

function ContactModal({
  row,
  onClose,
  onUpdated,
}: {
  row: AudienceContact;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [detail, setDetail] = useState<ContactDetail>(),
    [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    requestAudience<ContactDetail>({ op: "contact", contactId: row.contactId }, abort.signal)
      .then((x) => {
        if (!abort.signal.aborted) setDetail(x);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(errorText(e));
      });
    return () => abort.abort();
  }, [row.contactId]);
  const c = detail?.contact || row,
    status = c.status === "yes" && row.status === "duplicate" ? "duplicate" : c.status;
  return (
    <CrmDialog title="Contato do CRM" icon={Users} onClose={onClose}>
      <div className="auDetail">
        <div className="between">
          <Identity contact={c} />
          <StatusBadge status={status} />
        </div>
        {c.tags.length > 0 && (
          <div className="row auDetailTags">
            {c.tags.map((t) => (
              <span key={t.id} className="badge blue">
                {t.name}
              </span>
            ))}
          </div>
        )}
        {status === "duplicate" && (
          <span className="sub">
            Outro contato desta lista já usa o mesmo endereço. O envio será feito uma única vez.
          </span>
        )}
        <h3 className="row">
          <History size={17} /> Histórico no CRM
        </h3>
        <div className="auRecord">
          <ShoppingBag size={16} />
          <div>
            <b>Compras</b>
            <p className="muted">
              {c.orders
                ? count(c.orders) + " " + (c.orders === 1 ? "negociação ganha" : "negociações ganhas")
                : "Sem compra registrada"}
              {c.days !== null &&
                " · Última compra " +
                  (c.days === 0 ? "hoje" : c.days === 1 ? "ontem" : "há " + count(c.days) + " dias")}
            </p>
          </div>
        </div>
        <div className="auRecord">
          <MapPin size={16} />
          <div>
            <b>Localidade</b>
            <p className="muted">{locationText(c)}</p>
          </div>
        </div>
        {detail ? (
          <ConsentPanel
            detail={detail}
            onChange={(x) => {
              setDetail(x);
              onUpdated();
            }}
          />
        ) : error ? (
          <p role="alert">{error}</p>
        ) : (
          <span role="status">Carregando histórico…</span>
        )}
      </div>
    </CrmDialog>
  );
}

function Summary({ counts }: { counts: Preview["counts"] }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0),
    size = counts.yes;
  const pct = total ? (100 * size) / total : 0;
  const excluded: [string, number][] = [
    ["Sem autorização", counts.missing],
    ["Descadastrados", counts.out],
    ["Sem e-mail válido", counts.invalid],
    ["Endereços duplicados", counts.duplicate],
  ];
  if (counts.blocked) excluded.push(["Bloqueados por etiqueta", counts.blocked]);
  if (counts.bounce) excluded.push(["Devoluções", counts.bounce]);
  if (counts.complaint) excluded.push(["Reclamações", counts.complaint]);
  return (
    <aside className="panel auSummary" aria-live="polite">
      <div className="auTop">
        <div>
          <span className="auCaption">Destinatários aptos</span>
          <strong>{count(size)}</strong>
          <span className="sub">
            de {count(total)} {total === 1 ? "contato" : "contatos"} no segmento
          </span>
        </div>
        <div className="auRing" style={{ "--au-p": pct + "%" } as CSSProperties}>
          <b>{pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</b>
        </div>
      </div>
      <div className="auBreakdown">
        <div className="between">
          <b>Excluídos do envio</b>
          <b>{count(total - size)}</b>
        </div>
        {excluded.map(([label, n]) => (
          <div className="between" key={label}>
            <span>{label}</span>
            <span>{count(n)}</span>
          </div>
        ))}
      </div>
      <div className="auNote">
        <ShieldCheck size={16} />
        {size
          ? "Somente e-mails autorizados. Um envio por endereço."
          : counts.missing
            ? "Consulte a autorização de e-mail na ficha de cada contato."
            : "Revise os critérios ou os e-mails dos contatos."}
      </div>
    </aside>
  );
}

export function Audience({
  listId,
  permissions,
  canUse,
  onSelect,
  onContinue,
}: {
  listId: string | null;
  permissions: EmailPermissions;
  canUse: boolean;
  onSelect: (id: string) => void;
  onContinue: () => void;
}) {
  const [index, setIndex] = useState<AudienceIndex>(),
    [selected, setSelected] = useState(listId || "all"),
    [filter, setFilter] = useState<AudienceFilter>(standard);
  const [name, setName] = useState(""),
    [naming, setNaming] = useState<"new" | "use" | "edit" | null>(null),
    [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<keyof typeof tabs>("all"),
    [page, setPage] = useState(1),
    [search, setSearch] = useState("");
  const [preview, setPreview] = useState<Preview>(),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [saveError, setSaveError] = useState("");
  const [row, setRow] = useState<AudienceContact>(),
    [revision, refresh] = useState(0);
  const [originalId, setOriginalId] = useState(listId);
  const current = index?.lists.find((l) => l.id === originalId);
  useEffect(() => {
    const ac = new AbortController();
    requestAudience<AudienceIndex>(undefined, ac.signal)
      .then((data) => {
        if (ac.signal.aborted) return;
        setIndex(data);
        const chosen = data.lists.find((l) => l.id === listId);
        setFilter(chosen?.filter || standard);
        setSelected(chosen?.id || "all");
        setOriginalId(chosen?.id || null);
      })
      .catch((e) => {
        if (!ac.signal.aborted) setError(errorText(e));
      });
    return () => ac.abort();
  }, [listId]);
  useEffect(() => {
    if (!index) return;
    const ac = new AbortController();
    setLoading(true);
    setError("");
    const timer = setTimeout(
      () =>
        requestAudience<Preview>({ op: "preview", filter, tab, page, search }, ac.signal)
          .then((x) => {
            if (!ac.signal.aborted) setPreview(x);
          })
          .catch((e) => {
            if (!ac.signal.aborted) {
              setPreview(undefined);
              setError(errorText(e));
            }
          })
          .finally(() => {
            if (!ac.signal.aborted) setLoading(false);
          }),
      180,
    );
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [index, filter, tab, page, search, revision]);

  if (!index)
    return (
      <div className="panel pad" role={error ? "alert" : "status"}>
        {error || "Carregando listas…"}
      </div>
    );
  const { labels, lists } = index;
  const saved = lists.some((l) => l.id === selected);
  const reset = () => {
    setTab("all");
    setPage(1);
    setSearch("");
    setSaveError("");
  };
  function select(id: string) {
    const choice = [...presets, ...lists].find((p) => p.id === id);
    if (!choice) return;
    setFilter(choice.filter);
    setSelected(id);
    setOriginalId(lists.some((l) => l.id === id) ? id : null);
    setNaming(null);
    reset();
  }
  function edit(rules: AudienceRule[], match = filter.match) {
    setFilter({ match, rules });
    setSelected("custom");
    reset();
  }
  function addRule() {
    const k =
      Object.keys(fields).find(
        (k) => (k !== "tag" || labels.length) && !filter.rules.some((r) => r.field === k),
      ) || "tag";
    edit([...filter.rules, newRule(k, labels)]);
  }
  function startNaming(mode: NonNullable<typeof naming>) {
    setName(mode === "edit" ? current?.name || "" : presets.find((p) => p.id === selected)?.name || "");
    setSaveError("");
    setNaming(mode);
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim() || saving || !naming) return;
    if (naming === "edit" ? !permissions.edit || !originalId : !permissions.create) return;
    setSaving(true);
    setSaveError("");
    try {
      const { id } = await requestAudience<{ id: string }>({
        op: "save",
        name: name.trim(),
        filter,
        id: naming === "edit" ? originalId : undefined,
      });
      setIndex({ labels, lists: [...lists.filter((l) => l.id !== id), { id, name: name.trim(), filter }] });
      setSelected(id);
      setOriginalId(id);
      setNaming(null);
      onSelect(id);
      if (naming === "use") onContinue();
    } catch (e) {
      setSaveError(errorText(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="auPage">
      <div className="between auHeading">
        <h2>Público do CRM</h2>
        {canUse && (saved || permissions.create) && (
          <button
            className="act green"
            disabled={!preview?.counts.yes || saving || loading || !!error}
            onClick={() => {
              if (saved) {
                onSelect(selected);
                onContinue();
              } else startNaming("use");
            }}
          >
            Usar na campanha <ArrowRight size={16} />
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="hint">
          {error}
        </p>
      )}
      <div className="auGrid">
        <section className="panel pad auBuilder">
          <div className="between auTitle">
            <h3 className="row">
              <ListFilter size={18} /> Segmentação
            </h3>
            <span className="sub row">
              <RefreshCw size={13} /> Atualização automática
            </span>
          </div>
          <fieldset disabled={saving} className="auConfig">
            <div className="auFieldIcon auList">
              <Users size={17} />
              <select aria-label="Lista dinâmica" value={selected} onChange={(e) => select(e.target.value)}>
                {selected === "custom" && (
                  <option disabled value="custom">
                    Segmento personalizado
                  </option>
                )}
                {lists.length > 0 && (
                  <optgroup label="Listas salvas">
                    {lists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Segmentos sugeridos">
                  {presets.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
            <div className="auConditionTitle">
              {filter.rules.length ? (
                <>
                  <label htmlFor="auLogic">Incluir contatos que atendam a</label>
                  <select
                    id="auLogic"
                    value={filter.match}
                    onChange={(e) => edit(filter.rules, e.target.value === "all" ? "all" : "any")}
                  >
                    <option value="all">todas as condições</option>
                    <option value="any">qualquer condição</option>
                  </select>
                </>
              ) : (
                "Todos os contatos ativos do CRM"
              )}
            </div>
            <div className="auRules">
              {filter.rules.map((r, k) => (
                <Rule
                  key={k}
                  rule={r}
                  index={k}
                  labels={labels}
                  onChange={(next) => edit(filter.rules.map((x, j) => (k === j ? next : x)))}
                  onRemove={() => edit(filter.rules.filter((_, j) => j !== k))}
                />
              ))}
            </div>
            {filter.rules.some((r) => r.field === "orders" || r.field === "days") && (
              <p className="sub auHint">Cada negociação ganha no funil conta como uma compra.</p>
            )}
            <div className="between auBtns">
              {filter.rules.length < 5 ? (
                <button className="auAdd" onClick={addRule}>
                  <Plus size={16} /> Adicionar condição
                </button>
              ) : (
                <span className="sub">5 condições</span>
              )}
              <div className="row wrap">
                {permissions.edit && current && (
                  <button className="textAction" onClick={() => startNaming("edit")}>
                    Editar lista
                  </button>
                )}
                {permissions.create && (
                  <button
                    className="act small"
                    aria-expanded={naming !== null}
                    onClick={() => startNaming("new")}
                  >
                    <Save size={15} /> Salvar lista dinâmica
                  </button>
                )}
              </div>
            </div>
            {naming && (
              <form className="auNaming" onSubmit={save}>
                <label htmlFor="auName">
                  {naming === "edit" ? "Atualizar a lista " + current?.name : "Nome da lista"}
                </label>
                <input
                  id="auName"
                  required
                  maxLength={48}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex. Clientes da loja"
                />
                <button
                  className="act green small"
                  type="submit"
                  disabled={!name.trim() || (naming === "use" && (loading || !preview?.counts.yes))}
                >
                  {naming === "use" ? "Salvar e usar" : "Salvar"}
                </button>
                <button
                  className="auRemove"
                  type="button"
                  onClick={() => setNaming(null)}
                  aria-label="Cancelar"
                >
                  <X size={16} />
                </button>
                <small className="sub">
                  {naming === "edit"
                    ? "A alteração vale para todos os rascunhos que usam esta lista."
                    : "A lista acompanha as mudanças nos contatos e nas etiquetas do CRM."}
                </small>
                {saveError && <small role="alert">{saveError}</small>}
              </form>
            )}
          </fieldset>
        </section>
        {preview ? (
          <Summary counts={preview.counts} />
        ) : (
          <aside className="panel pad muted">
            {loading ? "Calculando destinatários…" : "Revise as condições da lista."}
          </aside>
        )}
      </div>
      <section className="panel auPreview" aria-busy={loading}>
        <div className="between auHead">
          <h3 className="row">
            <Users size={18} /> Prévia dos contatos
          </h3>
          <input
            type="search"
            value={search}
            aria-label="Buscar na prévia"
            placeholder="Buscar na prévia"
            maxLength={120}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <div className="auTabs">
            {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
              <button
                key={k}
                aria-pressed={tab === k}
                onClick={() => {
                  setTab(k);
                  setPage(1);
                }}
              >
                {tabs[k]}
              </button>
            ))}
          </div>
        </div>
        {search && (
          <p className="auSearchNote sub">
            A busca filtra apenas a prévia, sem alterar os destinatários da lista.
          </p>
        )}
        {preview?.rows.length ? (
          <>
            <div className="auLabels sub">
              <span>Contato</span>
              <span className="auCity">Localidade</span>
              <span className="auTags">Etiquetas</span>
              <span className="auStatus">Situação</span>
            </div>
            {preview.rows.map((c) => (
              <button key={c.contactId} className="auContact" onClick={() => setRow(c)}>
                <Identity contact={c} />
                <span className="auCity">{locationText(c)}</span>
                <span className="auTags">
                  {c.tags.slice(0, 2).map((t) => (
                    <span className="badge blue" key={t.id}>
                      {t.name}
                    </span>
                  ))}
                  {c.tags.length > 2 && <span className="badge gray">+{c.tags.length - 2}</span>}
                </span>
                <span className="auStatus">
                  <StatusBadge status={c.status} />
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
            {preview.pages > 1 && (
              <PageControls
                label="Páginas da prévia"
                page={preview.page}
                pages={preview.pages}
                previous={
                  <button
                    type="button"
                    disabled={loading || preview.page <= 1}
                    onClick={() => setPage(preview.page - 1)}
                  >
                    <ChevronLeft />
                    <span>Anterior</span>
                  </button>
                }
                next={
                  <button
                    type="button"
                    disabled={loading || preview.page >= preview.pages}
                    onClick={() => setPage(preview.page + 1)}
                  >
                    <span>Próxima</span>
                    <ChevronRight />
                  </button>
                }
              />
            )}
          </>
        ) : (
          <p className="pad muted">{loading ? "Carregando contatos…" : "Nenhum contato nesta seleção."}</p>
        )}
      </section>
      {row && (
        <ContactModal row={row} onClose={() => setRow(undefined)} onUpdated={() => refresh((n) => n + 1)} />
      )}
    </div>
  );
}
