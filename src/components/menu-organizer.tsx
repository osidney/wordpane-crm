"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ListOrdered, Minus, Plus, Trash2, X } from "lucide-react";
import { saveMenuOrder } from "@/app/menu-actions";
import { Button } from "@/components/ui/button";
import panel from "@/components/customer-panel.module.css";
import { CUSTOM_MENU, MAX_MENU_SEPARATORS, MENU_SEPARATOR, menuOrderEntries, type NavGroup, type NavItem } from "@/lib/nav";

type Row = { key: string; entry: string };

export function MenuOrganizer({
  items, defaults, groups, onClose,
}: {
  items: NavItem[];
  defaults: NavGroup[];
  groups: NavGroup[];
  onClose: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const nextKey = useRef(0);
  const toRows = (nav: NavGroup[]): Row[] => menuOrderEntries(nav).map((entry, index) => ({ entry, key: "initial-" + index }));
  const [rows, setRows] = useState(() => toRows(groups));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const byHref = new Map(items.map((item) => [item.href, item]));
  const count = rows.filter(({ entry }) => entry === MENU_SEPARATOR).length;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function move(index: number, delta: number) {
    setRows((previous) => {
      const next = [...previous];
      const target = index + delta;
      if (target < 0 || target >= next.length) return previous;
      next.splice(target, 0, ...next.splice(index, 1));
      return next;
    });
  }

  function addSeparator() {
    if (count >= MAX_MENU_SEPARATORS) return;
    const separator = { key: "added-" + nextKey.current++, entry: MENU_SEPARATOR };
    setRows((previous) => {
      const next = [...previous];
      next.splice(Math.max(1, next.length - 1), 0, separator);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const entries = rows.map(({ entry }) => entry);
      const standard = menuOrderEntries(defaults);
      const isDefault = entries.length === standard.length && entries.every((entry, index) => entry === standard[index]);
      await saveMenuOrder(isDefault ? [] : [CUSTOM_MENU, ...entries]);
      onClose();
    } catch {
      setError("Não foi possível salvar a ordem. Tente novamente.");
      setBusy(false);
    }
  }

  let separatorNumber = 0;
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      className="m-auto max-h-[88dvh] w-[min(94vw,29rem)] overflow-hidden rounded-2xl border bg-background p-0 text-foreground shadow-xl open:flex open:flex-col backdrop:bg-black/40"
    >
      <header className={`${panel.header} crm-panel-heading`}>
        <div className="flex min-w-0 items-center gap-3">
          <span className={panel.headingIcon}><ListOrdered size={18} aria-hidden /></span>
          <h2 id={titleId} className={panel.heading}>Organizar meu menu</h2>
        </div>
        <button type="button" className={panel.close} disabled={busy} onClick={onClose} aria-label="Fechar">
          <X size={17} aria-hidden />
        </button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
        <div className="flex justify-end px-4 pt-3 sm:px-5">
          <Button type="button" size="sm" variant="outline" onClick={addSeparator} disabled={busy || count >= MAX_MENU_SEPARATORS}>
            <Plus size={15} aria-hidden /> Adicionar separador
          </Button>
        </div>
        <ol aria-label="Ordem do menu" className="px-4 py-2 sm:px-5">
          {rows.map(({ key, entry }, index) => {
            const item = byHref.get(entry);
            const separator = entry === MENU_SEPARATOR;
            if (!item && !separator) return null;
            const label = item?.label ?? "Separador " + ++separatorNumber;
            const Icon = item?.icon ?? Minus;
            return (
              <li key={key} data-menu-separator={separator || undefined} className={separator
                ? "my-1 flex min-h-10 items-center gap-2 rounded-lg border border-dashed bg-subtle px-2 text-text-2"
                : "flex min-h-10 items-center gap-2 border-b px-2 last:border-b-0"}>
                <Icon size={16} className="shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 break-words text-sm">{label}</span>
                {separator && (
                  <Button type="button" size="icon" variant="ghost" className="size-8 text-danger-text"
                    aria-label={"Remover " + label} disabled={busy}
                    onClick={() => setRows((previous) => previous.filter((row) => row.key !== key))}>
                    <Trash2 size={15} />
                  </Button>
                )}
                {([-1, 1] as const).map((delta) => {
                  const Arrow = delta < 0 ? ArrowUp : ArrowDown;
                  return (
                    <Button type="button" key={delta} size="icon" variant="ghost" className="size-8"
                      aria-label={(delta < 0 ? "Subir " : "Descer ") + label}
                      disabled={busy || !rows[index + delta]} onClick={() => move(index, delta)}>
                      <Arrow size={16} />
                    </Button>
                  );
                })}
              </li>
            );
          })}
        </ol>
        {error && <p className="px-5 py-2 text-sm text-danger-text" role="alert">{error}</p>}
      </div>
      <footer className="flex shrink-0 flex-wrap justify-between gap-2 border-t bg-card px-4 py-3 sm:px-5">
        <Button type="button" variant="outline" disabled={busy} onClick={() => setRows(toRows(defaults))}>Restaurar padrão</Button>
        <Button type="button" disabled={busy} onClick={() => void save()}>{busy ? "Salvando…" : "Salvar ordem"}</Button>
      </footer>
    </dialog>
  );
}
