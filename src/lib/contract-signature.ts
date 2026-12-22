import { z } from "zod";
import { CommerceError } from "./commerce";

export const signerName = z
  .string()
  .max(320)
  .transform((name) => name.normalize("NFC").trim().replace(/\s+/gu, " "))
  .pipe(
    z
      .string()
      .min(3)
      .max(160)
      .regex(/^\p{L}[\p{L}\p{M}’'.-]*(?: \p{L}[\p{L}\p{M}’'.-]*)+$/u),
  );

export function signatureData(value: {
  signerName: unknown;
  terms: boolean;
  commitment: boolean;
}) {
  if (value.terms !== true || value.commitment !== true)
    throw new CommerceError(
      "Confirme a leitura do contrato e as condições de permanência.",
    );
  const name = signerName.safeParse(value.signerName);
  if (!name.success)
    throw new CommerceError(
      "Digite seu nome completo para assinar o contrato.",
    );
  return {
    method: "typed-name",
    signerName: name.data,
    terms: true,
    minimum: true,
  };
}

export function signedBy(
  proof: Record<string, unknown>,
  id: string,
  hash: string,
) {
  if (proof.hash !== hash)
    throw new CommerceError("A versão do contrato difere do aceite.");
  if (!("method" in proof) && !("signerName" in proof)) return null;
  const name = signerName.safeParse(proof.signerName);
  if (
    proof.contractId !== id ||
    proof.method !== "typed-name" ||
    proof.terms !== true ||
    proof.minimum !== true ||
    !name.success
  )
    throw new CommerceError("Assinatura inconsistente com o contrato.");
  return name.data;
}
