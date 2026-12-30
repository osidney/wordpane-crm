import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecurringDashboard } from "@/components/asaas/recurring-dashboard";
import { SubscriptionImport } from "@/components/asaas/subscription-import";
import { addPage, chosen, resolveRows, searchRows, selectRows, status } from "@/components/asaas/subscription-selection";
import type { ImportItem, ImportPreview } from "@/lib/asaas-import";

const item: ImportItem = {
  customer: "cus_1", id: "sub_1", description: "Manutenção", value: 149,
  name: "Clínica", cycle: "MONTHLY", nextDueDate: "2027-01-01", status: "ACTIVE",
  contact: { id: "1", name: "Consultório" }, match: "document", linked: false,
  lastFour: "1111",
};
const page = (items: ImportItem[]): ImportPreview => ({
  items, environment: "sandbox", canLinkContacts: true, nextOffset: items.length, hasMore: false,
});

describe("Importação de assinaturas no Financeiro", () => {
  it("mostra o atalho de importação em Assinaturas somente com acesso de escrita", () => {
    const markup = (write: boolean, tab = true) => renderToStaticMarkup(createElement(RecurringDashboard, {
      canWrite: write, initialSubscriptions: tab,
    }));
    expect(markup(false)).not.toContain("Importar do Asaas");
    expect(markup(true)).toContain("Importar do Asaas");
    expect(markup(true, false)).not.toContain("Importar do Asaas");
  });

  it("exibe as etapas, o histórico e o carregamento inicial sem exemplos fictícios", () => {
    const html = renderToStaticMarkup(createElement(SubscriptionImport, { onClose() {} }));
    expect(html).toContain("Selecionar");
    expect(html).toContain("Conferir");
    expect(html).toContain("Concluir");
    expect(html).toContain("Histórico de importações");
    expect(html).toContain("Buscando assinaturas");
    expect(html).not.toContain("Confirmar vínculo");
  });

  it("seleciona as 19 assinaturas ativas por ID mesmo com o mesmo pagador e preserva a escolha entre páginas", () => {
    const rows = addPage([], page(Array.from({ length: 19 }, (_, i) => ({ ...item, id: "sub_" + i }))), true);
    expect(chosen(rows)).toHaveLength(19);
    const newPage = addPage(selectRows(rows, rows.slice(0, 5), false),
      page([item, { ...item, id: "sub_19" }]));
    expect(newPage).toHaveLength(20);
    expect(chosen(newPage)).toHaveLength(14);
    const selected = selectRows(newPage, searchRows(newPage, "sub_19"), true);
    expect(chosen(selected)).toHaveLength(15);
    expect(chosen(selected).map(choice => choice.id)).not.toContain("sub_1");
  });

  it("bloqueia duplicadas e exige revisão de conflitos, sem incluir inativas por padrão", () => {
    const rows = addPage([], page([
      { ...item, linked: true },
      { ...item, id: "sub_2", match: "ambiguous" },
      { ...item, id: "sub_3", match: "conflict" },
      { ...item, id: "sub_4", status: "INACTIVE" },
      { ...item, id: "sub_5", reason: "Revisar" },
      { ...item, id: "sub_6", match: "payer" },
    ]), true);
    expect(rows.map(status)).toEqual(["linked", "pending", "pending", "ready", "pending", "ready"]);
    expect(chosen(rows).map(choice => choice.id)).toEqual(["sub_6"]);
    expect(chosen(selectRows(rows, rows, true)).map(choice => choice.id)).toEqual(["sub_4", "sub_6"]);
    expect(chosen(resolveRows(rows, rows, null))).toHaveLength(5);
  });

  it("permite somente acompanhamento explícito sem contato quando o perfil não pode vinculá-lo", () => {
    const rows = addPage([], { ...page([item]), canLinkContacts: false }, true);
    expect(chosen(rows)).toEqual([]);
    expect(chosen(resolveRows(rows, rows, null))[0]?.contactId).toBeNull();
  });

  it("a busca por fatura preserva a escolha manual e envia somente os dados para conferência", () => {
    const rows = addPage([], page([item]), true);
    const manual = resolveRows(rows, rows, { id: "2", name: "Estúdio" });
    const merged = addPage(manual, page([{ ...item, invoiceNumber: "0001234" }]));
    expect(merged).toHaveLength(1);
    for (const query of ["#1234", "estudio", "clinica", "manutencao"]) expect(searchRows(merged, query)).toHaveLength(1);
    expect(chosen(merged)).toEqual([{
      customer: "cus_1", id: "sub_1", description: "Manutenção", value: 149, cycle: "MONTHLY",
      nextDueDate: "2027-01-01", status: "ACTIVE", contactId: "2",
    }]);
  });
});
