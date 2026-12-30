import { z } from "zod";
import { foodState, type Product } from "@/lib/food";

const term=z.string().trim().max(100).catch("");
const uuid=z.uuid().optional().catch(undefined);
export const foodQuery=z.object({
  visao:z.enum(["cozinha","lista"]).optional().catch(undefined),
  guia:z.string().optional(), nova:z.literal("sim").optional().catch(undefined),
  loja:z.uuid().optional(), pedido:uuid, produto:uuid,
  prazo:z.literal("atrasados").optional().catch(undefined),
  estado:foodState.optional().catch(undefined),
  origem:z.enum(["web","whatsapp","ifood"]).optional().catch(undefined),
  disponibilidade:z.enum(["disponivel","esgotado"]).optional().catch(undefined),
  contato:z.string().trim().max(160).optional().catch(undefined),
  busca:term, cliente:term,
  pagina:z.coerce.number().int().min(1).max(100000).catch(1),
});

function normalized(term:string) {
  return term.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
}

export function menuMatches(menu:Product[],search:string,availability?:"disponivel"|"esgotado") {
  const text=normalized(search);
  return menu.filter(item=>(!availability || item.available===(availability==="disponivel"))
    && normalized(item.name+" "+item.category).includes(text));
}

export function orderFilters(query:z.infer<typeof foodQuery>, canViewContact:boolean):Record<string,string> {
  const params:Record<string,string>={};
  if(query.visao) params.visao=query.visao;
  if(canViewContact&&query.contato) params.contato=query.contato;
  if(query.busca) params.busca=query.busca;
  if(query.prazo) params.prazo=query.prazo;
  else if(query.estado) params.estado=query.estado;
  if(query.origem) params.origem=query.origem;
  if(query.pagina>1) params.pagina=String(query.pagina);
  return params;
}

export function queueMetricFilters(filters:Record<string,string>, metric:string) {
  const next = {...filters};
  const active = metric === filters.estado || metric === filters.prazo;
  delete next.pagina;
  delete next.prazo;
  delete next.estado;
  if (!active) next[metric === "atrasados" ? "prazo" : "estado"] = metric;
  return next;
}
