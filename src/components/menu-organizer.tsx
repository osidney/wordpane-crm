"use client";
import { useRef, useState, type ReactNode } from "react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import {
  GripVertical,
  ListOrdered,
  SeparatorHorizontal,
  Plus,
  Trash2,
  Star,
  Folder,
  ChevronDown,
} from "lucide-react";
import { saveMenuOrder } from "@/app/menu-actions";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  CUSTOM_MENU,
  MAX_MENU_SEPARATORS,
  MAX_MENU_GROUPS,
  MENU_SEPARATOR,
  MENU_GROUP,
  validGroupName,
  type NavGroup,
} from "@/lib/nav";
import { workspaceMenu, favoritePath } from "@/lib/workspace-menu";
import s from "./organizer.module.css";
type Menu = ReturnType<typeof workspaceMenu>;
type Section = Menu["layout"][number] & { key: string };
function initial(menu: Menu) {
  const used = new Set<string>();
  return menu.layout.map((section, index) => {
    let label = section.label,
      n = 2;
    while (used.has(label)) label = section.label + " " + n++;
    used.add(label);
    return { ...section, label, key: "group-" + index };
  });
}
function Sort({
  id,
  label,
  busy,
  children,
  header = false,
}: {
  id: string;
  label: string;
  busy: boolean;
  children: ReactNode;
  header?: boolean;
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
  return (
    <div
      className={s.line}
      data-header={header || undefined}
      data-moving={isDragging || undefined}
      ref={setNodeRef}
      style={{
        transform: transform ? "translateY(" + transform.y + "px)" : undefined,
        transition,
      }}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        disabled={busy}
        aria-label={"Mover " + label}
        className={s.drag}
      >
        <GripVertical size={16} />
      </button>
      {children}
    </div>
  );
}
export function MenuOrganizer({
  menu,
  defaults,
  onClose,
}: {
  menu: Menu;
  defaults: NavGroup[];
  onClose: () => void;
}) {
  const next = useRef(0);
  const [groups, update] = useState<Section[]>(() => initial(menu));
  const [pinned, pin] = useState(() =>
    menu.pinned.map((i) => favoritePath(i.href)),
  );
  const [closed, collapse] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const items = defaults.flatMap((g) => g.items);
  const stars = pinned.flatMap((path) =>
    items.filter((i) => favoritePath(i.href) === path),
  );
  const starIds = stars.map((i) => "star" + i.href);
  const ids = groups.flatMap((g) => [
    g.key,
    ...(closed.includes(g.key) ? [] : g.items.map((i) => i.href)),
  ]);
  const dividers = groups.reduce(
    (n, g) => n + Number(g.separated) + g.dividers.length,
    0,
  );
  function patch(g: Section, changes: Partial<Section>) {
    update(groups.map((x) => (x === g ? { ...g, ...changes } : x)));
    fail("");
  }
  function add() {
    const key = "new-" + ++next.current;
    update([
      {
        key,
        label: "",
        icon: Folder,
        items: [],
        dividers: [],
        separated: false,
      },
      ...groups,
    ]);
    fail("");
  }
  function remove(g: Section) {
    const rest = groups.filter((x) => x !== g);
    const dest = rest[Math.max(0, groups.indexOf(g) - 1)]!;
    update(
      rest.map((x) =>
        x === dest ? { ...x, items: [...x.items, ...g.items] } : x,
      ),
    );
    fail("");
  }
  function relocate(path: string, dest: Section, index: number) {
    const source = groups.find((g) => g.items.some((i) => i.href === path));
    if (!source) return;
    const item = source.items.find((i) => i.href === path)!;
    update(
      groups.map((g) => {
        if (g === source && g === dest)
          return {
            ...g,
            items: arrayMove(g.items, g.items.indexOf(item), index),
          };
        if (g === source)
          return {
            ...g,
            items: g.items.filter((i) => i !== item),
            dividers: g.dividers.filter((x) => x !== path),
          };
        if (g === dest)
          return {
            ...g,
            items: [...g.items.slice(0, index), item, ...g.items.slice(index)],
          };
        return g;
      }),
    );
    collapse(closed.filter((k) => k !== dest.key));
    fail("");
  }
  function move({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id || busy) return;
    const from = String(active.id),
      to = String(over.id);
    if (starIds.includes(from)) {
      if (starIds.includes(to))
        pin(arrayMove(pinned, starIds.indexOf(from), starIds.indexOf(to)));
      return;
    }
    const target = groups.find(
      (g) => g.key === to || g.items.some((i) => i.href === to),
    );
    if (!target) return;
    const gi = groups.findIndex((g) => g.key === from);
    if (gi >= 0) {
      update(arrayMove(groups, gi, groups.indexOf(target)));
      return;
    }
    relocate(
      from,
      target,
      Math.max(
        0,
        target.items.findIndex((i) => i.href === to),
      ),
    );
  }
  async function save() {
    const names = groups.map((g) => g.label.trim());
    if (names.some((n) => !validGroupName(n)))
      return fail("Dê um nome a cada menu.");
    if (
      new Set(names.map((n) => n.toLocaleLowerCase("pt-BR"))).size !==
      names.length
    )
      return fail("Escolha nomes diferentes para os menus.");
    if (groups.some((g) => !g.items.length))
      return fail(
        "Adicione pelo menos um módulo a cada menu ou remova os menus vazios.",
      );
    const order = groups.flatMap((g, i) => [
      ...(i && g.separated ? [MENU_SEPARATOR] : []),
      MENU_GROUP + names[i],
      ...g.items.flatMap((item, j) => [
        ...(j && g.dividers.includes(item.href) ? [MENU_SEPARATOR] : []),
        item.href,
      ]),
    ]);
    const standard = workspaceMenu(defaults, [], false).layout;
    const restored =
      JSON.stringify(order) ===
      JSON.stringify(
        standard.flatMap((g) => [
          MENU_GROUP + g.label,
          ...g.items.map((i) => i.href),
        ]),
      );
    wait(true);
    try {
      const hidden = [...menu.selected].filter(
        (path) => !items.some((i) => favoritePath(i.href) === path),
      );
      await saveMenuOrder(restored ? [] : [CUSTOM_MENU, ...order], [
        ...pinned,
        ...hidden,
      ]);
      onClose();
    } catch {
      wait(false);
      fail("Não foi possível salvar o menu. Tente novamente.");
    }
  }
  function separator(active: boolean, label: string, toggle: () => void) {
    const action =
      (active ? "Remover" : "Adicionar") + " separador antes de " + label;
    return (
      <button
        type="button"
        title={action}
        aria-label={action}
        aria-pressed={active}
        disabled={!active && dividers >= MAX_MENU_SEPARATORS}
        onClick={toggle}
      >
        <SeparatorHorizontal size={16} />
      </button>
    );
  }
  return (
    <CrmDialog
      title="Organizar menu"
      icon={ListOrdered}
      onClose={onClose}
      busy={busy}
      closeLabel="Fechar"
      description="Personalize a navegação da sua conta."
      footer={
        <div className="grid w-full gap-2">
          {error && (
            <p role="alert" className="text-sm text-danger-text">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                update(initial(workspaceMenu(defaults, [], false)));
                collapse([]);
                fail("");
              }}
            >
              Restaurar padrão
            </Button>
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? "Salvando…" : "Salvar menu"}
            </Button>
          </div>
        </div>
      }
    >
      <fieldset disabled={busy} className={s.editor}>
        <div className={s.tools}>
          <span>Menus principais</span>
          <Button
            size="sm"
            onClick={add}
            disabled={groups.length >= MAX_MENU_GROUPS}
          >
            <Plus size={15} />
            Novo menu
          </Button>
        </div>
        <p>
          Arraste pelo ícone de pontos ou escolha o destino ao lado do módulo.
          Use <SeparatorHorizontal size={15} /> para separar itens. Os favoritos
          aparecem apenas no topo da barra.
        </p>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={move}
          accessibility={{
            screenReaderInstructions: {
              draggable:
                "Pressione espaço, mova com as setas e pressione espaço para concluir.",
            },
          }}
        >
          {stars.length > 0 && (
            <details className={s.stars}>
              <summary>
                <Star size={16} />
                Favoritos · {stars.length}
                <ChevronDown size={16} />
              </summary>
              <SortableContext
                items={starIds}
                strategy={verticalListSortingStrategy}
              >
                {stars.map((item) => (
                  <Sort
                    key={item.href}
                    id={"star" + item.href}
                    label={"favorito " + item.label}
                    busy={busy}
                  >
                    <item.icon size={16} />
                    <span>{item.label}</span>
                    <button
                      aria-label={"Desafixar " + item.label}
                      onClick={() =>
                        pin(pinned.filter((p) => p !== favoritePath(item.href)))
                      }
                    >
                      <Star size={16} fill="currentColor" />
                    </button>
                  </Sort>
                ))}
              </SortableContext>
            </details>
          )}
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            {groups.map((g, i) => {
              const hidden = closed.includes(g.key);
              const visible = g.items.filter(
                (item) => !pinned.includes(favoritePath(item.href)),
              ).length;
              return (
                <section
                  key={g.key}
                  className={s.group}
                  data-separated={(i > 0 && g.separated) || undefined}
                >
                  <Sort id={g.key} label={"menu " + g.label} busy={busy} header>
                    <button
                      aria-label={
                        (hidden ? "Expandir " : "Recolher ") + g.label
                      }
                      aria-expanded={!hidden}
                      onClick={() =>
                        collapse(
                          hidden
                            ? closed.filter((x) => x !== g.key)
                            : [...closed, g.key],
                        )
                      }
                    >
                      <ChevronDown
                        size={16}
                        style={{
                          transform: hidden ? "rotate(-90deg)" : undefined,
                        }}
                      />
                    </button>
                    <input
                      autoFocus={g.key.startsWith("new-")}
                      aria-label={"Nome do menu " + (i + 1)}
                      maxLength={36}
                      value={g.label}
                      placeholder="Nome do menu"
                      onChange={(e) => patch(g, { label: e.target.value })}
                    />
                    <small title="Módulos visíveis fora dos favoritos">
                      {visible}
                    </small>
                    {i > 0 &&
                      separator(g.separated, g.label, () =>
                        patch(g, { separated: !g.separated }),
                      )}
                    <button
                      aria-label={"Remover menu " + g.label}
                      title="Remover menu e manter os módulos no grupo vizinho"
                      disabled={groups.length === 1}
                      onClick={() => remove(g)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </Sort>
                  {!hidden && (
                    <>
                      {!g.items.length && (
                        <p>
                          Arraste um módulo para o título ou selecione este menu
                          como destino.
                        </p>
                      )}
                      {g.items.map((item, j) => {
                        const path = favoritePath(item.href),
                          star = pinned.includes(path),
                          divide = g.dividers.includes(item.href);
                        return (
                          <div
                            key={item.href}
                            data-separated={(j > 0 && divide) || undefined}
                          >
                            <Sort id={item.href} label={item.label} busy={busy}>
                              <item.icon size={16} />
                              <span>{item.label}</span>
                              <select
                                aria-label={"Menu de " + item.label}
                                value={g.key}
                                onChange={(e) => {
                                  const target = groups.find(
                                    (x) => x.key === e.target.value,
                                  )!;
                                  relocate(
                                    item.href,
                                    target,
                                    target.items.length,
                                  );
                                }}
                              >
                                {groups.map((t, index) => (
                                  <option key={t.key} value={t.key}>
                                    {t.label || "Menu " + (index + 1)}
                                  </option>
                                ))}
                              </select>
                              {j > 0 &&
                                separator(divide, item.label, () =>
                                  patch(g, {
                                    dividers: divide
                                      ? g.dividers.filter(
                                          (x) => x !== item.href,
                                        )
                                      : [...g.dividers, item.href],
                                  }),
                                )}
                              <button
                                type="button"
                                aria-label={"Favorito · " + item.label}
                                aria-pressed={star}
                                onClick={() =>
                                  pin(
                                    star
                                      ? pinned.filter((x) => x !== path)
                                      : [...pinned, path],
                                  )
                                }
                              >
                                <Star
                                  size={15}
                                  fill={star ? "currentColor" : "none"}
                                />
                              </button>
                            </Sort>
                          </div>
                        );
                      })}
                    </>
                  )}
                </section>
              );
            })}
          </SortableContext>
        </DndContext>
      </fieldset>
    </CrmDialog>
  );
}
