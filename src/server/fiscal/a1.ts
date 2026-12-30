import { createHash, createPrivateKey, X509Certificate } from "node:crypto";
import forge from "node-forge";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { validCnpj } from "@/lib/contact-lookup";
import { FiscalError, type Config } from "./provider";

// Do not infer the tax id from the file name, CN or subject text. The CNPJ is
// the otherName in subjectAltName defined by ICP-Brasil (2.16.76.1.3.3).
function cnpjFromSan(leaf: forge.pki.Certificate) {
  const san = leaf.getExtension("subjectAltName") as { value?: string } | null;
  if (!san?.value) return;
  const entries = forge.asn1.fromDer(san.value).value;
  if (!Array.isArray(entries)) return;
  const cnpjs = new Set<string>();
  for (const entry of entries) {
    if (
      entry.tagClass !== forge.asn1.Class.CONTEXT_SPECIFIC ||
      Number(entry.type) !== 0 ||
      !Array.isArray(entry.value)
    )
      continue;
    const [oid, wrapper] = entry.value;
    if (
      !oid ||
      oid.type !== forge.asn1.Type.OID ||
      typeof oid.value !== "string" ||
      forge.asn1.derToOid(oid.value) !== "2.16.76.1.3.3" ||
      !Array.isArray(wrapper?.value)
    )
      continue;
    const value = wrapper.value[0]?.value;
    if (typeof value === "string" && /^\d{14}$/.test(value) && validCnpj(value))
      cnpjs.add(value);
  }
  if (cnpjs.size === 1) return [...cnpjs][0];
}

export const limitA1 = 256 * 1024;
export function readA1(bytes: Buffer, password: string, cnpj: string) {
  try {
    if (
      !bytes.length ||
      bytes.length > limitA1 ||
      !password ||
      password.length > 512
    )
      throw new FiscalError(
        "Informe um A1 com senha, em .pfx ou .p12 de até 256 KB.",
      );
    const p12 = forge.pkcs12.pkcs12FromAsn1(
      forge.asn1.fromDer(bytes.toString("binary")),
      true,
      password,
    );
    const bags = p12.safeContents.flatMap((content) => content.safeBags);
    const keys = bags.flatMap((b) => (b.key ? [b.key] : []));
    const certs = bags.flatMap((b) => (b.cert ? [b.cert] : []));
    if (keys.length !== 1 || !keys[0] || certs.length > 12)
      throw new FiscalError(
        "Selecione o arquivo A1 da empresa com uma única chave privada.",
      );
    const key = forge.pki.privateKeyToPem(keys[0]);
    const privateKey = createPrivateKey(key);
    const chain = certs.map((c) => ({
      raw: c,
      publicCert: new X509Certificate(forge.pki.certificateToPem(c)),
    }));
    const leaf = chain.find((c) => c.publicCert.checkPrivateKey(privateKey));
    if (
      !leaf ||
      leaf.publicCert.ca ||
      (leaf.raw.getExtension("basicConstraints") as { cA?: boolean } | null)
        ?.cA ||
      privateKey.asymmetricKeyType !== "rsa" ||
      (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
    )
      throw new FiscalError(
        "O A1 precisa de um certificado de assinatura RSA compatível.",
      );
    const cert = leaf.publicCert;
    if (
      Date.parse(cert.validFrom) > Date.now() ||
      Date.parse(cert.validTo) <= Date.now()
    )
      throw new FiscalError(
        "Certificado vencido ou fora do período de validade.",
      );
    if (cnpjFromSan(leaf.raw) !== cnpj)
      throw new FiscalError(
        "O CNPJ no certificado A1 precisa ser o mesmo do emitente.",
      );
    const usage = leaf.raw.getExtension("keyUsage") as {
      digitalSignature?: boolean;
      nonRepudiation?: boolean;
    } | null;
    if (
      !usage?.digitalSignature ||
      !usage.nonRepudiation ||
      !cert.keyUsage?.includes("1.3.6.1.5.5.7.3.2")
    )
      throw new FiscalError(
        "O certificado deve permitir assinatura digital, não repúdio e autenticação de cliente.",
      );
    const path = [cert];
    let child = cert;
    while (child.issuer !== child.subject) {
      const parent = chain.find(
        ({ publicCert: p }) =>
          p.ca &&
          !path.includes(p) &&
          child.checkIssued(p) &&
          child.verify(p.publicKey),
      );
      if (!parent || parent.publicCert.issuer === parent.publicCert.subject)
        break;
      child = parent.publicCert;
      path.push(child);
    }
    // A autorização oficial em homologação é a prova de aceitação pela SEFIN.
    return {
      key,
      cert: path.map((x) => x.toString().trim()).join("\n") + "\n",
      cnpj,
      expiresAt: new Date(cert.validTo).toISOString(),
      fingerprint: cert.fingerprint256,
    };
  } catch (e) {
    if (e instanceof FiscalError) throw e;
    throw new FiscalError(
      "Arquivo A1 inválido ou senha incorreta. Confira o certificado e tente novamente.",
    );
  } finally {
    bytes.fill(0);
  }
}

export type Signer = {
  cnpj: string;
  fingerprint: string;
  expires_at: Date;
  tested: string | null;
  credential_cipher: string;
  credential_iv: string;
  credential_tag: string;
};
export function sealA1(org: string, certificate: ReturnType<typeof readA1>) {
  return encryptSecret(JSON.stringify({ org, ...certificate }));
}
export function openA1(org: string, row: Signer | undefined, c: Config) {
  if (!row || row.cnpj !== c.national?.cnpj)
    throw new FiscalError("Configure o certificado A1 do emitente.");
  if (new Date(row.expires_at).getTime() <= Date.now())
    throw new FiscalError(
      "O certificado A1 venceu. Renove antes de continuar.",
    );
  try {
    const a1 = JSON.parse(
      decryptSecret({
        cipher: row.credential_cipher,
        iv: row.credential_iv,
        tag: row.credential_tag,
      }),
    );
    if (
      a1.org !== org ||
      a1.cnpj !== row.cnpj ||
      a1.fingerprint !== row.fingerprint ||
      new Date(a1.expiresAt).getTime() <= Date.now()
    )
      throw new Error();
    return {
      key: String(a1.key),
      cert: String(a1.cert),
      environment: c.environment,
    };
  } catch {
    throw new FiscalError(
      "Não foi possível abrir o certificado desta empresa. Confira a configuração do A1.",
    );
  }
}
export function testIdentity(c: Config, fingerprint: string) {
  // Explicit tuple: JSONB sorts object keys. Ignore mode/environment but not
  // changes of certificate, service or taxpayer settings.
  const n = c.national;
  return createHash("sha256")
    .update(
      JSON.stringify([
        fingerprint,
        n?.cnpj,
        n?.municipality,
        n?.registration,
        n?.regime,
        n?.series,
        n?.municipalCode,
        n?.totalRate,
        c.code,
      ]),
    )
    .digest("hex");
}
