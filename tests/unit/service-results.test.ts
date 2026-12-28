import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ServiceResults, servicePaymentHistory } from "@/components/contacts/service-results";
import type { Deal } from "@/lib/client-services";

const deal: Deal = { id:"a", title:"Site", service:null, stage:"Ganha", kind:"won", cycle:"once",
  amount:20000, currency:"BRL", owner:null, created:new Date(0), state:"active", shared:false };
const deals: Deal[] = [deal, { ...deal, id:"b", title:"Suporte", cycle:"monthly", kind:"open", stage:"Proposta", amount:12500 }];
const paid = { deal:"a", date:"2026-04-12", paidAt:"2026-05-01", amount:3500, status:"Paga" };

it("acumula pagamentos por data efetiva e separa os que só têm vencimento", () => {
  const rows = [paid, { ...paid, paidAt:"2026-02-13" }, { ...paid, paidAt:"2026-05-07" },
    { ...paid, paidAt:null }, { ...paid, paidAt:"2026-02-31", date:"" },
    { ...paid, status:"Estornada" }, { ...paid, status:"Vencida" }, { ...paid, deal:"b" }];
  expect(servicePaymentHistory(rows, new Set(["a"]))).toEqual({
    paid: [{ period:"2026-02", count:1, amount:3500, accumulated:3500 },
      { period:"2026-05", count:2, amount:7000, accumulated:10500 }],
    due: [{ period:"2026-04", count:1, amount:3500, accumulated:3500 }], undated:1,
  });
  expect(servicePaymentHistory(rows, new Set(["b"])).paid).toHaveLength(1);
});

it("não apresenta receita sem pagamentos nem mostra recebimentos sem acesso", () => {
  const empty = renderToStaticMarkup(createElement(ServiceResults, { deals, payments:[], finance:true }));
  expect(empty).toContain("Ainda não há pagamentos");
  expect(empty).not.toContain("Detalhar por mês");
  const hidden = renderToStaticMarkup(createElement(ServiceResults, { deals, payments:[paid], finance:false }));
  expect(hidden).not.toContain("Recebimentos acumulados");
  expect(hidden).toContain("Potencial mensal");
  expect(hidden).toContain("Contratados · 1");
  expect(hidden).toContain("Em aberto · 1");
});

it("identifica competência, aponta para a ficha e separa o potencial de cada moeda", () => {
  const html = renderToStaticMarkup(createElement(ServiceResults, { contactId:"p", finance:true,
    deals:[...deals, { ...deals[1]!, id:"c", currency:"USD" }], payments:[{ ...paid, paidAt:null }] }));
  expect(html).toContain("Por competência de vencimento");
  expect(html).toContain("contato=p&amp;negocio=b");
  expect(html).toContain("Moeda do potencial mensal");
  expect(html).toContain("<small>100%</small>");
  expect(html).not.toContain("<small>50%</small>");
});
