// Leiautes e regras 1.01, anexos I e II do Sistema Nacional NFS-e.
// https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual
import { createPrivateKey, X509Certificate } from "node:crypto";
import { SignedXml } from "xml-crypto";
import { z } from "zod";
import { validCnpj } from "@/lib/contact-lookup";
import { fiscalCities } from "@/lib/fiscal-cities";
import { FiscalError } from "./provider";
import { nationalIssuer as issuer } from "./national-config";

export type SefinAccess = {
  environment: "sandbox" | "production";
  key: string;
  cert: string;
};

export const namespace = "http://www.sped.fazenda.gov.br/nfse";
export const keyPattern = /^\d{50}$/;
export const idPattern = /^DPS\d{42}$/;

const municipality = z
  .string()
  .regex(/^[1-9]\d{6}$/)
  .refine((v) => Object.hasOwn(fiscalCities, v));
const cnpj = z
  .string()
  .regex(/^\d{14}$/)
  .refine(validCnpj);
const text = (length: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min)
    .max(length)
    .regex(/^[\u0020-\u007e\u00a0-\uD7FF\uE000-\uFFFD\t\n\r]+$/u)
    .transform((v) => v.replace(/\s+/g, " "));

function validCpf(n: string) {
  if (!/^\d{11}$/.test(n) || /^(\d)\1+$/.test(n)) return false;
  return [9, 10].every((length) => {
    const sum = [...n.slice(0, length)].reduce(
      (a, b, i) => a + Number(b) * (length + 1 - i),
      0,
    );
    return ((sum * 10) % 11) % 10 === Number(n[length]);
  });
}

// Logradouro, número, complemento, bairro e justificativa derivam do TSString
// do XSD, limitado ao alfabeto latino de um byte.
const latin = (length: number, min = 1) =>
  text(length, min).pipe(
    z
      .string()
      .min(min)
      .regex(/^[\u0020-\u00ff]+$/u),
  );
const reasonText = latin(255, 15);
const dps = z.object({
  issuer,
  number: z.string().regex(/^[1-9]\d{0,14}$/),
  competence: z.string().date(),
  code: z.string().regex(/^\d{6}$/),
  description: text(1000),
  // Valores inteiros em centavos. A conversão para decimal não usa ponto flutuante.
  amount: z.number().int().positive().safe(),
  customer: z.object({
    cpfCnpj: z.union([cnpj, z.string().refine(validCpf)]),
    name: text(150),
    municipality,
    postalCode: z.string().regex(/^\d{8}$/),
    address: latin(255),
    addressNumber: latin(60),
    complement: z.union([z.literal(""), latin(156)]).optional(),
    province: latin(60),
  }),
  substituteKey: z.string().regex(keyPattern).optional(),
  substituteReason: reasonText.optional(),
});
export type SefinIssuer = z.input<typeof issuer>;
export type SefinDps = z.input<typeof dps>;

export function dpsId({ issuer: i, number }: SefinDps) {
  return (
    "DPS" +
    i.municipality +
    "2" +
    i.cnpj +
    i.series.padStart(5, "0") +
    number.padStart(15, "0")
  );
}

export function environmentCode(access: SefinAccess) {
  if (access.environment === "production") return "1";
  if (access.environment === "sandbox") return "2";
  throw new FiscalError("Escolha o ambiente da NFS-e Nacional.");
}

function brasilia() {
  return (
    new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 19) + "-03:00"
  );
}

function element(name: string, value: string | undefined) {
  if (!value) return "";
  return (
    "<" +
    name +
    ">" +
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;") +
    "</" +
    name +
    ">"
  );
}

function sign(
  access: SefinAccess,
  root: "DPS" | "pedRegEvento",
  tag: "infDPS" | "infPedReg",
  id: string,
  content: string,
) {
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?><' +
    root +
    ' xmlns="' +
    namespace +
    '" versao="1.01"><' +
    tag +
    ' Id="' +
    id +
    '">' +
    content +
    "</" +
    tag +
    "></" +
    root +
    ">";
  try {
    // A cadeia intermediária acompanha apenas o mTLS. XMLDSig usa EndCertOnly.
    const leaf = new X509Certificate(access.cert);
    const privateKey = createPrivateKey(access.key);
    if (
      privateKey.asymmetricKeyType !== "rsa" ||
      !leaf.checkPrivateKey(privateKey)
    )
      throw new Error();
    const canonicalizationAlgorithm =
      "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
    const signature = new SignedXml({
      privateKey,
      publicCert: leaf.toString(),
      canonicalizationAlgorithm,
      signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    });
    signature.addReference({
      xpath: "/*/*[local-name()='" + tag + "']",
      transforms: [
        "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
        canonicalizationAlgorithm,
      ],
      digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
    });
    signature.computeSignature(xml);
    return signature.getSignedXml();
  } catch {
    throw new FiscalError(
      "Não foi possível assinar o documento fiscal. Confira o certificado A1 e a chave privada.",
    );
  }
}

export function money(cents: number) {
  const digits = String(cents).padStart(3, "0");
  return digits.slice(0, -2) + "." + digits.slice(-2);
}

