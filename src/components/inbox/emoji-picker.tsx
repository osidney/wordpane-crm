"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Search, Smile, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { EMOJI_CATEGORIES, filterEmojis, type EmojiCategory } from "@/lib/emojis";

/**
 * 041 — Selector de emojis del compositor: botón con cara sonriente y un
 * panel con búsqueda y categorías. Elegir un emoji solo lo inserta; enviar
 * sigue siendo del operador.
 */
export function EmojiPicker({
  disabled,
  onSelect,
  onOpen,
  triggerContent,
  triggerLabel = "Emojis",
  triggerTitle = "Inserir emoji",
  triggerClassName,
  panelClassName,
  optionLabel = "Inserir emoji",
}: {
  disabled: boolean;
  onSelect: (emoji: string) => void;
  onOpen?: () => void;
  /** 072 — Lo que se pinta en el botón (el compositor usa la carita). */
  triggerContent?: ReactNode;
  triggerLabel?: string;
  triggerTitle?: string;
  triggerClassName?: string;
  /** 072 — Dónde se abre el panel; por defecto, encima del compositor. */
  panelClassName?: string;
  /** 072 — «Insertar emoji» en el compositor, «Reaccionar con» al reaccionar. */
  optionLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<EmojiCategory | "all">("all");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const id = useId();
  const visible = open && !disabled;

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!visible) return;
    searchBox.current?.focus({ preventScroll: true });
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [visible]);

  const matches = filterEmojis(search, category);
  const searching = search.trim().length > 0;

  return (
    <div ref={root} className="contents">
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-label={triggerLabel}
        title={triggerTitle}
        aria-expanded={visible}
        aria-controls={visible ? id : undefined}
        aria-haspopup="dialog"
        className={cn(
          triggerClassName ??
            "shrink-0 rounded p-1.5 text-text-3 transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-40",
          visible && "bg-brand-tint text-brand-ink"
        )}
        onClick={() => {
          if (!open) {
            setSearch("");
            setCategory("all");
            onOpen?.();
          }
          setOpen(!open);
        }}
      >
        {triggerContent ?? <Smile className="h-[18px] w-[18px]" strokeWidth={1.7} />}
      </button>
      {visible && (
        <div
          id={id}
          role="dialog"
          data-emoji-picker-panel
          aria-label="Seletor de emojis"
          className={cn(
            panelClassName ?? "absolute bottom-full left-2 right-2 z-30 mb-2 max-w-[365px]",
            "flex h-[min(385px,60dvh)] flex-col overflow-hidden rounded-2xl border border-border-strong bg-popover text-popover-foreground shadow-pop"
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-subtle px-3 py-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-lg bg-brand-tint text-brand-text">
                <Smile size={17} strokeWidth={1.8} aria-hidden />
              </span>
              <p className="text-sm font-semibold tracking-tight">{optionLabel === "Reagir com" ? "Escolher reação" : "Emojis"}</p>
            </div>
            <button
              type="button"
              aria-label="Fechar emojis"
              className="grid size-8 shrink-0 place-items-center rounded-full border bg-card text-text-2 hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <X className="h-4 w-4" strokeWidth={1.7} />
            </button>
          </div>
          <div className="relative mx-3 my-2.5 shrink-0">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-text-3" strokeWidth={1.7} />
            <input
              ref={searchBox}
              type="search"
              aria-label="Buscar emojis"
              placeholder="Buscar emoji…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCategory("all");
              }}
              className="w-full rounded-xl border border-border-strong bg-background py-2 pl-8 pr-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft"
            />
          </div>
          <div
            role="group"
            aria-label="Categorias de emojis"
            className="flex shrink-0 gap-1 overflow-x-auto border-b px-3 pb-2.5"
          >
            {[{ id: "all" as const, label: "Todos", icon: "🔎" }, ...EMOJI_CATEGORIES].map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                title={item.label}
                aria-pressed={!searching && category === item.id}
                onClick={() => {
                  setCategory(item.id);
                  setSearch("");
                }}
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg border border-transparent text-lg hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  !searching && category === item.id && "border-brand-soft bg-brand-tint"
                )}
              >
                <span aria-hidden="true">{item.icon}</span>
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-2">
            <p className="mb-1.5 text-xs font-semibold text-text-2">
              {searching
                ? "Resultados"
                : category === "all"
                  ? "Todos"
                  : EMOJI_CATEGORIES.find((item) => item.id === category)?.label}
            </p>
            {matches.length > 0 ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))] gap-1">
                {matches.map((emoji) => (
                  <button
                    key={emoji.value}
                    type="button"
                    title={emoji.label}
                    aria-label={`${optionLabel}: ${emoji.label}`}
                    onClick={() => onSelect(emoji.value)}
                    className="grid h-9 min-w-0 place-items-center rounded-lg text-2xl hover:bg-brand-tint focus-visible:bg-brand-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span aria-hidden="true">{emoji.value}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p role="status" className="py-6 text-center text-sm text-text-3">
                Nenhum emoji encontrado.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
