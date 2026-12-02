import { describe, expect, it } from "vitest";
import { invoiceUrl } from "@/server/asaas/client";
import { chargeInput, formatBRL, invoiceHref } from "@/server/asaas/types";
import { matchesOffer, paymentText } from "@/server/asaas/charges";
import { sameToken } from "@/server/asaas/webhook";

const form = {
  action: "create",
  environment: "sandbox",
  customerName: "Contato teste",
  cpfCnpj: "12345678909",
  amountCents: 1990,
  description: "Suporte",
  dueDate: "2027-03-10",
  billingType: "PIX",
} as const;
describe("Cobranças da oferta", () => {
  it("valida centavos inteiros, data de calendário e modalidade Asaas", () => {
    expect(chargeInput.safeParse(form).success).toBe(true);
    for (const patch of [
      { amountCents: -1 },
      { amountCents: 12.5 },
      { dueDate: "2027-02-30" },
      { billingType: "TRANSFER" },
      { cpfCnpj: "123" },
    ])
      expect(chargeInput.safeParse({ ...form, ...patch }).success).toBe(false);
  });
  it("só publica links HTTPS de faturas hospedadas no Asaas", () => {
    expect(invoiceUrl("https://sandbox.asaas.com/i/123")).toBe(
      "https://sandbox.asaas.com/i/123"
    );
    for (const value of [
      "http://asaas.com/i/123",
      "https://asaas.com.outro.com/i",
      "https://evil.com@asaas.com/i",
      "javascript:alert(1)",
      "https://asaas.com/i/123|copy:outro",
    ])
      expect(invoiceUrl(value)).toBe(null);
  });
  it("abre a fatura fictícia apenas no visualizador local da demonstração", () => {
    const fake = "https://simulador.asaas.com/i/pay_local_abcd-123";
    expect(invoiceHref(fake, true)).toBe(
      "http://127.0.0.1:3221/i/pay_local_abcd-123"
    );
    expect(invoiceHref("https://www.asaas.com/i/123", true)).toBeNull();
    expect(invoiceHref(fake)).toBe(fake);
  });
  it("confere destinatário e montante da fatura reconciliada", () => {
    const c = { ...form, id: "internal", customerId: "cus_1" };
    const p = {
      id: "pay_1",
      customer: "cus_1",
      status: "PENDING",
      value: 19.9,
      externalReference: "internal",
      billingType: "PIX",
      dueDate: form.dueDate,
    };
    expect(matchesOffer(c, p)).toBe(true);
    expect(matchesOffer(c, { ...p, customer: "cus_2" })).toBe(false);
    expect(matchesOffer(c, { ...p, value: 199 })).toBe(false);
    expect(matchesOffer(c, { ...p, externalReference: null })).toBe(false);
    expect(
      paymentText({ ...c, invoiceUrl: "https://asaas.com/i/123" })
    ).toContain(formatBRL(1990));
    expect(sameToken("chave-1", "chave-2")).toBe(false);
  });
});
