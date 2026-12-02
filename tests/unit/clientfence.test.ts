import { describe, it, expect } from "vitest";
import { invoiceLink, portalUrl } from "@/server/clientfence/api";
import { billingSuggestion } from "@/server/clientfence/service";
describe("ClientFence", () => {
  const base = "https://portal.example.com/area",
    invoice = {
      approved: 1,
      status: "unpaid",
      hash: "abcdefghijklmnopqrstuvwxyz",
      hash_expires_at: "2030-12-01 13:00:00",
    };
  it("usa o link público da fatura emitida enquanto válido", () => {
    expect(invoiceLink(base, invoice, Date.UTC(2030, 11, 1, 12))).toBe(
      base + "/invoice/" + invoice.hash
    );
    for (const update of [
      { approved: false },
      { status: "paid" },
      { hash_expires_at: "invalid" },
      { hash: "https://other.example/" },
      { hash_expires_at: "2020-01-01 00:00:00" },
    ])
      expect(invoiceLink(base, { ...invoice, ...update })).toBeNull();
  });
  it("recusa URLs com credenciais, IP ou protocolo incorreto", () => {
    for (const url of [
      "https://user@portal.example",
      "http://portal.example",
      "https://127.0.0.1",
      "https://portal.example/?k=test",
    ])
      expect(() => portalUrl(url)).toThrow();
  });
  it("sugere somente campos conhecidos e o documento mapeado", () => {
    const data = {
      company: "Empresa",
      billing_email: "financeiro@example.test",
      email: "outro@example.test",
      custom_4: "11.222.333/0001-81",
      api_token: "oculto",
    };
    expect(billingSuggestion(data, "custom_4")).toMatchObject({
      name: "Empresa",
      email: data.billing_email,
      cpfCnpj: "11222333000181",
    });
    expect(billingSuggestion(data, "")).toMatchObject({ cpfCnpj: "" });
    expect(billingSuggestion(data, "custom_4")).not.toHaveProperty("api_token");
  });
});
