"use client";

import { useRef, useState } from "react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Announcements,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { GripVertical, ListOrdered, Minus, Plus, Trash2 } from "lucide-react";
import { saveMenuOrder } from "@/app/menu-actions";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  CUSTOM_MENU,
  MAX_MENU_SEPARATORS,
  MENU_SEPARATOR,
  menuOrderEntries,
  type NavGroup,
  type NavItem,
} from "@/lib/nav";

type Row = { key: string; entry: string };

function MenuRow({
  id,
  item,
  label,
  busy,
  remove,
}: {
  id: string;
  item?: NavItem;
  label: string;
  busy: boolean;
  remove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: busy });
  const Icon = item?.icon ?? Minus;
  return (
    <li
      ref={setNodeRef}
      data-menu-separator={!item || undefined}
      style={{
        transform: transform
          ? "translate3d(0," + transform.y + "px,0)"
          : undefined,
        transition,
      }}
      className={
        "relative flex min-h-11 items-center gap-2 px-1 " +
        (isDragging
          ? "z-10 rounded-lg bg-brand-tint shadow-md ring-1 ring-inset ring-brand "
          : item
            ? "border-b bg-card last:border-b-0"
            : "my-1 rounded-lg border border-dashed bg-subtle text-text-2")
      }
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        disabled={busy}
        aria-label={"Mover " + label}
        aria-roledescription="item reordenável"
        className="grid size-10 shrink-0 touch-none cursor-grab place-items-center rounded-lg text-text-3 hover:bg-brand-tint hover:text-brand-text focus-visible:ring-2 focus-visible:ring-brand active:cursor-grabbing"
      >
        <GripVertical size={19} aria-hidden />
      </button>
      <Icon size={16} className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 break-words text-sm">{label}</span>
      {!item && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-9 text-danger-text"
          aria-label={"Remover " + label}
          disabled={busy}
          onClick={remove}
        >
          <Trash2 size={15} />
        </Button>
      )}
    </li>
  );
}
export function MenuOrganizer({
  items,
  defaults,
  groups,
  onClose,
}: {
  items: NavItem[];
  defaults: NavGroup[];
  groups: NavGroup[];
  onClose: () => void;
}) {
  const nextKey = useRef(0);
  const toRows = (nav: NavGroup[]): Row[] =>
    menuOrderEntries(nav).map((entry, index) => ({
      entry,
      key: "initial-" + index,
    }));
  const [rows, setRows] = useState(() => toRows(groups));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const byHref = new Map(items.map((item) => [item.href, item]));
  const count = rows.filter(({ entry }) => entry === MENU_SEPARATOR).length;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const ids = rows.map((r) => r.key);
  const position = (id: string | number) => ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      "Item na posição " + position(active.id) + " selecionado.",
    onDragOver: ({ over }) =>
      over ? "Posição " + position(over.id) + " de " + rows.length : undefined,
    onDragEnd: ({ over }) =>
      over ? "Item colocado na posição " + position(over.id) : "Ordem mantida.",
    onDragCancel: () => "Movimento cancelado.",
  };
  function move({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id || busy) return;
    setRows((current) => {
      const from = current.findIndex((r) => r.key === active.id),
        to = current.findIndex((r) => r.key === over.id);
      return from < 0 || to < 0 ? current : arrayMove(current, from, to);
    });
  }

  function addSeparator() {
    if (count >= MAX_MENU_SEPARATORS) return;
    const separator = {
      key: "added-" + nextKey.current++,
      entry: MENU_SEPARATOR,
    };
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
      const isDefault =
        entries.length === standard.length &&
        entries.every((entry, index) => entry === standard[index]);
      await saveMenuOrder(isDefault ? [] : [CUSTOM_MENU, ...entries]);
      onClose();
    } catch {
      setError("Não foi possível salvar a ordem. Tente novamente.");
      setBusy(false);
    }
  }

  let separatorNumber = 0;
  return (
    <CrmDialog
      title="Organizar meu menu"
      icon={ListOrdered}
      onClose={onClose}
      busy={busy}
      compact
      closeLabel="Fechar"
      footer={
        <div className="flex w-full flex-wrap justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => setRows(toRows(defaults))}
          >
            Restaurar padrão
          </Button>
          <Button type="button" disabled={busy} onClick={() => void save()}>
            {busy ? "Salvando…" : "Salvar ordem"}
          </Button>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex-1 min-w-40 text-sm text-text-2">
          Arraste pelos seis pontos para mudar a ordem dos itens e separadores.
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={addSeparator}
          disabled={busy || count >= MAX_MENU_SEPARATORS}
        >
          <Plus size={15} aria-hidden /> Adicionar separador
        </Button>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={move}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "Pressione espaço para mover, use as setas, confirme com espaço ou cancele com Escape.",
          },
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol aria-label="Ordem do menu" className="rounded-xl border">
            {rows.map(({ key, entry }) => {
              const item = byHref.get(entry);
              if (!item && entry !== MENU_SEPARATOR) return null;
              return (
                <MenuRow
                  key={key}
                  id={key}
                  item={item}
                  label={item?.label ?? "Separador " + ++separatorNumber}
                  busy={busy}
                  remove={() =>
                    setRows((prev) => prev.filter((r) => r.key !== key))
                  }
                />
              );
            })}
          </ol>
        </SortableContext>
      </DndContext>
      {error && (
        <p className="mt-3 text-sm text-danger-text" role="alert">
          {error}
        </p>
      )}
    </CrmDialog>
  );
}
