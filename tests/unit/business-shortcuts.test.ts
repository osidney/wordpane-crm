import { it, expect } from "vitest";
import { businessShortcuts } from "@/components/agent/business-shortcuts";
import { verticalCatalog, type VerticalId } from "@/lib/verticals";
import type { BusinessConversationGroup } from "@/lib/business-conversation";

const fixture = (
  module: VerticalId,
  query: string,
): BusinessConversationGroup => ({
  module,
  records: [
    {
      id: "r",
      title: "Ficha",
      detail: "",
      href: verticalCatalog[module].path + "?" + query,
    },
  ],
});

it.each<[VerticalId, string, string]>([
  ["projects", "projeto=1", "/projetos?projeto=1&guia=etapas"],
  ["legal", "caso=2", "/advocacia?caso=2&secao=documentos"],
  ["agency", "conta=3#projeto-6", "/agencias?conta=3#contratos"],
  ["aesthetics", "guia=packages&pacote=4", "/esteticas?guia=appointments"],
  [
    "petshop",
    "guia=pets&tutor=5&pet=6",
    "/petshops?guia=reservas&tutor=5&pet=6",
  ],
  ["clinic", "guia=recepcao&paciente=7", "/clinicas?guia=agenda&contato=7"],
  [
    "barber",
    "guia=acompanhamento&contato=8",
    "/barbearias?guia=agenda&contato=8",
  ],
  ["agro", "propriedade=9", "/agro?guia=catalogo"],
  [
    "food",
    "guia=pedidos&loja=8&pedido=9&contato=10",
    "/cardapios?guia=pedidos&loja=8&contato=10",
  ],
])(
  "preserva ficha e atalho sem ação automática em %s",
  (module, query, url) => {
    const group = fixture(module, query);
    const [visible] = businessShortcuts(
      [group],
      [verticalCatalog[module].name],
    );
    expect(visible?.paths[0]?.record.href).toBe(group.records[0]!.href);
    expect(visible?.paths[0]?.shortcut?.[1]).toBe(url);
  },
);
it("exclui módulos não consultados e fichas externas ou indisponíveis", () => {
  const group = fixture("legal", "caso=2");
  expect(businessShortcuts([group], ["Clínicas"])).toEqual([]);
  group.records[0]!.href = "https://example.test/advocacia?caso=2";
  expect(businessShortcuts([group], ["Advocacia"])).toEqual([]);
  expect(businessShortcuts([], ["Advocacia"])).toEqual([]);
});
