"use client";
import css from "./catalog-layout.module.css";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { Search, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { templates, type Template } from "@/lib/agent-catalog";
import { packs } from "@/lib/agent-install";
import { type Team } from "@/lib/agent-team";
import { verticalCatalog, verticalIds, type VerticalId } from "@/lib/verticals";

const categories = Array.from(new Set(templates.map((t) => t.category)));
const segments = Array.from(
  new Set(templates.map((t) => t.segment ?? "Uso geral")),
).sort((a, b) => a.localeCompare(b, "pt-BR"));
const bySlug = new Map(templates.map((t) => [t.slug, t]));
const packed = packs.map((p) => ({
  ...p,
  items: p.slugs.map((s) => bySlug.get(s)!),
}));
const field = "min-w-0 rounded-xl border bg-card px-3 h-10 text-sm";
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const defaults = {
  q: "",
  segment: "",
  module: "",
  category: "",
  page: 1,
  n: 12,
  order: "",
  view: "",
  layout: "",
};
type Prefs = {
  stars: string[];
  recent: string[];
  agent?: typeof defaults;
  team?: typeof defaults;
};
type Context = { key: string; active: VerticalId[] };
const initial: Prefs = { stars: [], recent: [] };
function load(key: string): Prefs {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "null");
    if (parsed && Array.isArray(parsed.stars) && Array.isArray(parsed.recent))
      return parsed;
  } catch {}
  return initial;
}
export function useCatalogBrowser(teams: boolean, team: Team) {
  const [context, setContext] = useState<Context>();
  const [prefs, setPrefs] = useState<Prefs>(initial);
  const [warning, warn] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const tab = teams ? "team" : "agent";
  const f = { ...defaults, ...prefs[tab] };
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/agent/catalog-context", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const ctx: Context = await res.json();
        if (controller.signal.aborted) return;
        ctx.key = "wp-catalog-v1:" + ctx.key;
        setContext(ctx);
        setPrefs((p) => ({
          ...load(ctx.key),
          ...(p[tab] ? { [tab]: p[tab] } : {}),
        }));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          warn("Não foi possível carregar favoritos e módulos ativos.");
      });
    return () => controller.abort();
  }, [tab]);
  function save(p: Prefs) {
    setPrefs(p);
    if (context)
      try {
        localStorage.setItem(context.key, JSON.stringify(p));
      } catch {
        warn("As preferências serão mantidas apenas nesta tela.");
      }
  }
  function update(p: Partial<typeof defaults>) {
    save({ ...prefs, [tab]: { ...f, page: 1, ...p } });
  }
  const installed = new Set(team.agents.map((a) => a.policy?.template));
  const compatible = (t: Template) =>
    !t.module || !!context?.active.includes(t.module);
  const matches = (items: Template[], id: string, title = "") => {
    const segment = (t: Template) => t.segment ?? "Uso geral";
    if (
      !items.some(
        (t) =>
          (!f.category || t.category === f.category) &&
          (!f.segment || segment(t) === f.segment) &&
          (!f.module || t.module === f.module),
      )
    )
      return false;
    if (f.view === "stars" && !prefs.stars.includes(id)) return false;
    if (f.view === "recent" && !prefs.recent.includes(id)) return false;
    if (f.view === "used" && !items.every((t) => installed.has(t.slug)))
      return false;
    if (f.view === "new" && !items.some((t) => t.segment)) return false;
    if (f.view === "active" && !items.every(compatible)) return false;
    return (
      !f.q ||
      normalize(
        [
          title,
          ...items.flatMap((t) => [
            t.agent.name,
            t.agent.role,
            t.category,
            segment(t),
            t.focus,
            t.keywords,
            ...t.skills,
          ]),
        ].join(" "),
      ).includes(normalize(f.q))
    );
  };
  function sort<T>(items: T[], name: (v: T) => string, id: (v: T) => string) {
    if (f.order === "az")
      items.sort((a, b) => name(a).localeCompare(name(b), "pt-BR"));
    else if (f.view === "recent")
      items.sort(
        (a, b) => prefs.recent.indexOf(id(a)) - prefs.recent.indexOf(id(b)),
      );
    return items;
  }
  const agents = teams
    ? []
    : sort(
        templates.filter((t) => matches([t], t.slug)),
        (t) => t.agent.name,
        (t) => t.slug,
      );
  const groups = teams
    ? sort(
        packed.filter((p) => matches(p.items, p.name, p.name)),
        (p) => p.name,
        (p) => p.name,
      )
    : [];
  const total = teams ? groups.length : agents.length;
  const pages = Math.max(1, Math.ceil(total / f.n));
  const page = Math.min(pages, Math.max(1, f.page)),
    start = (page - 1) * f.n;
  function go(page: number) {
    update({ page });
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: "start" });
  }
  const toolbar = (
    <div
      ref={top}
      tabIndex={-1}
      className={css.toolbar+" grid min-w-0 grid-cols-1 gap-3 rounded-2xl border bg-card p-4 focus:outline-none"}
    >
      <div className={css.bar}>
        <label className={field + " flex items-center gap-2"}>
          <Search size={16} />
          <input
            type="search"
            value={f.q}
            onChange={(e) => update({ q: e.target.value })}
            className="min-w-0 flex-1 bg-transparent"
            aria-label={teams ? "Buscar equipe" : "Buscar agente ou habilidade"}
            placeholder={
              teams
                ? "Buscar equipe ou integrante"
                : "Buscar agente ou habilidade"
            }
          />
        </label>
        <select
          className={field}
          aria-label="Segmento"
          value={f.segment}
          onChange={(e) => update({ segment: e.target.value })}
        >
          <option value="">Todos os segmentos</option>
          {segments.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          className={field}
          aria-label="Módulo de negócio"
          value={f.module}
          onChange={(e) => update({ module: e.target.value })}
        >
          <option value="">Todos os módulos</option>
          {verticalIds.map((s) => (
            <option key={s} value={s}>
              {verticalCatalog[s].name}
            </option>
          ))}
        </select>
      </div>
      <div className={css.bar}>
        <select
          className={field}
          aria-label="Exibir"
          value={f.view}
          onChange={(e) => update({ view: e.target.value })}
        >
          <option value="">Todo o catálogo</option>
          <option value="stars">Favoritos</option>
          <option value="recent">Usados recentemente</option>
          <option value="used">
            {teams ? "Todos os perfis instalados" : "Na equipe"}
          </option>
          <option value="new">Novidades</option>
          <option value="active" disabled={!context}>
            Módulo ativo ou uso geral
          </option>
        </select>
        <select
          className={field}
          aria-label="Ordenar"
          value={f.order}
          onChange={(e) => update({ order: e.target.value })}
        >
          <option value="">Ordem sugerida</option>
          <option value="az">Nome · A–Z</option>
        </select>
        <select
          className={field}
          aria-label="Visualização"
          value={f.layout}
          onChange={(e) => update({ layout: e.target.value })}
        >
          <option value="">Cards</option>
          <option value="list">Lista</option>
        </select>
        <Button variant="outline" onClick={() => update(defaults)}>
          Limpar filtros
        </Button>
      </div>
      <div
        role="group"
        aria-label="Filtrar por especialidade"
        className="flex flex-wrap gap-1.5 border-t pt-3"
      >
        {["", ...categories].map((c) => (
          <Button
            key={c}
            size="sm"
            aria-pressed={c === f.category}
            variant={c === f.category ? "default" : "outline"}
            onClick={() => update({ category: c })}
          >
            {c || "Todos"}
          </Button>
        ))}
      </div>
      {warning && (
        <p role="status" className="text-sm">
          {warning}
        </p>
      )}
    </div>
  );
  const pagination = (
    <nav
      aria-label="Páginas da biblioteca"
      className={css.pager+" min-w-0 rounded-2xl border bg-card px-4 py-2 text-sm"}
    >
      <div className={css.track}>
      <span aria-live="polite">
        {total ? start + 1 : 0}–{Math.min(start + f.n, total)} de {total}
      </span>
      <select
        className={field}
        value={f.n}
        aria-label="Itens por página"
        onChange={(e) => update({ n: Number(e.target.value) })}
      >
        {[12, 24, 48].map((n) => (
          <option key={n} value={n}>
            {n} por página
          </option>
        ))}
      </select>
      <div className={css.numbers}>
        <PageControls
          previous={<Button
          variant="outline"
          size="sm"
          disabled={page === 1}
          onClick={() => go(page - 1)}
        ><PageLeft aria-hidden/><span>Anterior</span></Button>}
          next={<Button
          variant="outline"
          size="sm"
          disabled={page === pages}
          onClick={() => go(page + 1)}
        ><span>Próxima</span><PageRight aria-hidden/></Button>}>{Array.from({ length: pages }, (_, i) => i + 1)
          .filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1)
          .map((n, i, arr) => (
            <span key={n} className={css.number}>
              {i > 0 && arr[i - 1] !== n - 1 ? <span className={css.dots}>…</span> : null}
              <Button
                aria-current={page === n ? "page" : undefined}
                variant={page === n ? "default" : "outline"}
                size="sm"
                onClick={() => go(n)}
              >
                {n}
              </Button>
            </span>
          ))}</PageControls>
      </div></div>
    </nav>
  );
  function favorite(id: string, title: string) {
    const starred = prefs.stars.includes(id);
    return (
      <Button
        variant="ghost"
        size="icon"
        className="ml-auto shrink-0"
        aria-label={"Favorito · " + title}
        aria-pressed={starred}
        disabled={!context}
        onClick={() =>
          save({
            ...prefs,
            stars: starred
              ? prefs.stars.filter((s) => s !== id)
              : [...prefs.stars, id],
          })
        }
      >
        <Star
          size={17}
          className={starred ? "fill-amber-400 text-amber-600" : "text-text-3"}
        />
      </Button>
    );
  }
  function recent(id: string) {
    save({
      ...prefs,
      recent: [id, ...prefs.recent.filter((v) => v !== id)].slice(0, 30),
    });
  }
  return {
    toolbar,
    pagination,
    total,
    agents: agents.slice(start, start + f.n),
    groups: groups.slice(start, start + f.n),
    favorite,
    recent,
    list: f.layout === "list",
  };
}
