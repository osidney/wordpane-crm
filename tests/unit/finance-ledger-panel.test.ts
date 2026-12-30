import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FinanceRow } from "@/lib/finance-ledger";
import { FinanceLedger, FinanceLinks, type Ledger, type LedgerFilters } from "@/components/asaas/finance-ledger";

const direct: FinanceRow = {
  id:"pay_service", title:"Consultoria", name:"Estúdio Aurora", cents:19900, due:"2026-12-29",
  kind:"Avulsa", origin:"Asaas", state:"received", invoice:"https://example.test/fatura",
  lead:null, subscription:null, method:"Pix",
};
const data: Ledger = {
  simulated:true, environment:"sandbox", failures:[], today:"2026-12-29",
  choices:[{ id:direct.id, title:direct.title },{ id:"sub_8", title:"Sem faturas" }],
  rows:[
    { ...direct, id:"pay_a", name:"Cliente anterior", due:"2026-11-15", origin:"CRM" },
    { ...direct, id:"pay_b", name:"Bistrô", state:"overdue", origin:"Cardápio", orderUrl:"/cardapios?pedido=7", orderLabel:"Pedido #7" },
    direct,
    { ...direct, id:"pay_c", name:"Aula particular", origin:"Proposta", state:"open", proposalUrl:"/propostas?id=1" },
    { ...direct, id:"pay_d", name:"Mensalidade", kind:"Recorrente", subscription:"sub_8", due:"2027-01-30" },
  ],
};
function ledger(filters: Partial<LedgerFilters> = {}, initialDetail?: string, canWrite=false, source=data) {
  return renderToStaticMarkup(createElement(FinanceLedger,{
    data:source, initialFilters:{ status:"all", period:"all", query:"", ...filters },
    openSubscription:()=>{}, initialDetail, canWrite, onChange:()=>{},
    renderMetrics: scope => createElement("p", null, "Métricas com " + scope.length + " registros"),
  }));
}

describe("Financeiro · cobranças e vínculos", () => {
  it("separa as ações de importação da listagem e mantém a navegação da fatura", () => {
    const list = ledger({}, direct.id);
    expect(list).not.toContain("Importar do Asaas");
    expect(list).not.toContain("Vincular por ID");
    expect(list).not.toContain("Parar de acompanhar");
    expect(list).toContain("Abrir fatura");
    expect(list).toContain("Pix");
    expect(ledger({},direct.id,true)).toContain("Parar de acompanhar");
    expect(ledger({},"pay_a",true)).not.toContain("Parar de acompanhar");
  });
  it("filtra por vencimento no mês e mantém os indicadores antes de filtrar a situação",()=>{
    const html = ledger({period:"month",status:"received"});
    expect(html).toContain("Estúdio Aurora");
    expect(html).toContain("Métricas com 3 registros");
    for (const value of ["Mensalidade","Aula particular","Bistrô","Cliente anterior"]) expect(html).not.toContain(value);
  });
  it.each([
    [{origin:"Assinatura"},"Mensalidade"], [{origin:"Direta",period:"today"},"Estúdio Aurora"],
    [{origin:"Proposta"},"Aula particular"], [{kind:"Avulsa",query:"bistro"},"Pedido #7"],
    [{origin:"CRM"},"Cliente anterior"], [{through:"2026-11-30"},"Cliente anterior"],
  ] as const)("limita os resultados de %j", (filters, text)=>{
    const html = ledger(filters);
    expect(html).toContain(text);
    expect(html).toContain("Métricas com 1 registros");
  });
  it("mostra o pedido somente quando a cobrança oferece o destino autorizado",()=>{
    const detail = ledger({origin:"Cardápio"},"pay_b");
    expect(detail).toContain("Ver pedido");
    expect(detail).toContain('href="/cardapios?pedido=7"');
    const other = ledger({},direct.id,false, {...data, rows:[direct]});
    expect(other).not.toContain("Cardápio");
    expect(other).not.toContain("Ver pedido");
    expect(ledger({},"pay_c")).toContain('href="/propostas?id=1"');
    expect(ledger({},"pay_d")).toContain("Ver assinatura");
  });
  it("permite remover o vínculo mesmo sem faturas ou quando o provedor não responde",()=>{
    const html=renderToStaticMarkup(createElement(FinanceLinks,{data:{...data,rows:[],failures:["sub_8"]},onChange:()=>{}}));
    expect(html).toContain("Vincular por ID");
    expect(html).toContain("Consulta indisponível");
    expect(html).toContain("Parar de acompanhar Sem faturas");
    expect(html).not.toContain("Encerrar assinatura");
  });
});
