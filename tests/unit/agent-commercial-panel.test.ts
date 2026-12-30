import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CommercialEvidence } from "@/lib/agent-evidence";
import { CommercialEvidencePanel } from "@/components/agent/commercial-evidence";
import { SourceEvidence } from "@/components/agent/source-evidence";

function render(patch: Partial<CommercialEvidence>) {
  return renderToStaticMarkup(
    createElement(CommercialEvidencePanel, {
      evidence: {
        catalog: "loaded",
        items: 7,
        offers: 0,
        products: 0,
        matched: [],
        outcome: "available",
        ...patch,
      },
    }),
  );
}

describe("Fontes comerciais do Laboratório", () => {
  it("explica a comparação refeita sem atribuir um erro de preço ao modelo", () => {
    const html = render({ outcome: "clarify", reason: "ambiguous", resolution: "catalog_price" });
    expect(html).toContain("Preço conferido no catálogo");
    expect(html).toContain("preços atuais do catálogo");
    expect(html).not.toContain("preço divergente");
  });

  it("distingue a correção do preço de uma pausa para revisão", () => {
    const html = render({ outcome: "blocked", reason: "price", resolution: "catalog_price" });
    expect(html).toContain("Preço conferido no catálogo");
    expect(html).toContain("preço divergente");
    expect(html).not.toContain("Resposta bloqueada");
    expect(render({ outcome: "blocked", reason: "document", resolution: "review" }))
      .toContain("Revisão da equipe");
  });

  it("distingue itens disponíveis de itens usados na resposta", () => {
    const html = render({ matched: ["Plano Aurora"] });
    expect(html).toContain("Catálogo de Propostas · 7 itens");
    expect(html).toContain("Sem preço a conferir");
    expect(html).not.toContain("Plano Aurora");
    expect(html).not.toContain("Dados conferidos");
    expect(html).not.toContain("propostas vigentes");
  });

  it("mostra somente nomes validados e preserva o texto do catálogo", () => {
    const html = render({
      items: 1,
      offers: 1,
      products: 2,
      outcome: "verified",
      matched: ["Plano <360>", "Gestão & criação"],
    });
    expect(html).toContain("1 item · 1 proposta vigente · 2 produtos da loja");
    expect(html).toContain("Dados conferidos");
    expect(html).toContain("Plano &lt;360&gt;");
    expect(html).toContain("Gestão &amp; criação");
  });

  it.each([
    ["forbidden", "Habilite “Consultar catálogo”"],
    ["disabled", "Ative o módulo Propostas"],
    ["empty", "Cadastre ou desarquive um item"],
  ] as const)(
    "orienta sobre catálogo indisponível em %s",
    (catalog, action) => {
      const html = render({
        catalog,
        items: 0,
        reason: "no_catalog",
        outcome: "blocked",
      });
      expect(html).toContain("Resposta bloqueada");
      expect(html).toContain(action);
    },
  );

  it("explica a ambiguidade sem sugerir que um pacote foi escolhido", () => {
    const html = render({
      outcome: "clarify",
      reason: "ambiguous",
      matched: ["Plano Sol"],
    });
    expect(html).toContain("Pedir esclarecimento");
    expect(html).toContain("nome completo");
    expect(html).not.toContain("Plano Sol");
  });

  it("orienta a conferir o valor sem reproduzir dados rejeitados", () => {
    const html = render({
      outcome: "blocked",
      reason: "price",
      matched: ["R$ 980,00"],
    });
    expect(html).toContain("Confira o valor unitário");
    expect(html).not.toContain("980");
  });

  it("mantém os trechos de documentos separados do catálogo", () => {
    const html = renderToStaticMarkup(
      createElement(SourceEvidence, {
        hits: [
          {
            id: "1",
            source: "Soluções e valores",
            version: 1,
            chunk: 1,
            part: "Conheça os serviços",
            matched: [],
            semantic: [],
          },
        ],
      }),
    );
    expect(html).toContain("Trechos de documentos consultados (1)");
    expect(html).toContain("Soluções e valores");
    expect(html).not.toContain("Catálogo de Propostas");
  });
});
