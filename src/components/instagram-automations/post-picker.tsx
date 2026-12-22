"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Film,
  ImageIcon,
  Search,
  LayoutGrid,
  List,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { instagramKeyword } from "@/lib/instagram-automations";
import { mediaRequest } from "@/lib/instagram-media-request";
import type { InstagramPostOption } from "@/server/instagram/send";
import { instagramAutomationEndpoint } from "./actions";

type Page = { posts: InstagramPostOption[]; next: string | null };
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });
function matches(item: InstagramPostOption, query: string) {
  const term = query.trim();
  if (!term) return true;
  const code = term.match(/instagram\.com\/(?:reels?|p|tv)\/([\w-]+)/i)?.[1];
  if (code) return item.url?.split(/[/?#]/).includes(code);
  const normalized = instagramKeyword(term);
  return (
    item.id.includes(term) ||
    item.url?.includes(term) ||
    (normalized
      ? instagramKeyword(item.caption).includes(normalized)
      : item.caption.includes(term))
  );
}

export function PostPicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (id: string[]) => void;
}) {
  const [items, setItems] = useState<InstagramPostOption[]>([]);
  const [next, setNext] = useState<string | null>();
  const [query, setQuery] = useState("");
  const [grid, setGrid] = useState(true);
  const [kind, setKind] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const seen = useRef(new Set<string>());
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  const [now] = useState(() => Date.now());
  const [period, setPeriod] = useState("");
  const [only, setOnly] = useState(false);
  const chosenIds = useMemo(() => new Set(value), [value]);
  const selected = items.find((p) => p.id === value.at(-1));
  function toggle(id: string) {
    onChange(
      chosenIds.has(id) ? value.filter((v) => v !== id) : [...value, id],
    );
  }
  const visible = useMemo(
    () =>
      items.filter(
        (p) =>
          (!period ||
            (p.publishedAt &&
              Date.parse(p.publishedAt) >= now - Number(period) * 86400000)) &&
          (!only || chosenIds.has(p.id)) &&
          (!kind || p.kind === kind) &&
          matches(p, query),
      ),
    [items, kind, query, period, only, chosenIds, now],
  );
  const merged = [...new Set([...value, ...visible.map((p) => p.id)])];
  async function load(all = false) {
    if (request.current || next === null) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      let cursor: string | null | undefined = next;
      const combined = new Map(items.map((p) => [p.id, p]));
      do {
        const url =
          instagramAutomationEndpoint +
          (cursor ? "?" + new URLSearchParams({ cursor }) : "");
        const page: Page = await mediaRequest<Page>(url, controller.signal);
        if (controller.signal.aborted) return;
        if (cursor) seen.current.add(cursor);
        const firstNew =
          !all &&
          cursor &&
          page.posts.find(
            (p) =>
              !combined.has(p.id) &&
              (!kind || p.kind === kind) &&
              matches(p, query),
          );
        for (const item of page.posts) combined.set(item.id, item);
        setItems([...combined.values()]);
        if (page.next && seen.current.has(page.next)) {
          setError(
            "A rede repetiu a página. Use o ID da mídia ou consulte novamente mais tarde.",
          );
          setNext(null);
          break;
        }
        cursor = page.next || null;
        setNext(cursor);
        if (firstNew)
          requestAnimationFrame(() => {
            const box = list.current;
            const button = box?.querySelector<HTMLElement>(
              '[data-post="' + firstNew.id + '"]',
            );
            if (box && button) box.scrollTop = button.offsetTop;
          });
      } while (all && cursor && !controller.signal.aborted);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error
            ? e.message
            : "Não foi possível consultar as publicações.",
        );
    } finally {
      request.current = null;
      setBusy(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <strong role="status" className="text-sm">
          {chosenIds.size} de 500 selecionadas
        </strong>
        {!!value.length && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange([]);
              setOnly(false);
            }}
          >
            Limpar seleção
          </Button>
        )}
      </div>
      {!!value.length && (
        <details className="min-w-0 text-xs">
          <summary className="cursor-pointer font-medium text-brand-text">
            Revisar seleção
          </summary>
          <div className="mt-1 grid max-h-36 gap-1 overflow-y-auto">
            {Array.from(chosenIds).map((id) => (
              <button
                type="button"
                key={id}
                onClick={() => toggle(id)}
                className="flex min-w-0 items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-left hover:bg-muted"
              >
                <span className="truncate">
                  {items.find((item) => item.id === id)?.caption || id}
                </span>
                <span className="text-brand-text">Remover</span>
              </button>
            ))}
          </div>
        </details>
      )}
      {next !== undefined && (
        <div className="grid min-w-0 gap-2 rounded-xl border bg-muted/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-1 text-sm">
            <strong>Publicações e Reels</strong>
            <span role="status" className="text-xs text-muted-foreground">
              {visible.length} de {items.length} carregadas
            </span>
          </div>
          <div className="relative min-w-0">
            <Search
              aria-hidden
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Buscar nas publicações carregadas"
              placeholder="Nome, legenda, link ou ID"
              className="pl-9"
              type="search"
              value={query}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              onChange={(e) => {
                setQuery(e.target.value);
                if (list.current) list.current.scrollTop = 0;
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              aria-label="Tipo de publicação"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                if (list.current) list.current.scrollTop = 0;
              }}
              className="min-h-9 max-w-full rounded-lg border bg-card px-2 text-sm"
            >
              <option value="">Todos os tipos</option>
              <option value="post">Posts</option>
              <option value="reel">Reels</option>
            </select>
            <select
              aria-label="Período da publicação"
              className="min-h-9 max-w-full rounded-lg border bg-card px-2 text-sm"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              <option value="">Todo o período</option>
              {[7, 30, 90, 180, 365].map((n) => (
                <option key={n} value={n}>
                  Últimos {n} dias
                </option>
              ))}
            </select>
            <div className="flex gap-1 rounded-xl bg-muted p-1">
              <Button
                type="button"
                variant={grid ? "outline" : "ghost"}
                size="sm"
                aria-pressed={grid}
                onClick={() => setGrid(true)}
              >
                <LayoutGrid className="size-4" />
                Grade
              </Button>
              <Button
                type="button"
                variant={!grid ? "outline" : "ghost"}
                size="sm"
                aria-pressed={!grid}
                onClick={() => setGrid(false)}
              >
                <List className="size-4" />
                Lista
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-sm">
            <Button
              size="sm"
              type="button"
              variant="outline"
              className="h-auto max-w-full whitespace-normal"
              disabled={
                busy ||
                !visible.length ||
                merged.length > 500 ||
                merged.length === chosenIds.size
              }
              onClick={() => onChange(merged)}
            >
              Selecionar filtradas ({visible.length})
            </Button>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={only}
                onChange={(e) => setOnly(e.target.checked)}
              />
              Só selecionadas
            </label>
          </div>
          {merged.length > 500 && (
            <p className="text-xs">
              Refine a busca para selecionar até 500 publicações.
            </p>
          )}
          {next && (
            <p className="text-xs text-muted-foreground">
              A seleção inclui somente os resultados carregados. Carregue todas
              as páginas para incluir as mais antigas.
            </p>
          )}
          <div
            ref={list}
            className={
              "relative grid auto-rows-max content-start grid-cols-1 max-h-[min(24rem,45dvh)] min-w-0 gap-2 overflow-y-auto overscroll-contain p-1 " +
              (grid ? "sm:grid-cols-2" : "")
            }
          >
            {visible.map((item) => {
              const chosen = chosenIds.has(item.id);
              const Icon = item.kind === "reel" ? Film : ImageIcon;
              return (
                <button
                  key={item.id}
                  data-post={item.id}
                  type="button"
                  role="checkbox"
                  aria-checked={chosen}
                  disabled={!chosen && chosenIds.size >= 500}
                  onClick={() => toggle(item.id)}
                  className="flex min-w-0 items-center gap-2 rounded-xl border bg-card p-2 text-left hover:border-primary focus-visible:ring-2 focus-visible:ring-primary aria-checked:border-primary aria-checked:bg-brand-tint"
                >
                  <span
                    className={
                      "relative grid shrink-0 place-items-center overflow-hidden rounded-lg bg-muted " +
                      (grid ? "size-16 sm:size-20" : "size-12")
                    }
                  >
                    <Icon className="size-4" aria-hidden />
                    {item.thumbnail && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        loading="lazy"
                        alt=""
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 size-full object-cover"
                        src={item.thumbnail}
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-1 text-xs font-semibold text-brand-text">
                      {item.kind === "reel" ? "Reel" : "Post"}
                      {item.publishedAt &&
                        " · " + date.format(new Date(item.publishedAt))}
                      {chosen ? (
                        <CheckCircle2 className="ml-auto size-4" />
                      ) : (
                        <span
                          className="ml-auto size-4 rounded border border-input"
                          aria-hidden
                        />
                      )}
                    </span>
                    <span className="line-clamp-2 text-sm [overflow-wrap:anywhere]">
                      {item.caption || item.id}
                    </span>
                  </span>
                </button>
              );
            })}
            {!visible.length && (
              <p className="col-span-full py-2 text-center text-sm">
                Nenhuma publicação encontrada
                {next ? " nas páginas carregadas" : ""}.
              </p>
            )}
          </div>
          {selected && (
            <div className="min-w-0 border-t pt-2 text-sm [overflow-wrap:anywhere]">
              {selected.thumbnail && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={selected.thumbnail}
                  className="mb-2 max-h-52 w-full rounded-lg bg-muted object-contain"
                  src={selected.thumbnail}
                  alt="Prévia da publicação selecionada"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              )}
              <strong>Selecionada</strong>{" "}
              {selected.url && (
                <a
                  className="text-brand-text underline"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={selected.url}
                >
                  Ver no Instagram
                </a>
              )}
              <p className="max-h-24 overflow-auto">
                {selected.caption || selected.id}
              </p>
            </div>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {busy ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => request.current?.abort()}
          >
            Parar busca
          </Button>
        ) : (
          next && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-auto max-w-full whitespace-normal"
              onClick={() => void load(true)}
            >
              {query.trim() ? "Buscar em todas" : "Carregar todas"}
            </Button>
          )
        )}
        {next !== null ? (
          <Button
            size="sm"
            variant="outline"
            type="button"
            className="justify-self-start"
            disabled={busy}
            onClick={() => void load()}
          >
            {busy
              ? "Carregando…"
              : error
                ? "Tentar novamente"
                : next
                  ? "Carregar mais antigas"
                  : "Buscar publicações"}
          </Button>
        ) : (
          !error && (
            <span className="text-xs text-muted-foreground">
              Fim das publicações disponíveis na integração.
            </span>
          )
        )}
      </div>
    </div>
  );
}
