import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProposalEditor } from "@/components/proposals/editor";
import type { ProposalDeal } from "@/lib/proposals";

const { list } = vi.hoisted(() => ({ list: vi.fn<() => ProposalDeal[]>() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/components/prospecting/common", () => ({
  useData: (path: string | null) => ({
    data: path?.startsWith("/api/contacts/")
      ? { contact: { id: "cliente", name: "Ateliê", phone: null }, profile: {} }
      : path?.startsWith("/api/proposals?choices=1") ? { deals: list() } : undefined,
  }),
}));

const site: ProposalDeal = {
  id:"site", title:"Site institucional", service:"Site", stage:"Proposta", funnel:"Vendas",
  amountCents: 230000, currency: "BRL", cycle:"once",
};
const ads: ProposalDeal = { ...site, id:"midia", title:"Tráfego pago", service:"Mídia", cycle:"monthly" };
function editor(leadId?: string, canCreateDeal=true) {
  return renderToStaticMarkup(createElement(ProposalEditor, {
    contactId:"cliente", leadId, products:[], today:"2026-12-01", canSelectDeal:true, canCreateDeal,
  }));
}
describe("Negociação no editor de propostas", () => {
  it("seleciona somente um cartão inequívoco ou aquele informado pelo funil", () => {
    list.mockReturnValue([site,ads]);
    expect(editor()).toContain('value="" selected="">Selecione a negociação');
    expect(editor("midia")).toContain('value="midia" selected="">Tráfego pago');
    expect(editor("midia")).toContain("sem criar uma assinatura automática");
    list.mockReturnValue([site]);
    expect(editor()).toContain('value="site" selected="">Site institucional');
    expect(editor("midia")).toContain("A negociação anterior não está disponível");
  });
  it("oferece criar uma negociação apenas com permissão de escrita", () => {
    list.mockReturnValue([]);
    expect(editor()).toContain("Nova negociação");
    expect(editor(undefined, false)).not.toContain("Nova negociação");
    expect(editor()).toContain("ainda não tem negociações");
  });
});
