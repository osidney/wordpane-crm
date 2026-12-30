import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { request } from "node:https";
import { join } from "node:path";
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { gzipSync, gunzipSync } from "node:zlib";
import forge from "node-forge";
import { SignedXml } from "xml-crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDps,
  dpsId,
  validateDps,
  issueSefin,
  querySefin,
  cancelSefin,
  type SefinDps,
  type SefinAccess,
} from "@/server/fiscal/sefin";
import { buildCancellation, namespace } from "@/server/fiscal/sefin-xml";
import { FiscalError } from "@/server/fiscal/provider";

vi.mock("node:https", () => ({ request: vi.fn() }));

const input: SefinDps = {
  issuer: {
    cnpj: "11222333000181",
    municipality: "3550308",
    registration: "12345",
    regime: "simples",
    series: "12",
    totalRate: 6.5,
    municipalCode: "001",
  },
  customer: {
    name: "Cliente & Companhia",
    cpfCnpj: "52998224725",
    municipality: "3304557",
    address: "Rua das Flores",
    addressNumber: "10",
    complement: "Ap 2",
    province: "Centro",
    postalCode: "20000000",
  },
  description: "Serviços <mensais> & suporte",
  code: "010701",
  competence: "2025-11-30",
  number: "42",
  amount: 12345,
};
const id = "DPS355030821122233300018100012000000000000042";
const key =
  "3550308" +
  "22" +
  input.issuer.cnpj +
  "0000000000007" +
  "2511" +
  "1234567890";
const reason = "Erro na descrição do serviço";

function localPem() {
  const { publicKey, privateKey } = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = publicKey;
  cert.serialNumber = "01";
  cert.setSubject([{ name: "commonName", value: "Teste local NFS-e" }]);
  cert.setIssuer(cert.subject.attributes);
  cert.sign(privateKey, forge.md.sha256.create());
  const leaf = forge.pki.certificateToPem(cert);
  return {
    cert: leaf + leaf,
    key: forge.pki.privateKeyToPem(privateKey),
    leaf,
  };
}
const pem = localPem();
const access: SefinAccess = {
  environment: "sandbox",
  cert: pem.cert,
  key: pem.key,
};
const signatureValid = (xml: string) => {
  const sig = new SignedXml({
    publicCert: pem.leaf,
    getCertFromKeyInfo: () => null,
  });
  sig.loadSignature(
    xml.slice(xml.indexOf("<Signature "), xml.indexOf("</Signature>") + 12),
  );
  return sig.checkSignature(xml);
};

function pack(xml: string) {
  return gzipSync(xml).toString("base64");
}
function answer(xml = buildDps(access, input)) {
  return {
    tipoAmbiente: 2,
    idDps: id,
    chaveAcesso: key,
    nfseXmlGZipB64: pack(
      '<NFSe xmlns="' +
        namespace +
        '"><infNFSe Id="NFS' +
        key +
        '"><nNFSe>7</nNFSe><cStat>100</cStat>' +
        "<emit><CNPJ>" +
        input.issuer.cnpj +
        "</CNPJ></emit>" +
        xml.slice(xml.indexOf("<DPS ")) +
        "</infNFSe></NFSe>",
    ),
  };
}
function cancellation(code = "101101") {
  const xml = buildCancellation(access, key, input.issuer.cnpj, reason);
  const request = xml
    .slice(xml.indexOf("<pedRegEvento "))
    .replaceAll("101101", code);
  return {
    tipoAmbiente: 2,
    eventoXmlGZipB64: pack(
      '<evento xmlns="' +
        namespace +
        '"><infEvento Id="EVT' +
        key +
        code +
        '001">' +
        request +
        "</infEvento></evento>",
    ),
  };
}

type Response = [number, unknown?] | Error;
const requests: Array<{
  hostname: string;
  path: string;
  method: string;
  body: Record<string, string>;
  cert: string;
  key: string;
  rejectUnauthorized: boolean;
}> = [];
function simulate(...responses: Response[]) {
  vi.mocked(request).mockImplementation((options, cb) => {
    const req = new EventEmitter();
    return Object.assign(req, {
      end(body: string) {
        const args = options as unknown as (typeof requests)[number];
        requests.push({ ...args, body: body && JSON.parse(body) });
        const reply = responses.shift();
        if (!reply || reply instanceof Error)
          return req.emit(
            "error",
            reply ?? new Error("Resposta não preparada"),
          );
        const res = Object.assign(new EventEmitter(), {
          statusCode: reply[0],
          complete: true,
        });
        (cb as unknown as (r: typeof res) => void)(res);
        if (reply[1]) res.emit("data", Buffer.from(JSON.stringify(reply[1])));
        res.emit("end");
      },
    }) as unknown as ReturnType<typeof request>;
  });
}

