"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Search, Star, ListOrdered } from "lucide-react";
import {
  workspaceMenu,
  menuMatches,
  categoryFor,
  favoritePath,
} from "@/lib/workspace-menu";
import { type NavItem, isNavActive } from "@/lib/nav";
import { saveMenuFavorites } from "@/app/menu-actions";
import { CrmDialog } from "./ui/crm-dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import s from "./workspace-menu.module.css";

type Menu = ReturnType<typeof workspaceMenu>;
export function FindButton({
  open,
  compact = false,
}: {
  open: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      className={"wp-nav-link " + s.find}
      onClick={open}
      aria-label="Buscar módulo"
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      title="Buscar módulo e organizar favoritos"
    >
      <Search size={17} aria-hidden />
      {!compact && (
        <>
          Buscar módulo<kbd aria-hidden>⌘ K</kbd>
        </>
      )}
    </button>
  );
}
export function ModuleList({
  menu,
  render,
  pathname,
  unread,
}: {
  menu: Menu;
  render: (i: NavItem) => ReactNode;
  pathname: string;
  unread: number;
}) {
  return (
    <>
      {menu.pinned.length > 0 && (
        <>
          <p>Favoritos</p>
          {menu.pinned.map(render)}
        </>
      )}
      {menu.sections.length > 0 && <p>Módulos</p>}
      {menu.sections.map(
        ({ label, icon: Icon, items, separated, dividers }, i) => {
          const active = items.some((item) => isNavActive(pathname, item.href));
          return (
            <details
              key={label + i}
              open={active}
              data-separated={(separated && i > 0) || undefined}
              className={s.group}
            >
              <summary className="wp-nav-link">
                <Icon size={18} aria-hidden />
                <span className="min-w-0">{label}</span>
                {unread > 0 && items.some((item) => item.badge) && (
                  <span className={s.count}>
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
                <ChevronDown size={15} aria-hidden className="ml-auto" />
              </summary>
              <div>
                {items.map((item, index) => (
                  <div key={item.href}>
                    {index > 0 && dividers.includes(item.href) && (
                      <hr className="my-2 border-[var(--wp-side-line)]" />
                    )}
                    {render(item)}
                  </div>
                ))}
              </div>
            </details>
          );
        },
      )}
    </>
  );
}
export function ModuleSearch({
  layout,
  items,
  selected,
  onClose,
  organize,
  navigate,
}: {
  layout: Menu["layout"];
  items: NavItem[];
  selected: Set<string>;
  onClose: () => void;
  organize: () => void;
  navigate: () => void;
}) {
  const [q, search] = useState("");
  const [pinned, set] = useState(selected);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const groupOf = (item: NavItem) =>
    layout.find((section) => section.items.some((i) => i.href === item.href))
      ?.label ?? categoryFor(item).label;
  const results = items.filter((item) =>
    menuMatches(item.label + " " + groupOf(item), q),
  );
  async function toggle(path: string) {
    const next = new Set(pinned);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    wait(true);
    fail("");
    try {
      await saveMenuFavorites([...next]);
      set(next);
    } catch {
      fail("Não foi possível salvar seus favoritos. Tente novamente.");
    } finally {
      wait(false);
    }
  }
  return (
    <CrmDialog
      title="Buscar módulo"
      icon={Search}
      description="Marque a estrela para manter o módulo nos favoritos da sua conta."
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={organize}>
            <ListOrdered size={16} />
            Organizar menu
          </Button>
          <Button disabled={busy} onClick={onClose}>
            Concluir
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Input
          data-dialog-autofocus
          aria-label="Pesquisar módulos"
          value={q}
          placeholder="Busque por nome ou categoria"
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (!busy && e.key === "Enter" && !e.nativeEvent.isComposing)
              e.currentTarget.parentElement?.querySelector("a")?.click();
          }}
        />
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}
        <div className="max-h-[48dvh] overflow-y-auto">
          {!results.length && (
            <p role="status" className="p-4 text-sm text-text-2">
              Nenhum módulo encontrado.
            </p>
          )}
          {results.map((item) => {
            const path = favoritePath(item.href),
              active = pinned.has(path);
            return (
              <div
                key={item.href}
                className="flex items-center gap-1 border-b last:border-0"
              >
                <Link
                  href={item.href}
                  onClick={(e) => (busy ? e.preventDefault() : navigate())}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 hover:bg-subtle"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-text">
                    <item.icon size={18} />
                  </span>
                  <span className="text-sm font-semibold">
                    {item.label}
                    <span className="block text-xs font-normal text-text-2">
                      {groupOf(item)}
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  disabled={busy}
                  className="grid size-11 shrink-0 place-items-center rounded-xl text-text-2 hover:bg-subtle aria-pressed:text-brand-text"
                  aria-label={"Favorito · " + item.label}
                  aria-pressed={active}
                  onClick={() => toggle(path)}
                >
                  <Star size={18} fill={active ? "currentColor" : "none"} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </CrmDialog>
  );
}
