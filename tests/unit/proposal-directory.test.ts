import { describe, expect, it } from "vitest";
import { matches, proposalDirectory, proposalTemplate } from "@/components/proposals/directory";
import type { Document, Summary } from "@/lib/proposals";

const today = "2026-12-30";
const row: Summary = {
  id: "p-1", title: "Instalação", customerName: "Clínica Central", contactId: "a",
  status: "published", totalCents: 48000, updatedAt: today, dueDate: "2027-01-31", validUntil: today,
};

describe("Painel de propostas", () => {
  it("inclui o dia atual e o terceiro dia, inclusive na virada do ano", () => {
    for (const date of [today, "2027-01-02"]) {
      expect(matches({ ...row, validUntil: date }, "soon", today)).toBe(true);
    }
    expect(matches({ ...row, validUntil: "2027-01-03" }, "soon", today)).toBe(false);
    expect(matches({ ...row, validUntil: "2027-01-03" }, "open", today)).toBe(true);
  });

  it("não confunde vencimento de cobrança com validade ou inclui propostas aceitas e rascunhos", () => {
    const old = { ...row, validUntil: "2026-12-29" };
    expect(matches(old, "expired", today)).toBe(true);
    expect(matches(old, "open", today)).toBe(false);
    expect(matches(old, "soon", today)).toBe(false);
    for (const status of ["accepted", "draft"] as const) {
      expect(matches({ ...row, status }, "soon", today)).toBe(false);
      expect(matches({ ...old, status }, "expired", today)).toBe(false);
    }
  });

  it("busca com acentos ou por ID, combina filtros e não altera a ordem original", () => {
    const other = { ...row, id: "p-2", totalCents: 53000, validUntil: "2027-01-02" };
    const items = [row, other, { ...row, id: "p-3", status: "draft" as const }];
    expect(proposalDirectory(items, today, "  CLINICA  ", "soon", "value")).toEqual([other, row]);
    expect(proposalDirectory(items, today, "instalacao", "open", "validity")).toEqual([row, other]);
    expect(proposalDirectory(items, today, "P-2", "", "recent")).toEqual([other]);
    expect(items[0]).toBe(row);
  });

  it("localiza o serviço entre várias propostas do mesmo contato", () => {
    const ads = { ...row, id: "p-2", dealTitle: "Tráfego pago", leadId: "anuncios" };
    const site = { ...row, id: "p-3", dealTitle: "Site", leadId: "site" };
    expect(proposalDirectory([site,ads],today,"trafego","","recent")).toEqual([ads]);
  });

  it("reaproveita apenas o conteúdo comercial em nova proposta", () => {
    const content = {
      title: row.title, description: "Serviço", deliveryTerms: "Em 7 dias", terms: "À vista",
      items: [{ name: "Visita", description: "", unitCents: 48000, quantity: 1, productId: null }],
      billingType: "PIX" as const,
    };
    const doc: Document = {
      ...row, ...content, status: "accepted", issuer: "Emitente",
      customer: { name: row.customerName, email: "exemplo@empresa.test" },
    };
    const linked = { ...doc, leadId: "site", dealTitle: "Site" };
    expect(proposalTemplate(linked)).toEqual(content);
  });
});