const version = "<verAplic>CRM_1.01</verAplic>";
// Anexo I, E0370 e E0390: esses serviços exigem grupos adicionais da DPS.
const constructionCodes = new Set([
  "070201",
  "070202",
  "070401",
  "070501",
  "070502",
  "070601",
  "070602",
  "070701",
  "070801",
  "071701",
  "071901",
  "141403",
  "141404",
]);

export function validateDps(input: SefinDps): SefinDps {
  const parsed = dps.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === "customer")
      throw new FiscalError(
        "Confira CPF ou CNPJ, nome, CEP, endereço e código IBGE do tomador.",
      );
    if (field === "issuer")
      throw new FiscalError(
        "Confira CNPJ, inscrição municipal, série, regime e percentuais do prestador.",
      );
    throw new FiscalError(
      "Confira a competência, o número da DPS, os dados do serviço e o motivo de substituição.",
    );
  }
  const data = parsed.data;
  const { issuer: i, customer: c, substituteKey, substituteReason } = data;
  const now = brasilia();
  if (data.competence > now.slice(0, 10))
    throw new FiscalError("A competência não pode ser futura.");
  if (c.cpfCnpj === i.cnpj)
    throw new FiscalError("O tomador precisa ser diferente do prestador.");
  if (/^(00|99|2201)/.test(data.code))
    throw new FiscalError(
      "Escolha um serviço nacional tributável pelo ISSQN no município do prestador.",
    );
  if (data.code.startsWith("12") || constructionCodes.has(data.code))
    throw new FiscalError(
      "Use o Emissor Nacional para este serviço. Ele exige dados adicionais de obra ou evento.",
    );
  if (
    !!substituteKey !== !!substituteReason ||
    (substituteKey &&
      (substituteKey.slice(9, 23) !== i.cnpj ||
        substituteKey.slice(0, 7) !== i.municipality))
  )
    throw new FiscalError(
      "Informe a chave de uma nota do mesmo prestador e município e o motivo da substituição.",
    );

  return data;
}

export function buildDps(access: SefinAccess, input: SefinDps) {
  const data = validateDps(input);
  const { issuer: i, customer: c, substituteKey, substituteReason } = data;
  const now = brasilia();
  const content = [
    element("tpAmb", environmentCode(access)),
    element("dhEmi", now),
    version,
    element("serie", i.series),
    element("nDPS", data.number),
    element("dCompet", data.competence),
    "<tpEmit>1</tpEmit>",
    element("cLocEmi", i.municipality),
    substituteKey
      ? "<subst>" +
        element("chSubstda", substituteKey) +
        "<cMotivo>99</cMotivo>" +
        element("xMotivo", substituteReason) +
        "</subst>"
      : "",
    "<prest>",
    element("CNPJ", i.cnpj),
    element("IM", i.registration),
    "<regTrib>",
    i.regime === "mei"
      ? "<opSimpNac>2</opSimpNac>"
      : "<opSimpNac>3</opSimpNac><regApTribSN>1</regApTribSN>",
    "<regEspTrib>0</regEspTrib></regTrib></prest>",
    "<toma>",
    element(c.cpfCnpj.length === 11 ? "CPF" : "CNPJ", c.cpfCnpj),
    element("xNome", c.name),
    "<end><endNac>",
    element("cMun", c.municipality),
    element("CEP", c.postalCode),
    "</endNac>",
    element("xLgr", c.address),
    element("nro", c.addressNumber),
    element("xCpl", c.complement),
    element("xBairro", c.province),
    "</end></toma>",
    "<serv><locPrest>",
    element("cLocPrestacao", i.municipality),
    "</locPrest><cServ>",
    element("cTribNac", data.code),
    element("cTribMun", i.municipalCode),
    element("xDescServ", data.description),
    "</cServ></serv>",
    "<valores><vServPrest>",
    element("vServ", money(data.amount)),
    "</vServPrest>",
    "<trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><totTrib>",
    i.regime === "mei"
      ? "<indTotTrib>0</indTotTrib>"
      : element("pTotTribSN", i.totalRate?.toFixed(2)),
    "</totTrib></trib></valores>",
  ].join("");
  return sign(access, "DPS", "infDPS", dpsId(data), content);
}

export function buildCancellation(
  access: SefinAccess,
  key: string,
  author: string,
  reason: string,
) {
  if (
    !keyPattern.test(key) ||
    !cnpj.safeParse(author).success ||
    key.slice(9, 23) !== author
  )
    throw new FiscalError("Confira a chave da NFS-e e o CNPJ do prestador.");
  const parsed = reasonText.safeParse(reason);
  if (!parsed.success)
    throw new FiscalError(
      "Descreva o motivo do cancelamento em 15 a 255 caracteres.",
    );
  return sign(
    access,
    "pedRegEvento",
    "infPedReg",
    "PRE" + key + "101101",
    [
      element("tpAmb", environmentCode(access)),
      version,
      element("dhEvento", brasilia()),
      element("CNPJAutor", author),
      element("chNFSe", key),
      "<e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>9</cMotivo>",
      element("xMotivo", parsed.data),
      "</e101101>",
    ].join(""),
  );
}
