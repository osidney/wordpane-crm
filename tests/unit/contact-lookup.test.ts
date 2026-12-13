import { describe, expect, it, vi } from "vitest";
import { autofillContact, normalizeLookupCode, validCnpj } from "@/lib/contact-lookup";
import { mapCep, mapCnpj } from "@/server/contact-lookup";

describe("Consulta cadastral brasileira", () => {
  it("valida o CNPJ antes de consultar o provedor", () => {
    expect(validCnpj(normalizeLookupCode("cnpj", "33.000.167/0001-01"))).toBe(true);
    expect(validCnpj(normalizeLookupCode("cnpj", "00.000.000/e08g-12"))).toBe(true);
    expect(validCnpj("00000000E08G13")).toBe(false);
    expect(validCnpj("33333333333333")).toBe(false);
    expect(validCnpj("33000167000102")).toBe(false);
    expect(normalizeLookupCode("cep", "12345a123")).toBe("");
  });

  it("usa o nome empresarial e só devolve os campos da ficha", () => {
    expect(mapCnpj({
      cnpj: "33000167000101", razao_social: "EMPRESA EXEMPLO SA", nome_fantasia: "Exemplo",
      descricao_tipo_de_logradouro: "Rua", logradouro: "Teste", cep: "90000123",
      numero: "45", municipio: "Porto Alegre", uf: "RS", email: "CORREIO INVÁLIDO",
      qsa: [{ nome_socio: "Teste" }],
    }, "33000167000101")).toEqual({
      name: "Exemplo", companyName: "EMPRESA EXEMPLO SA", postalCode: "90000-123",
      address: "Rua Teste", addressNumber: "45", city: "Porto Alegre", state: "RS", country: "Brasil",
    });
  });

  it("aceita CEP geral e preserva dados que não vêm da consulta", () => {
    const result = mapCep({ cep: "90000-000", logradouro: "", bairro: "", localidade: "Porto Alegre", uf: "RS", complemento: "lado ímpar" }, "90000000");
    expect(result).toEqual({ city: "Porto Alegre", state: "RS", country: "Brasil" });
    const { patch } = autofillContact("cep", "90000000", result, { city: "Cidade digitada", addressNumber: "1" }, {});
    expect(patch).toEqual({ state: "RS", country: "Brasil" });
  });

  it("atualiza as sugestões antigas quando o usuário troca de CEP", () => {
    const first = autofillContact("cnpj", "33000167000101", {
      postalCode: "90000-123", addressNumber: "45", address: "Rua Antiga", city: "Porto Alegre",
    }, {}, {});
    const { patch } = autofillContact("cep", "01001000", { address: "Praça da Sé", city: "São Paulo" },
      { ...first.patch, postalCode: "01001-000" }, first.suggestions);
    expect(patch).toEqual({ address: "Praça da Sé", city: "São Paulo", addressNumber: "" });
  });

  it("usa os dados da empresa sem misturar um endereço de outro CEP", () => {
    const { patch } = autofillContact("cnpj", "33000167000101", {
      companyName: "Empresa", address: "Rua da filial", postalCode: "90000-123",
    }, { postalCode: "01001-000" }, {});
    expect(patch).toEqual({ companyName: "Empresa" });
  });
});

describe("Consulta pelo link de cadastro", () => {
  it("identifica o CRM no provedor e preserva o CEP existente", async () => {
    const { lookupContactData } = await import("@/server/contact-lookup");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      cnpj: "33000167000101", razao_social: "EMPRESA EXEMPLO", email: null,
      cep: "90000123", logradouro: "Rua Teste",
    }));
    try {
      const response = await lookupContactData(new Request("https://example.test/api/contact-registration/lookup"),
        "cnpj", "33.000.167/0001-01", "registration-test", { cnpj: true, cep: true, existingPostalCode: "01001000" });
      expect(response.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledOnce();
      const [url, options] = fetchMock.mock.calls[0]!;
      expect(String(url)).toMatch(/\/cnpj\/v1\/33000167000101$/);
      expect(new Headers(options?.headers).get("user-agent")).toMatch(/^WordPaneCRM\//);
      expect(await response.json()).toEqual({ fields: { name: "EMPRESA EXEMPLO", companyName: "EMPRESA EXEMPLO" } });
    } finally {
      fetchMock.mockRestore();
    }
  });
});
