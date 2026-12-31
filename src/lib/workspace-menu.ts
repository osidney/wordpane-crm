import {
  Blocks,
  Store,
  BriefcaseBusiness,
  CalendarDays,
  Megaphone,
  MessagesSquare,
  Wallet,
} from "lucide-react";
import { type NavGroup, type NavItem } from "./nav";
import { instagramWorkspaceHref } from "./instagram-automations";
import { verticalCatalog, verticalIds } from "./verticals";
import { socialPath } from "./social-hub";

export const initialFavorites = [
  "/meu-dia",
  "/inbox",
  "/tarefas",
  "/agenda",
  "/pipeline",
  "/contacts",
];
const categories = [
  {
    label: "Comercial",
    icon: BriefcaseBusiness,
    paths: [
      "/prospeccao",
      "/propostas",
      "/servicos",
      "/contratos",
      "/contacts",
      "/pipeline",
    ],
  },
  {
    label: "Marketing",
    icon: Megaphone,
    paths: [
      "/marketing",
      socialPath,
      instagramWorkspaceHref,
      "/campanhas",
      "/email-marketing",
      "/formularios",
    ],
  },
  {
    label: "Atendimento",
    icon: MessagesSquare,
    paths: ["/inbox", "/emails", "/follow-up"],
  },
  {
    label: "Financeiro",
    icon: Wallet,
    paths: ["/recorrencias", "/banco-inter", "/notas-fiscais"],
  },
  {
    label: "Negócios",
    icon: Store,
    paths: ["/academias", ...verticalIds.filter(id => id !== "projects").map(id => verticalCatalog[id].path)],
  },
  {
    label: "Rotina",
    icon: CalendarDays,
    paths: ["/meu-dia", "/agenda", "/tarefas"],
  },
];
const management = { label: "Gestão", icon: Blocks };
export function categoryFor(item: NavItem) {
  return (
    categories.find((section) => section.paths.includes(item.href)) ??
    management
  );
}

export function favoritePath(href: string) {
  return href === instagramWorkspaceHref ? socialPath : href;
}

// Trabalha somente com itens já autorizados e mantém a sequência configurada pelo usuário.
export function workspaceMenu(
  groups: NavGroup[],
  favorites: string[] | undefined,
  custom: boolean,
) {
  const selected = new Set((favorites ?? initialFavorites).map(favoritePath));
  const all = groups.flatMap((g) => g.items);
  const pinned = all.filter((item) => selected.has(favoritePath(item.href)));
  const named = groups.some((g) => g.title);
  if (named || (!custom && favorites)) {
    const rank = [...selected];
    pinned.sort(
      (a, b) =>
        rank.indexOf(favoritePath(a.href)) - rank.indexOf(favoritePath(b.href)),
    );
  }
  const layout = custom
    ? groups.map((group, i) => {
        const category = group.items[0]
          ? categoryFor(group.items[0])
          : management;
        return {
          label:
            group.title ||
            (group.items.every((item) => categoryFor(item) === category)
              ? category.label
              : "Grupo " + (i + 1)),
          icon: category.icon,
          separated: group.separated ?? (i > 0 && !named),
          dividers: group.dividers ?? [],
          items: group.items,
        };
      })
    : [...categories, management].map((section) => ({
        label: section.label,
        icon: section.icon,
        separated: false,
        dividers: [] as string[],
        items: all.filter((item) => categoryFor(item) === section),
      }));
  const sections = layout
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (item) => !selected.has(favoritePath(item.href)),
      ),
    }))
    .filter((section) => section.items.length);
  return {
    pinned,
    sections,
    selected,
    layout: layout.filter((section) => section.items.length),
  };
}

export function menuMatches(text: string, query: string) {
  const normalize = (value: string) =>
    value.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "");
  const source = normalize(text);
  return normalize(query)
    .trim()
    .split(/\s+/)
    .every((term) => source.includes(term));
}
