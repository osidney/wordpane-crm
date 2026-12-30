import { inflateSync } from "node:zlib";
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { nationalDocument } from "@/server/fiscal/national-document";

const key = "1234567890".repeat(5);
const xml =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01">' +
  '<infNFSe Id="NFS' +
  key +
  '">' +
  "<nNFSe>1042</nNFSe><xLocPrestacao>Campinas</xLocPrestacao><xLocIncid>Campinas</xLocIncid>" +
  "<xTribNac>Consultoria em informática</xTribNac><cStat>100</cStat><dhProc>2026-10-07T23:59:59-03:00</dhProc>" +
  "<emit><CNPJ>12345678000190</CNPJ><xNome>Serviços &amp; Tecnologia Ltda</xNome><IM>1234</IM></emit>" +
  "<valores><vBC>1234.50</vBC><pAliqAplic>2.00</pAliqAplic><vISSQN>24.69</vISSQN><vTotalRet>24.69</vTotalRet><vLiq>1209.81</vLiq></valores>" +
  "<IBSCBS><totCIBS><vTotNF>1209.81</vTotNF><gIBS><vIBSTot>1.00</vIBSTot></gIBS><gCBS><vCBS>5.00</vCBS></gCBS></totCIBS></IBSCBS>" +
  "<DPS><infDPS><tpAmb>1</tpAmb><serie>1</serie><nDPS>457</nDPS><dCompet>2026-10-01</dCompet><tpEmit>1</tpEmit>" +
  "<prest><CNPJ>12345678000190</CNPJ><regTrib><opSimpNac>3</opSimpNac></regTrib></prest><toma><CPF>12345678901</CPF><xNome>João da Silva</xNome></toma>" +
  "<serv><cServ><cTribNac>010601</cTribNac><xDescServ>Consultoria em tecnologia e integração de sistemas.</xDescServ></cServ></serv>" +
  "<valores><vServPrest><vServ>1234.50</vServ></vServPrest><trib><tribMun><tpRetISSQN>2</tpRetISSQN></tribMun><totTrib><pTotTribSN>6.35</pTotTribSN></totTrib></trib></valores>" +
  '</infDPS></DPS></infNFSe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignatureValue>signature-placeholder</SignatureValue></Signature></NFSe>';

async function readPdf(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("application/pdf");
  expect(response.headers.get("content-disposition")).toContain("resumo-nfse-");
  const pdf = await PDFDocument.load(await response.arrayBuffer());
  expect(pdf.getPageCount()).toBe(1);
  const contents = pdf.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter(
      (object): object is PDFRawStream =>
        object instanceof PDFRawStream && !object.dict.has(PDFName.of("Subtype")),
    );
  const text = contents
    .flatMap((object) =>
      Array.from(
        inflateSync(object.getContents())
          .toString("ascii")
          .matchAll(/<([\dA-F]+)> Tj/gi),
        (match) => Buffer.from(match[1]!, "hex").toString("latin1"),
      ),
    )
    .join("\n");
  const url = pdf
    .getPage(0)
    .node.Annots()
    ?.lookupMaybe(0, PDFDict)
    ?.lookup(PDFName.of("A"), PDFDict)
    .lookup(PDFName.of("URI"), PDFString)
    .decodeText();
  return { text, url };
}

describe("NFS-e nacional · documentos", () => {
  it("preserva o XML integral, inclusive assinatura, e força download privado", async () => {
    const response = await nationalDocument(xml, "xml", "production", "issued", key);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/xml");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="nfse-' + key + '.xml"',
    );
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe(xml);
  });

  it("resume os campos nacionais e inclui a consulta pública em produção", async () => {
    const response = await nationalDocument(xml, "pdf", "production", "issued", key);
    const { text, url } = await readPdf(response);
    expect(url).toBe("https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=" + key);
    for (const value of [
      key,
      "Autorizada",
      "Serviços & Tecnologia Ltda",
      "12.345.678/0001-90",
      "João da Silva",
      "07/10/2026 23:59:59 -03:00",
      "01/10/2026",
      "integração de sistemas",
      "R$ 1.234,50",
      "R$ 1.209,81",
      "R$ 24,69",
      "2,00%",
      "Pelo tomador",
      "R$ 5,00",
      "R$ 1,00",
      "ME / EPP",
      "6,35%",
      "DANFSe oficial",
    ]) {
      expect(text).toContain(value);
    }
    expect(text).not.toContain("signature-placeholder");
    expect(text).not.toContain("HOMOLOGAÇÃO");
  });

  it("destaca homologação e não envia chaves de teste à consulta de produção", async () => {
    const sandbox = xml
      .replace("<tpAmb>1", "<tpAmb>2")
      .replace("Consultoria em tecnologia", "🚀 " + "x".repeat(950));
    const response = await nationalDocument(sandbox, "pdf", "sandbox", "issued", key);
    expect(response.headers.get("content-disposition")).toContain("homologacao-");
    const { text, url } = await readPdf(response);
    expect(url).toBeUndefined();
    expect(text).toContain("SEM VALIDADE JURÍDICA");
    expect(text).toContain("HOMOLOGAÇÃO");
    expect(text).toContain("R$ 1.209,81");
  });

  it.each([
    ["cancelled", "CANCELADA"],
    ["replaced", "SUBSTITUÍDA"],
    ["cancelling", "Cancelamento solicitado"],
  ])("mostra o estado posterior à emissão (%s)", async (state, expected) => {
    const { text } = await readPdf(await nationalDocument(xml, "pdf", "production", state, key));
    expect(text).toContain(expected);
    expect(text).not.toContain("Autorizada");
  });

  it.each(
    [
      xml.replace(key, "0".repeat(50)),
      xml.replace("<tpAmb>1", "<tpAmb>2"),
      xml.replace("<tpAmb>1", "<tpAmb>2</tpAmb><tpAmb>1"),
      xml.replace("http://www.sped.fazenda.gov.br/nfse", "urn:outro"),
      xml.replace("100</cStat>", "400</cStat>"),
      xml.replace("<NFSe ", '<!DOCTYPE NFSe [<!ENTITY ent SYSTEM "file:///invalid">]><NFSe '),
      xml.replace("<NFSe ", '<?xml-stylesheet href="https://example.test" type="text/xsl"?><NFSe '),
      xml.replace("</NFSe>", "<infNFSe/></NFSe>"),
      xml.slice(0, -10),
    ].map((sample, index) => [index, sample] as const),
  )("recusa XML inconsistente ou inseguro sem divulgar os dados (%i)", async (_, sample) => {
    for (const format of ["xml", "pdf"] as const) {
      const response = await nationalDocument(sample, format, "production", "issued", key);
      expect(response.status).toBe(409);
      expect(await response.text()).not.toContain(key);
    }
  });

  it("recusa documentos pendentes e chaves fora do padrão", async () => {
    expect((await nationalDocument(xml, "pdf", "production", "pending", key)).status).toBe(404);
    expect(
      (await nationalDocument(xml, "xml", "production", "issued", key + "\r\nx: y")).status,
    ).toBe(404);
  });
});
