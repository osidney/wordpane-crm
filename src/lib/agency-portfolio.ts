import { z } from "zod";
import type { AgencyFilter } from "@/server/agency/service";
import type { ProjectFilter } from "@/server/projects/service";

export const accountFilters = {
  todas: "Todas as contas", atrasos: "Em atraso", ajustes: "Com ajustes",
  aprovacoes: "Em aprovação", renovacoes: "Com renovação",
} as const satisfies Record<AgencyFilter,string>;
export const projectFilters = {
  all: "Todos", active: "Em andamento", planned: "Planejados",
  late: "Em atraso", paused: "Pausados", done: "Concluídos",
} as const satisfies Record<ProjectFilter,string>;

const term = z.string().trim().transform(value => value.slice(0,100)).catch("");
const page = z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).catch(1);
export const accountQuery = z.object({
  conta: z.uuid().optional(),
  busca: term,
  carteira: term,
  filtro: z.enum(Object.keys(accountFilters) as AgencyFilter[]).catch("todas"),
  pagina: page,
});
export const projectQuery = z.object({
  busca: term,
  situacao: z.enum(Object.keys(projectFilters) as ProjectFilter[]).catch("all"),
  pagina: page,
});

// A ficha de conta tem uma segunda busca, independente da busca na carteira.
export function accountLinks(params: z.output<typeof accountQuery>) {
  const search = params.conta ? params.carteira : params.busca;
  const context = {
    ...(search && { carteira: search }),
    ...(params.filtro !== "todas" && { filtro: params.filtro }),
    ...(params.pagina > 1 && { pagina: String(params.pagina) }),
  };
  return {
    context,
    list(filter: string = params.filtro, number = params.pagina) {
      const q = new URLSearchParams();
      if (search) q.set("busca",search);
      if (filter !== "todas") q.set("filtro",filter);
      if (number > 1) q.set("pagina",String(number));
      return q.size ? "/agencias?" + q : "/agencias";
    },
    account: (id:string) => "/agencias?" + new URLSearchParams({conta:id,...context}),
  };
}

export function projectLinks(params: z.output<typeof projectQuery>) {
  function list(filter: string = params.situacao, number = params.pagina) {
    const q = new URLSearchParams();
    if (params.busca) q.set("busca",params.busca);
    if (filter !== "all") q.set("situacao",filter);
    if (number > 1) q.set("pagina",String(number));
    return q.size ? "/projetos?" + q : "/projetos";
  }
  return {
    list,
    project(id:string,guide?:string) {
      const query = new URLSearchParams({projeto:id,...(guide && {guia:guide})});
      const context = list().split("?")[1];
      return "/projetos?" + query + (context ? "&" + context : "");
    },
  };
}
