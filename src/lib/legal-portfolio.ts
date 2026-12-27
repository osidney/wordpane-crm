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
