import { legalStages } from "./legal";

export const caseQueues = {
  all: "Todos os casos",
  open: "Em aberto",
  mine: "Sob minha gestão",
  triage: "Aguardando triagem",
  late: "Com prazo vencido",
} as const;
export const casesPerPage = 20;

export function caseFilters(query: {
  busca?: string;
  status?: string;
  fila?: string;
  pagina?: string;
}) {
  const { busca, status, fila, pagina } = query;
  return {
    search: typeof busca === "string" ? busca.trim().slice(0, 100) : "",
    stage:
      typeof status === "string" && Object.hasOwn(legalStages, status)
        ? (status as keyof typeof legalStages)
        : undefined,
    queue:
      typeof fila === "string" && Object.hasOwn(caseQueues, fila)
        ? (fila as keyof typeof caseQueues)
        : ("all" as const),
    page:
      typeof pagina === "string" && /^[1-9][0-9]{0,5}$/.test(pagina)
        ? Number(pagina)
        : 1,
  };
}
export type CaseFilters = ReturnType<typeof caseFilters>;

export function casesHref({ search, stage, queue, page }: CaseFilters) {
  const params = new URLSearchParams();
  if (search) params.set("busca", search);
  if (stage) params.set("status", stage);
  if (queue !== "all") params.set("fila", queue);
  if (page > 1) params.set("pagina", String(page));
  return "/advocacia" + (params.size ? "?" + params : "");
}

export function caseHrefWithFilters(id:string, filters:CaseFilters) {
  const query = new URLSearchParams(casesHref(filters).split("?")[1]);
  query.set("caso",id);
  return "/advocacia?" + query;
}

export const deadlineQueues = {
  all: "Em acompanhamento",
  pending: "A confirmar",
  unassigned: "Sem responsável",
  late: "Vencidos",
} as const;
export type DeadlineQueue = keyof typeof deadlineQueues;

export function deadlineFilters(query:{prazo?:string;pagina?:string}) {
  return {
    queue: typeof query.prazo==="string" && Object.hasOwn(deadlineQueues,query.prazo)
      ? query.prazo as DeadlineQueue : "all" as const,
    page:caseFilters(query).page,
  };
}

export function deadlinesHref(queue:DeadlineQueue, page=1) {
  const query = new URLSearchParams({guia:"prazos"});
  if (queue!=="all") query.set("prazo",queue);
  if (page>1) query.set("pagina",String(page));
  return "/advocacia?" + query;
}
