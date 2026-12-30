import { createPrivateKey, randomBytes, X509Certificate } from "node:crypto";
import forge from "node-forge";
import { describe, expect, it, vi } from "vitest";
import {
  limitA1,
  openA1,
  readA1,
  sealA1,
  testIdentity,
  type Signer,
} from "@/server/fiscal/a1";
import { config, FiscalError } from "@/server/fiscal/provider";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }),
}));

// Cadeia e senha sintéticas, geradas em memória. Nenhum certificado ou arquivo externo.
const cnpj = "11222333000181";
const other = "04252011000110";
const password = randomBytes(16).toString("hex");
const { pki, asn1, md, pkcs12 } = forge;
const { UNIVERSAL, CONTEXT_SPECIFIC } = asn1.Class;
const { SEQUENCE, OID, OCTETSTRING } = asn1.Type;
const root = pki.rsa.generateKeyPair(2048);
const intermediate = pki.rsa.generateKeyPair(2048);
const leaf = pki.rsa.generateKeyPair(2048);
const configA1 = config.parse({
  environment: "sandbox",
  provider: "nacional",
  automatic: false,
  code: "010701",
  service: "Serviços",
  useId: false,
  national: {
    cnpj,
    municipality: "3550308",
    regime: "simples",
    series: "1",
    totalRate: 6.5,
  },
  taxes: {},
});

function certificate(
  keyPair: forge.pki.rsa.KeyPair,
  name: string,
  issuer: string,
) {
  const cert = pki.createCertificate();
  cert.publicKey = keyPair.publicKey;
  cert.serialNumber = "01" + randomBytes(7).toString("hex");
  cert.validity.notBefore = new Date(Date.now() - 86400000);
  cert.validity.notAfter = new Date(Date.now() + 86400000);
  cert.setSubject([{ name: "commonName", value: name }]);
  cert.setIssuer([{ name: "commonName", value: issuer }]);
  return cert;
}
function authority(pair: forge.pki.rsa.KeyPair, name: string) {
  const cert = certificate(pair, name, "Raiz");
  cert.setExtensions([
    { name: "basicConstraints", cA: true, critical: true },
    { name: "keyUsage", keyCertSign: true },
  ]);
  cert.sign(root.privateKey, md.sha256.create());
  return cert;
}
const rootCert = authority(root, "Raiz");
const intermediateCert = authority(intermediate, "Intermediaria");

type Options = {
  ids?: string[];
  oid?: string;
  expired?: boolean;
  future?: boolean;
  digitalSignature?: boolean;
  nonRepudiation?: boolean;
  clientAuth?: boolean;
  omitKey?: boolean;
  ca?: boolean;
};
function pfx(o: Options = {}) {
  const cert = certificate(leaf, "Empresa:" + cnpj, "Intermediaria");
  if (o.expired) cert.validity.notAfter = new Date(Date.now() - 10000);
  if (o.future) cert.validity.notBefore = new Date(Date.now() + 100000);
  // RFC 5280 otherName, com OCTET STRING para o CNPJ da ICP-Brasil.
  const entries = (o.ids ?? [cnpj]).map((value) =>
    asn1.create(CONTEXT_SPECIFIC, 0, true, [
      asn1.create(
        UNIVERSAL,
        OID,
        false,
        asn1.oidToDer(o.oid ?? "2.16.76.1.3.3").getBytes(),
      ),
      asn1.create(CONTEXT_SPECIFIC, 0, true, [
        asn1.create(UNIVERSAL, OCTETSTRING, false, value),
      ]),
    ]),
  );
  const san = asn1.create(UNIVERSAL, SEQUENCE, true, entries);
  cert.setExtensions([
    { name: "basicConstraints", cA: o.ca ?? false },
    {
      name: "keyUsage",
      digitalSignature: o.digitalSignature ?? true,
      nonRepudiation: o.nonRepudiation ?? true,
    },
    { name: "extKeyUsage", clientAuth: o.clientAuth ?? true, serverAuth: true },
    ...(entries.length
      ? [{ name: "subjectAltName", value: asn1.toDer(san).getBytes() }]
      : []),
  ]);
  cert.sign(intermediate.privateKey, md.sha256.create());
  const p12 = pkcs12.toPkcs12Asn1(
    o.omitKey ? null : leaf.privateKey,
    [cert, rootCert, intermediateCert],
    password,
    { algorithm: "aes256" },
  );
  return Buffer.from(asn1.toDer(p12).getBytes(), "binary");
}
function stored() {
  const a1 = readA1(pfx(), password, cnpj);
  const sealed = sealA1("org1", a1);
  const row: Signer = {
    cnpj,
    fingerprint: a1.fingerprint,
    expires_at: new Date(a1.expiresAt),
    tested: null,
    credential_cipher: sealed.cipher,
    credential_iv: sealed.iv,
    credential_tag: sealed.tag,
  };
  return { a1, row };
}

