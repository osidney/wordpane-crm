import { useState } from "react";
import {
  ChartNoAxesCombined, ChevronLeft, ChevronRight, Check, Copy, Eye, FileText,
  FolderOpen, Globe, Inbox, Link2, ListFilter, Pencil, Search, Send, Trash2,
  TrendingUp, UserRound, X,
} from "lucide-react";
import { PageControls } from "@/components/ui/page-controls";
import { EmptyState } from "@/components/ui/empty-state";
import {
  defaults, directoryRows, filterLabels, formState, selectForms, sortLabels,
  type DirectoryFilters, type FormItem, type Stage,
} from "./directory";
import type { TeamDirectory } from "@/lib/work-queue";

const pageSize = 10;

export function FormStatus({ item }: { item: FormItem }) {
  const state = formState(item);
  return <span className="wf-tag" data-state={state}>{state}</span>;
}

function CopyLink({ item }: { item: FormItem }) {
  const [copied, setCopied] = useState<"ok" | "error">();
  const label = "Copiar link público de " + item.draft.title;
  return (
    <button type="button" title={copied === "ok" ? "Link copiado" : label}
      aria-label={label} onBlur={() => setCopied(undefined)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(location.origin + "/f/" + item.id);
          setCopied("ok");
        } catch {
          setCopied("error");
        }
      }}>
      {copied === "ok" ? <Check aria-hidden /> : <Link2 aria-hidden />}
      <span className={copied ? "wf-copy-result" : "sr-only"} role="status">
        {copied === "ok" ? "Link copiado" : copied === "error" ? "Copie o link em Publicação" : ""}
      </span>
    </button>
  );
}

export function FormDirectory({
  items, team, stages, filters, changeFilters, page, turn, edit, remove,
  report, models,
}: {
  items: FormItem[];
  team: TeamDirectory;
  stages: Stage[];
  filters: DirectoryFilters;
  changeFilters: (query: DirectoryFilters) => void;
  page: number;
  turn: (page: number) => void;
  edit: (r: FormItem, tab?: number) => void;
  remove: (r: FormItem) => void;
  report: (id: string, tab: 1 | 2) => void;
  models: () => void;
}) {
  const rows = directoryRows(items, team.members, stages);
  const visible = selectForms(rows, filters);
  const pages = Math.ceil(visible.length / pageSize);
  const active = Math.min(page, Math.max(0, pages - 1));
  const filtered = filters.text || filters.filter !== "all" || filters.sort !== "default";
  const update = (next: Partial<DirectoryFilters>) => {
    changeFilters({ ...filters, ...next });
    turn(0);
  };
  const reset = <button type="button" onClick={() => update(defaults)}>
    <X aria-hidden /> Limpar filtros
  </button>;
  return (
    <section className="wf-card wf-directory" aria-label="Seus formulários">
      <div className="wf-toolbar">
        <h2><FolderOpen aria-hidden />Seus formulários <span aria-live="polite" className="wp-count">{visible.length}</span></h2>
        {items.length > 0 && (
          <div className="wf-filters">
            <label className="wf-find">
              <Search aria-hidden />
              <input type="search" value={filters.text} aria-label="Buscar formulário"
                placeholder="Nome, responsável ou funil" onChange={(e) => update({ text: e.target.value })} />
            </label>
            <select aria-label="Situação" value={filters.filter}
              onChange={(e) => update({ filter: e.target.value as DirectoryFilters["filter"] })}>
              {Object.entries(filterLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <select aria-label="Ordenar formulários" value={filters.sort}
              onChange={(e) => update({ sort: e.target.value as DirectoryFilters["sort"] })}>
              {Object.entries(sortLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            {filtered && visible.length > 0 && reset}
          </div>
        )}
      </div>
      {visible.slice(active * pageSize, (active + 1) * pageSize).map(({ item: r, owner, destination }) => {
        const title = r.draft.title;
        return (
          <article className="wf-entry" key={r.id}>
            <div className="wf-meta">
              <i aria-hidden><FileText /></i>
              <div>
                <div className="wf-title">
                  <button type="button" className="bare" onClick={() => edit(r)}>{title}</button>
                  <FormStatus item={r} />
                </div>
                {r.live && r.hasChanges ? (
                  <button type="button" className="bare wf-pending" onClick={() => edit(r, 5)}>
                    <Pencil aria-hidden /> Revisar alterações não publicadas
                  </button>
                ) : (
                  <div className="wf-route">
                    <span><ListFilter aria-hidden />{destination}</span>
                    <span><UserRound aria-hidden />{owner}</span>
                  </div>
                )}
              </div>
            </div>
            <div className="wf-stats">
              <div><span><Eye aria-hidden />Visitas</span><strong>{r.views.toLocaleString("pt-BR")}</strong></div>
              <button type="button" className="bare" aria-label={"Ver respostas de " + title}
                onClick={() => report(r.id, 1)}>
                <span><Send aria-hidden />Respostas</span><strong>{r.total.toLocaleString("pt-BR")}</strong>
              </button>
              <div><span><TrendingUp aria-hidden />Conversão</span>
                <strong>{r.views ? (r.total / r.views).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 }) : "—"}</strong>
              </div>
            </div>
            <div className="wf-row wf-controls">
              <button type="button" aria-label={"Editar " + title} onClick={() => edit(r)}><Pencil aria-hidden />Editar</button>
              <button type="button" title="Resultados" aria-label={"Resultados de " + title}
                onClick={() => report(r.id, 2)}><ChartNoAxesCombined aria-hidden /></button>
              {r.live && <CopyLink item={r} />}
              <button type="button" title="Publicação" aria-label={"Publicação " + title}
                onClick={() => edit(r, 3)}><Globe aria-hidden /></button>
              <button type="button" title="Duplicar" aria-label={"Duplicar " + title} onClick={() => edit({
                ...r, id: "", revision: 0, views: 0, total: 0, live: false, hasChanges: false,
                draft: { ...r.draft, paused: false, title: title.slice(0, 92) + " · Cópia" },
              })}><Copy aria-hidden /></button>
              <button type="button" className="wf-delete" title="Excluir formulário"
                aria-label={"Excluir formulário " + title} onClick={() => remove(r)}><Trash2 aria-hidden /></button>
            </div>
          </article>
        );
      })}
      {!visible.length && (items.length ? (
        <EmptyState icon={Search} title="Nenhum formulário encontrado"
          description="Tente buscar por outro nome, responsável ou funil." action={reset} />
      ) : (
        <EmptyState icon={Inbox} title="Crie seu primeiro formulário"
          description="Escolha um modelo, ajuste os campos e defina onde cada contato vai entrar no funil."
          action={<button type="button" onClick={models}>Ver modelos</button>} />
      ))}
      {pages > 1 && (
        <div className="wf-pages">
          <PageControls label="Paginação dos formulários" page={active + 1} pages={pages}
            previous={<button type="button" disabled={!active} onClick={() => turn(active - 1)}><ChevronLeft aria-hidden/><span>Anterior</span></button>}
            next={<button type="button" disabled={active + 1 >= pages} onClick={() => turn(active + 1)}><span>Próxima</span><ChevronRight aria-hidden/></button>} />
        </div>
      )}
    </section>
  );
}
