import { describe, expect, it } from "vitest";
import {
  enrichmentInput,
  enrichmentSuggestions,
  type EnrichmentCandidate,
} from "@/server/prospecting/enrichment-model";
const company = {
  name: "Araucária Design",
  city: "Curitiba",
  website: "https://araucariadesign.com.br",
  profiles: [],
  people: [],
  edited_fields: [],
};
const info: EnrichmentCandidate = {
  name: company.name,
  source: "website",
  sourceUrl: "https://araucariadesign.com.br/contato",
  phone: "+55 41 99999-1234",
  email: "CONTATO@ARAUCARE.COM.BR",
  whatsapp: "https://wa.me/5541999991234",
};
const run = (
  items: EnrichmentCandidate[],
  record: Record<string, unknown> = company,
  shared = false,
) =>
  enrichmentSuggestions(
    record,
    items,
    ["phone", "email", "whatsapp", "cnpj"],
    ["website", "maps"],
    shared,
  );
describe("identidade e evidência no enriquecimento", () => {
  it("preenche apenas campos pedidos, com fonte comercial vinculada", () => {
    const found = run([info]);
    expect(found).toHaveLength(3);
    expect(found.every((s) => s.apply && s.sourceUrl === info.sourceUrl)).toBe(
      true,
    );
    expect(found.find((s) => s.field === "whatsapp")?.value).toBe(
      "5541999991234",
    );
  });
  it("uma empresa homônima ou domínio compartilhado exige revisão", () => {
    expect(
      run([{ ...info, sourceUrl: "https://outra.com.br" }]).every(
        (s) => !s.apply,
      ),
    ).toBe(true);
    expect(run([info], company, true).every((s) => !s.apply)).toBe(true);
    expect(run([{ ...info, city: "Manaus" }])).toEqual([]);
    expect(
      run([{ ...info, name: "Outra", sourceUrl: "https://outra.com.br" }]),
    ).toEqual([]);
  });
  it("preserva valores existentes, remoções manuais e dados em conflito", () => {
    const found = run([info, { ...info, phone: "5541999999999" }], {
      ...company,
      email: "vendas@araucariadesign.com.br",
      edited_fields: ["whatsapp"],
    });
    expect(found.length).toBe(4);
    expect(found.every((s) => !s.apply)).toBe(true);
  });
  it("valida CNPJ e rejeita WhatsApp presumido, página privada e URLs enganosas", () => {
    expect(
      run([{ ...info, whatsapp: info.phone, cnpj: "11.111.111/1111-11" }]).map(
        (v) => v.field,
      ),
    ).toEqual(["phone", "email"]);
    expect(
      run([{ ...info, cnpj: "11.222.333/0001-81" }]).find(
        (v) => v.field === "cnpj",
      )?.value,
    ).toBe("11222333000181");
    expect(run([{ ...info, sourceUrl: "http://127.0.0.1/admin" }])).toEqual([]);
    expect(
      run([{ ...info, whatsapp: "https://wa.me.bad.com/5541999991234" }]).some(
        (v) => v.field === "whatsapp",
      ),
    ).toBe(false);
  });
  it("exige consentimento, teto e escopo explícitos, com até 25 empresas", () => {
    const input = {
      requestId: crypto.randomUUID(),
      companyIds: [crypto.randomUUID()],
      fields: ["email"],
      sources: ["maps"],
      approvedChargeUsd: 0.5,
      consent: true,
    };
    expect(enrichmentInput.safeParse(input).success).toBe(true);
    for (const bad of [
      { consent: false },
      { approvedChargeUsd: 0 },
      { fields: [] },
      { sources: ["any"] },
      { companyIds: Array(26).fill(input.companyIds[0]) },
    ])
      expect(enrichmentInput.safeParse({ ...input, ...bad }).success).toBe(
        false,
      );
  });
});
