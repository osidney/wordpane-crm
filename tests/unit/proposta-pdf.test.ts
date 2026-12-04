import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import type { Document } from "@/lib/proposals";
import { generateProposalPdf } from "@/server/proposals/pdf";

describe("PDF comercial", () => {
  const document: Document = {
    id: "4ef9d92d-7090-44fb-aa8e-12ac3937d9cb",
    title: "Implantação e capacitação",
    issuer: "Equipe comercial",
    customer: { name: "Clínica Horizonte", email: "compras@example.test" },
    billingType: "PIX",
    validUntil: "2026-12-15",
    dueDate: "2026-12-20",
    description: "Implantação da central de atendimento.",
    deliveryTerms: "Cinco dias úteis.",
    terms: "Treinamento remoto.",
    status: "published",
    totalCents: 35000,
    items: [
      {
        name: "Configuração inicial",
        description: "Parametrização e revisão",
        quantity: 1,
        unitCents: 35000,
        productId: null,
      },
    ],
  };
  it("gera um documento A4 de uma página para uma proposta curta", async () => {
    const file = await PDFDocument.load(await generateProposalPdf(document));
    expect(file.getTitle()).toBe(document.title);
    expect(file.getAuthor()).toBe(document.issuer);
    expect(file.getPageCount()).toBe(1);
    expect(file.getPage(0).getWidth()).toBeCloseTo(595.28);
  });
  it("pagina descrições e itens extensos", async () => {
    const full = {
      ...document,
      items: Array.from({ length: 40 }, (_, n) => ({
        ...document.items[0]!,
        name: "Serviço " + (n + 1),
        description: "Implantação com treinamento. ".repeat(25),
      })),
    };
    const file = await PDFDocument.load(await generateProposalPdf(full));
    expect(file.getPageCount()).toBeGreaterThan(2);
  });
});
