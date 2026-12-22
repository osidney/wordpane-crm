import { expect, it } from "vitest";
import { signedBy, signatureData } from "@/lib/contract-signature";

const signed = {
  ...signatureData({
    signerName: "Ana  Paula da Silva",
    terms: true,
    commitment: true,
  }),
  hash: "snapshot",
  contractId: "service",
};

it("preserva a diferença entre aceite anterior e assinatura por nome digitado", () => {
  expect(
    signedBy(
      { hash: "snapshot", name: "Cliente", terms: true, minimum: true },
      "service",
      "snapshot",
    ),
  ).toBeNull();
  expect(signedBy(signed, "service", "snapshot")).toBe("Ana Paula da Silva");
});
it("rejeita evidência de outro contrato, versão ou aceite parcial", () => {
  expect(() => signedBy(signed, "other", "snapshot")).toThrow();
  expect(() => signedBy(signed, "service", "other")).toThrow();
  expect(() =>
    signedBy({ ...signed, minimum: false }, "service", "snapshot"),
  ).toThrow();
  expect(() =>
    signedBy({ ...signed, signerName: "" }, "service", "snapshot"),
  ).toThrow();
});
it("permite nomes compostos com acentuação e hífen", () => {
  expect(
    signatureData({
      signerName: "  Jose\u0301   Lima-Pinto ",
      terms: true,
      commitment: true,
    }).signerName,
  ).toBe("José Lima-Pinto");
});
