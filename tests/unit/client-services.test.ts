import { describe, expect, it } from "vitest";
import { dealSum, serviceTotals, servicePath, dealLabel, type Deal } from "@/lib/client-services";

function entry(id:string, changes:Partial<Deal> = {}): Deal {
  return { id, title:id, service:id, stage:"Ganha", kind:"won", cycle:"once", amount:350000, currency:"BRL", owner:null,
    created:new Date(0), state:"active",shared:false, ...changes };
}
describe("Carteira de serviços do cliente",()=>{
  it("mantém o site, a hospedagem e duas vendas em aberto independentes",()=>{
    const summary=serviceTotals([entry("Site"),entry("Hospedagem",{cycle:"monthly",amount:9900}),
      entry("Tráfego",{cycle:"monthly",kind:"open",amount:150000}),entry("Social",{cycle:"monthly",kind:"open",amount:120000}),
      entry("Antigo",{cycle:"monthly",kind:"lost"})]);
    expect(summary.won).toHaveLength(2);
    expect(summary.open).toHaveLength(2);
    expect(dealSum(summary.monthly)).toContain("99,00");
    expect(dealSum(summary.once)).toContain("3.500,00");
    expect(dealSum(summary.possibleMonthly)).toContain("2.700,00");
  });
  it("exclui mensalidades inativas sem apagar uma venda pontual entregue",()=>{
    const summary=serviceTotals([entry("Site",{state:"ended"}),entry("A",{cycle:"monthly",state:"paused"}),entry("B",{cycle:"monthly",state:"ended"})]);
    expect(summary.monthly).toEqual([]);
    expect(summary.once).toHaveLength(1);
  });
  it("não mistura moedas, nem confunde ausência de valor com cortesia",()=>{
    expect(dealSum([entry("A",{amount:null})])).toBe("—");
    const sum=dealSum([entry("A",{amount:0}),entry("B",{currency:"USD",amount:100})]);
    expect(sum).toContain("0,00");expect(sum).toContain("1,00");expect(sum.split(" · ")).toHaveLength(2);
  });
  it("preserva contato, serviço e contexto ao alternar abas",()=>{
    const url = new URL(servicePath("a/b","1&2","agenda"),"https://local.invalid");
    expect(Object.fromEntries(url.searchParams)).toEqual({contato:"a/b",negocio:"1&2",aba:"agenda"});
    expect(dealLabel(entry("123",{service:"Hospedagem"}))).toBe("Hospedagem");
  });
});