describe("A1 Nacional", () => {
  it("lê PKCS#12, ordena folha e intermediária sem a raiz e limpa o upload", () => {
    const bytes = pfx();
    const a1 = readA1(bytes, password, cnpj);
    expect(bytes.every((value) => value === 0)).toBe(true);
    const cert = new X509Certificate(a1.cert);
    expect(cert.checkPrivateKey(createPrivateKey(a1.key))).toBe(true);
    expect(a1.cert.match(/BEGIN CERTIFICATE/g)).toHaveLength(2);
    expect(a1.cert).toContain(
      new X509Certificate(pki.certificateToPem(intermediateCert))
        .toString()
        .trim(),
    );
    expect(a1.cert).not.toContain(
      new X509Certificate(pki.certificateToPem(rootCert)).toString().trim(),
    );
    expect(a1.fingerprint).toBe(cert.fingerprint256);
    expect(a1.expiresAt).toBe(new Date(cert.validTo).toISOString());
    expect(a1.cnpj).toBe(cnpj);
  });
  it("limpa o upload e preserva o sigilo quando a senha está incorreta", () => {
    const bytes = pfx();
    expect(() => readA1(bytes, "senha-incorreta", cnpj)).toThrow(
      /^Arquivo A1 inválido ou senha incorreta/,
    );
    expect(bytes.every((value) => value === 0)).toBe(true);
    expect(() => readA1(Buffer.alloc(limitA1 + 1), password, cnpj)).toThrow(
      FiscalError,
    );
    expect(() => readA1(pfx({ omitKey: true }), password, cnpj)).toThrow(
      FiscalError,
    );
  });
  it("exige SAN válido e unívoco com o OID correto, mesmo com CNPJ no CN", () => {
    for (const options of [
      { ids: [] },
      { ids: [other] },
      { ids: [cnpj, other] },
      { ids: ["00000000000000"] },
      { oid: "2.16.76.1.3.1" },
    ]) {
      expect(() => readA1(pfx(options), password, cnpj)).toThrow(
        /CNPJ no certificado/,
      );
    }
  });
  it("rejeita certificados fora da vigência, sem permissões ou de autoridade certificadora", () => {
    for (const options of [{ expired: true }, { future: true }])
      expect(() => readA1(pfx(options), password, cnpj)).toThrow(/validade/);
    for (const options of [
      { clientAuth: false },
      { digitalSignature: false },
      { nonRepudiation: false },
    ])
      expect(() => readA1(pfx(options), password, cnpj)).toThrow(
        /assinatura digital/,
      );
    expect(() => readA1(pfx({ ca: true }), password, cnpj)).toThrow(
      FiscalError,
    );
  });
  it("abre a credencial somente para a organização, emitente e certificado vinculados", () => {
    const { a1, row } = stored();
    expect(row.credential_cipher).not.toContain("PRIVATE KEY");
    expect(openA1("org1", row, configA1)).toEqual({
      environment: "sandbox",
      key: a1.key,
      cert: a1.cert,
    });
    expect(() => openA1("org2", row, configA1)).toThrow(FiscalError);
    expect(() => openA1("org1", { ...row, cnpj: other }, configA1)).toThrow(
      FiscalError,
    );
    expect(() =>
      openA1("org1", { ...row, fingerprint: "outro" }, configA1),
    ).toThrow(FiscalError);
    expect(() =>
      openA1(
        "org1",
        { ...row, credential_tag: Buffer.alloc(16).toString("base64") },
        configA1,
      ),
    ).toThrow(FiscalError);
    expect(() =>
      openA1("org1", { ...row, expires_at: new Date(0) }, configA1),
    ).toThrow(/venceu/);
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(row.expires_at.getTime() + 10000));
      expect(() =>
        openA1(
          "org1",
          { ...row, expires_at: new Date(Date.now() + 86400000) },
          configA1,
        ),
      ).toThrow(FiscalError);
    } finally {
      vi.useRealTimers();
    }
  });
  it("invalida a homologação ao trocar certificado, serviço ou emitente", () => {
    const identity = testIdentity(configA1, "a");
    expect(testIdentity({ ...configA1, environment: "production" }, "a")).toBe(
      identity,
    );
    expect(testIdentity(configA1, "b")).not.toBe(identity);
    expect(testIdentity({ ...configA1, code: "010601" }, "a")).not.toBe(
      identity,
    );
    expect(
      testIdentity(
        { ...configA1, national: { ...configA1.national!, cnpj: other } },
        "a",
      ),
    ).not.toBe(identity);
  });
});
