import type { RecordForm } from "@/lib/form-studio";
import type { TeamDirectory } from "@/lib/work-queue";

export type FormItem = RecordForm & { hasChanges?: boolean };
export type Stage = { id: string; name: string; fid: string; funnel: string };

export function formState(r: FormItem) {
  return r.live ? "Publicado" : r.draft.paused ? "Pausado" : "Rascunho";
}

export const filterLabels = {
  all: "Todas as situações",
  live: "Publicados",
  draft: "Rascunhos",
  paused: "Pausados",
  changed: "Alterações não publicadas",
  unanswered: "Com visitas e sem respostas",
};

export const sortLabels = {
  default: "Ordem padrão",
  title: "Nome de A a Z",
  answers: "Mais respostas",
  views: "Mais visualizações",
  conversion: "Maior conversão",
};

export type DirectoryFilters = {
  text: string;
  filter: keyof typeof filterLabels;
  sort: keyof typeof sortLabels;
};

export const defaults: DirectoryFilters = { text: "", filter: "all", sort: "default" };

function normalize(text: string) {
  return text.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function directoryRows(items: FormItem[], members: TeamDirectory["members"], stages: Stage[]) {
  const names = new Map(members.map((m) => [m.id, m.name]));
  const destinations = new Map(stages.map((stage) => [stage.id, stage]));
  return items.map((item) => {
    const { draft } = item;
    const owner = draft.rotate ? "Rodízio da equipe" : names.get(draft.owner) ?? "Revisar responsável";
    const stage = destinations.get(draft.stage);
    const destination = stage ? stage.funnel + " → " + stage.name :
      draft.stage ? "Revisar etapa" : "Primeira etapa aberta";
    const search = normalize([draft.title, owner, destination].join(" "));
    return { item, owner, destination, search };
  });
}

export function selectForms(rows: ReturnType<typeof directoryRows>, filters: DirectoryFilters) {
  const words = normalize(filters.text).split(/\s+/);
  return rows.filter(({ item, search }) => {
    if (!words.every((word) => search.includes(word))) return false;
    switch (filters.filter) {
      case "live": return item.live;
      case "draft": return formState(item) === "Rascunho";
      case "paused": return formState(item) === "Pausado";
      case "changed": return item.live && item.hasChanges;
      case "unanswered": return item.live && item.views > 0 && !item.total;
      default: return true;
    }
  }).sort(({ item: a }, { item: b }) => {
    switch (filters.sort) {
      case "title": return a.draft.title.localeCompare(b.draft.title, "pt-BR");
      case "views": return b.views - a.views;
      case "answers": return b.total - a.total;
      case "conversion": {
        // Sem visualizações a taxa é desconhecida, mesmo que haja respostas.
        const rate = (r: FormItem) => r.views ? r.total / r.views : -1;
        return rate(b) - rate(a) || b.views - a.views;
      }
      default: return 0;
    }
  });
}