beforeEach(() => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  requests.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("NFS-e Nacional • DPS e eventos", () => {
  it("assina a declaração escapada sem incluir intermediários, com o valor exato e a identificação oficial", () => {
    const xml = buildDps(access, input);
    expect(dpsId(input)).toBe(id);
    expect(xml).toContain('<infDPS Id="' + id + '">');
    expect(xml).toContain('<Reference URI="#' + id + '">');
    expect(xml).toMatch(/<dhEmi>[-T:\d]+-03:00<\/dhEmi>/);
    expect(xml).toContain("<tpAmb>2</tpAmb>");
    expect(xml).toContain("<serie>00012</serie>");
    expect(xml).toContain("Serviços &lt;mensais&gt; &amp; suporte");
    expect(xml).toContain("<vServ>123.45</vServ>");
    expect(xml).toContain("<pTotTribSN>6.50</pTotTribSN>");
    expect(xml).not.toContain("<pAliq>");
    expect(xml.match(/<X509Certificate>/g)).toHaveLength(1);
    expect(signatureValid(xml)).toBe(true);
    expect(signatureValid(xml.replace("123.45", "122.45"))).toBe(false);
  });
  it("MEI não destaca percentual, código municipal ou regime de apuração", () => {
    const xml = buildDps(
      { ...access, environment: "production" },
      {
        ...input,
        issuer: {
          ...input.issuer,
          regime: "mei",
          municipalCode: undefined,
          totalRate: undefined,
        },
      },
    );
    expect(xml).toContain("<tpAmb>1</tpAmb>");
    expect(xml).toContain("<opSimpNac>2</opSimpNac>");
    expect(xml).toContain("<indTotTrib>0</indTotTrib>");
    expect(xml).not.toMatch(/<regApTribSN>|<pTotTribSN>|<cTribMun>/);
    expect(signatureValid(xml)).toBe(true);
  });
  it("só permite substituir no mesmo estabelecimento e exige justificativa", () => {
    const replacement = {
      ...input,
      substituteKey: key,
      substituteReason: reason,
    };
    expect(buildDps(access, replacement)).toContain(
      "<subst><chSubstda>" +
        key +
        "</chSubstda><cMotivo>99</cMotivo><xMotivo>" +
        reason +
        "</xMotivo></subst>",
    );
    expect(() =>
      validateDps({ ...replacement, substituteReason: undefined }),
    ).toThrow(FiscalError);
    expect(() =>
      validateDps({ ...replacement, substituteKey: "0".repeat(50) }),
    ).toThrow(FiscalError);
  });
  it("bloqueia combinações não suportadas, certificado inválido e conteúdo XML inválido", () => {
    for (const diff of [
      { amount: 1.45 },
      { description: "\u0000" },
      { number: "0" },
      { code: "990101" },
      { code: "070201" },
      { code: "120101" },
      { competence: "9999-01-01" },
      { issuer: { ...input.issuer, rate: 1 } },
      { issuer: { ...input.issuer, series: "50000" } },
      { issuer: { ...input.issuer, totalRate: undefined } },
      { issuer: { ...input.issuer, regime: "mei" as const } },
      { customer: { ...input.customer, cpfCnpj: "11111111111" } },
    ])
      expect(() => validateDps({ ...input, ...diff })).toThrow(FiscalError);
    expect(() => buildDps({ ...access, key: "confidencial" }, input)).toThrow(
      /assinar o documento/,
    );
    expect(() =>
      buildCancellation(access, key, input.issuer.cnpj, "curto"),
    ).toThrow(FiscalError);
  });
  it("assina o pedido de registro de cancelamento nacional 1.01", () => {
    const xml = buildCancellation(access, key, input.issuer.cnpj, reason);
    expect(xml).toContain('<infPedReg Id="PRE' + key + '101101">');
    expect(xml).toContain(
      "<e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>9</cMotivo>",
    );
    expect(signatureValid(xml)).toBe(true);
  });
  const xsdDir = process.env.NFSE_XSD_DIR;
  it.skipIf(!xsdDir)(
    "valida contra os XSD oficiais 1.01 disponíveis localmente",
    () => {
      // No XSD 1.01 oficial TSSerieDPS usa ^ e $ como âncoras. libxml as
      // interpreta literalmente, enquanto o padrão XSD já exige a cadeia inteira.
      // Compatibilize só essa expressão, em cópia temporária, mantendo o XML original.
      const dir = mkdtempSync(join(tmpdir(), "wp-sefin-xsd-"));
      try {
        for (const file of [
          "DPS_v1.01.xsd",
          "pedRegEvento_v1.01.xsd",
          "tiposComplexos_v1.01.xsd",
          "tiposEventos_v1.01.xsd",
          "xmldsig-core-schema.xsd",
        ]) {
          copyFileSync(join(xsdDir!, file), join(dir, file));
        }
        const simple = "tiposSimples_v1.01.xsd";
        writeFileSync(
          join(dir, simple),
          readFileSync(join(xsdDir!, simple), "utf8").replace(
            "^0{0,4}\\d{1,5}$",
            "0{0,4}\\d{1,5}",
          ),
        );
        for (const [schema, xml] of [
          ["DPS", buildDps(access, input)],
          [
            "DPS",
            buildDps(access, {
              ...input,
              substituteKey: key,
              substituteReason: reason,
            }),
          ],
          [
            "DPS",
            buildDps(access, {
              ...input,
              issuer: {
                ...input.issuer,
                regime: "mei",
                municipalCode: undefined,
                totalRate: undefined,
              },
            }),
          ],
          [
            "pedRegEvento",
            buildCancellation(access, key, input.issuer.cnpj, reason),
          ],
        ] as const) {
          const check = spawnSync(
            "xmllint",
            [
              "--nonet",
              "--noout",
              "--schema",
              join(dir, schema + "_v1.01.xsd"),
              "-",
            ],
            { input: xml },
          );
          expect(check.status, check.stderr.toString()).toBe(0);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
});

describe("SEFIN por HTTPS • transporte simulado", () => {
  it("envia uma DPS assinada em gzip e mTLS somente à produção restrita", async () => {
    simulate([201, answer()]);
    const issued = await issueSefin(access, input);
    expect(issued).toMatchObject({
      state: "issued",
      remote: key,
      number: "7",
      reason: null,
    });
    expect(issued.xml).toContain('<infNFSe Id="NFS' + key + '">');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      hostname: "sefin.producaorestrita.nfse.gov.br",
      path: "/API/SefinNacional/nfse",
      method: "POST",
      cert: access.cert,
      key: access.key,
      rejectUnauthorized: true,
    });
    const sent = gunzipSync(
      Buffer.from(requests[0]!.body.dpsXmlGZipB64!, "base64"),
    ).toString();
    expect(signatureValid(sent)).toBe(true);
    expect(sent).not.toContain("PRIVATE KEY");
  });
  it("trata rejeição definitiva sem registrar dados do tomador ou do certificado", async () => {
    simulate([
      400,
      {
        tipoAmbiente: 1,
        erros: [{ Codigo: "E0718", Descricao: "CONFIDENCIAL" }],
      },
    ]);
    const response = await issueSefin(
      { ...access, environment: "production" },
      input,
    );
    expect(response.state).toBe("error");
    expect(response.reason).toContain("E0718");
    expect(JSON.stringify(response)).not.toContain("CONFIDENCIAL");
    expect(requests[0]).toMatchObject({
      hostname: "sefin.nfse.gov.br",
      path: "/SefinNacional/nfse",
    });
  });
  it("reconcilia E0014 pelo identificador da DPS sem emitir outra nota", async () => {
    simulate(
      [400, { tipoAmbiente: 2, erros: [{ codigo: "E0014" }] }],
      [200, { tipoAmbiente: 2, idDps: id, chaveAcesso: key }],
      [200, answer()],
      [404],
      [404],
      [404],
      [404],
    );
    expect(await issueSefin(access, input)).toMatchObject({
      state: "issued",
      remote: key,
    });
    expect(requests.map((r) => r.method)).toEqual([
      "POST",
      "GET",
      "GET",
      "GET",
      "GET",
      "GET",
      "GET",
    ]);
    expect(requests[1]?.path).toBe("/API/SefinNacional/dps/" + id);
    expect(requests[2]?.path).toBe("/API/SefinNacional/nfse/" + key);
  });
  it("preserva o estado inconclusivo se a DPS ainda não estiver disponível após perda da conexão", async () => {
    simulate(new Error("confidencial"), [404]);
    expect(await issueSefin(access, input)).toMatchObject({
      state: "unknown",
      xml: null,
      remote: null,
    });
    expect(requests.map((r) => r.method)).toEqual(["POST", "GET"]);
  });
  it("rejeita divergências de dados na conciliação por chave ou DPS", async () => {
    const source = buildDps(access, input);
    for (const oldDps of [
      source.replace("123.45", "12.34"),
      source.replace(input.customer.cpfCnpj, "11111111111"),
      source.replace(input.issuer.cnpj, "22222222222222"),
      source.replace("<tpAmb>2", "<tpAmb>1"),
      source.replace(id, id.slice(0, -1) + "3"),
      source.replace(
        "<prest>",
        "<subst><chSubstda>" + key + "</chSubstda></subst><prest>",
      ),
      source.replace("<toma>", "<toma/><toma>"),
    ]) {
      simulate([200, answer(oldDps)]);
      expect(await querySefin(access, key, input)).toMatchObject({
        state: "unknown",
        xml: null,
        remote: null,
      });
      simulate(
        [200, { tipoAmbiente: 2, idDps: id, chaveAcesso: key }],
        [200, answer(oldDps)],
      );
      expect((await querySefin(access, id, input)).state).toBe("unknown");
    }
  });
  it("recusa documento com entidades ou gzip excessivo e impede alteração de rota", async () => {
    for (const xml of [
      '<!DOCTYPE NFSe [<!ENTITY test "valor">]><NFSe/>',
      "A".repeat(2 * 1024 * 1024 + 1),
    ]) {
      simulate([
        200,
        { tipoAmbiente: 2, chaveAcesso: key, nfseXmlGZipB64: pack(xml) },
      ]);
      expect((await querySefin(access, key, input)).state).toBe("unknown");
    }
    await expect(querySefin(access, key + "/eventos")).rejects.toThrow(
      FiscalError,
    );
    expect(requests).toHaveLength(2);
  });
  it("cancelamento exige o evento registrado do mesmo documento, sem substituir o XML da nota", async () => {
    simulate([201, cancellation()]);
    const response = await cancelSefin(access, key, input.issuer.cnpj, reason);
    expect(response).toMatchObject({
      state: "cancelled",
      remote: key,
      xml: null,
    });
    expect(response.eventXml).toContain("<evento");
    const sent = gunzipSync(
      Buffer.from(requests[0]!.body.pedidoRegistroEventoXmlGZipB64!, "base64"),
    ).toString();
    expect(signatureValid(sent)).toBe(true);
    expect(requests[0]!.path).toBe(
      "/API/SefinNacional/nfse/" + key + "/eventos",
    );
    simulate([200, cancellation("105102")]);
    expect(
      (await cancelSefin(access, key, input.issuer.cnpj, reason)).state,
    ).toBe("cancelling");
    simulate([400, { tipoAmbiente: 2, erro: { codigo: "E0004" } }]);
    expect(
      (await cancelSefin(access, key, input.issuer.cnpj, reason)).state,
    ).toBe("issued");
  });
  it("consulta o cancelamento por substituição mesmo com cStat original de emissão", async () => {
    simulate(
      [200, answer()],
      [404],
      [200, cancellation("105102")],
      [404],
      [404],
    );
    const reply = await querySefin(access, key, input);
    expect(reply).toMatchObject({
      state: "cancelled",
      remote: key,
      number: "7",
    });
    expect(reply.eventXml).toContain("<e105102>");
    expect(requests[2]?.path).toBe(
      "/API/SefinNacional/nfse/" + key + "/eventos/105102/1",
    );
  });
  it("não declara uma nota ativa se a consulta dos eventos falhou", async () => {
    simulate([200, answer()], [403], [404], [404], [404]);
    expect((await querySefin(access, key, input)).state).toBe("unknown");
  });
  it("bloqueia saída de rede no simulador", async () => {
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
    await expect(issueSefin(access, input)).rejects.toThrow(FiscalError);
    await expect(querySefin(access, key)).rejects.toThrow(FiscalError);
    await expect(
      cancelSefin(access, key, input.issuer.cnpj, reason),
    ).rejects.toThrow(FiscalError);
    expect(request).not.toHaveBeenCalled();
  });
});
