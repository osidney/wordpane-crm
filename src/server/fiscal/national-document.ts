import { DOMParser, type Element } from "@xmldom/xmldom";
import { degrees, PDFDocument, PDFName, PDFString, rgb, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";

const namespace = "http://www.sped.fazenda.gov.br/nfse";
const statuses = new Map([
  ["issued", "Autorizada"],
  ["cancelling", "Cancelamento solicitado"],
  ["cancelled", "Cancelada"],
  ["replaced", "Substituída"],
]);

function invalid(): never {
  throw new Error("NFS-e inválida");
}

// Read only the intended direct path. In particular, DPS and NFSe both
// contain a "valores" group, and signatures can contain other XML trees.
function field(root: Element, path: string): string {
  let current = root;
  for (const name of path.split("/")) {
    const matches = Array.from(current.children).filter((node) => node.localName === name);
    const [next] = matches;
    if (!next) return "";
    if (matches.length !== 1 || next.namespaceURI !== namespace) invalid();
    current = next;
  }
  if (current.children.length) invalid();
  return current.textContent?.trim() ?? "";
}

function readInvoice(xml: string, key: string, sandbox: boolean) {
  if (
    Buffer.byteLength(xml, "utf8") > 2 * 1024 * 1024 ||
    /<!DOCTYPE|<!ENTITY|<\?/i.test(xml.replace(/^\uFEFF?<\?xml\s[^?]*\?>/, "")) ||
    (xml.match(/</g)?.length ?? 0) > 5000
  )
    invalid();
  const document = new DOMParser({ onError: invalid }).parseFromString(xml, "application/xml");
  const root = document.documentElement;
  const nodes = document.getElementsByTagNameNS("*", "infNFSe");
  const invoice = nodes.item(0);
  if (
    !root ||
    root.localName !== "NFSe" ||
    root.namespaceURI !== namespace ||
    !invoice ||
    nodes.length !== 1 ||
    invoice.parentNode !== root ||
    invoice.namespaceURI !== namespace ||
    invoice.getAttribute("Id") !== "NFS" + key
  )
    invalid();
  const nf = (path: string) => field(invoice, path);
  const dps = (path: string) => nf("DPS/infDPS/" + path);
  if (
    !["100", "102", "103", "107"].includes(nf("cStat")) ||
    !/^\d{1,13}$/.test(nf("nNFSe")) ||
    dps("tpAmb") !== (sandbox ? "2" : "1")
  )
    invalid();
  return { nf, dps };
}

function money(xmlValue: string) {
  if (!xmlValue) return "—";
  const parts = /^(\d{1,15})(?:\.(\d{1,2}))?$/.exec(xmlValue);
  if (!parts?.[1]) invalid();
  const integer = parts[1].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return "R$ " + integer + "," + (parts[2] ?? "").padEnd(2, "0");
}

function date(xmlValue: string) {
  return xmlValue
    .replace(/^(\d{4})-(\d{2})-(\d{2})T?/, "$3/$2/$1 ")
    .replace(/([+-]\d\d:\d\d)$/, " $1")
    .trim();
}

function documentNumber(value: string) {
  return value
    .replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
    .replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
}

// This is a local summary of the stored XML. The official DANFSe is supplied
// by the national portal, linked using the public query from NT 008.
async function summary(
  { nf, dps }: ReturnType<typeof readInvoice>,
  key: string,
  sandbox: boolean,
  state: string,
) {
  const status = statuses.get(state)!;
  const pdf = await PDFDocument.create();
  pdf.setTitle(
    "Resumo da NFS-e " + nf("nNFSe") + (sandbox ? " · Homologação" : "") + " · " + status,
  );
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const glyphs = new Set(font.getCharacterSet());
  const green = rgb(0.03, 0.27, 0.23);
  const mint = rgb(0.91, 0.97, 0.94);
  const text = rgb(0.08, 0.16, 0.19);
  const muted = rgb(0.28, 0.36, 0.39);
  const white = rgb(1, 1, 1);
  const red = rgb(0.67, 0.12, 0.1);
  const band = (top: number, height: number, color = mint, x = 32, width = 531) =>
    page.drawRectangle({ x, y: 842 - top - height, width, height, color });
  // Keep cells bounded even when a description contains a long URL, line
  // breaks or glyphs outside of WinAnsi. The original is always in the XML.
  function write(
    value: string,
    x: number,
    top: number,
    width: number,
    size = 10,
    face = font,
    color = text,
    maxLines = 1,
  ) {
    let rest = Array.from(
      (value || "—").slice(0, 4000).normalize("NFC").replace(/\s+/g, " "),
      (c) => (glyphs.has(c.codePointAt(0)!) ? c : "?"),
    ).join("");
    for (let i = 0; rest && i < maxLines; i++) {
      let end = 0;
      while (end < rest.length && face.widthOfTextAtSize(rest.slice(0, end + 1), size) <= width)
        end++;
      let line = rest.slice(0, end);
      if (end < rest.length) {
        if (i === maxLines - 1) {
          while (line && face.widthOfTextAtSize(line + "…", size) > width) line = line.slice(0, -1);
          line += "…";
        } else if (line.lastIndexOf(" ") > 0) {
          end = line.lastIndexOf(" ");
          line = line.slice(0, end);
        }
      }
      page.drawText(line, { x, y: 842 - top - i * (size + 3), size, font: face, color });
      rest = rest.slice(end).trimStart();
    }
  }
  function row(top: number, cells: [string, string][]) {
    const width = 531 / cells.length;
    cells.forEach(([label, value], index) => {
      const x = 43 + index * width;
      write(label, x, top, width - 16, 8.5, font, muted);
      write(value, x, top + 16, width - 16, 10, bold);
    });
  }

  band(0, 80, green, 0, 595);
  write("Resumo da NFS-e", 32, 37, 320, 22, bold, white);
  write("Nota Fiscal de Serviço eletrônica", 33, 58, 320, 10, font, white);
  write("Nº " + nf("nNFSe"), 395, 36, 168, 15, bold, white);
  write(status, 395, 57, 168, 10, bold, white);
  write("Chave de acesso", 32, 104, 420, 9, bold, muted);
  write(key, 32, 122, 420, 12, bold);
  if (sandbox) {
    write("Homologação · NFS-e SEM VALIDADE JURÍDICA", 32, 147, 530, 12, bold, red);
  } else {
    const url = "https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=" + key;
    const png = await QRCode.toBuffer(url, { width: 300, margin: 4 });
    page.drawImage(await pdf.embedPng(png), { x: 483, y: 677, width: 80, height: 80 });
    write("Consultar a NFS-e no portal nacional", 32, 145, 420, 10, bold, green);
    band(147, 0.6, green, 32, bold.widthOfTextAtSize("Consultar a NFS-e no portal nacional", 10));
    const link = pdf.context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [32, 690, 210, 710],
      Border: [0, 0, 0],
      A: { S: "URI", URI: PDFString.of(url) },
    });
    page.node.set(PDFName.of("Annots"), pdf.context.obj([pdf.context.register(link)]));
  }
  band(168, 48);
  row(185, [
    ["Processamento", date(nf("dhProc"))],
    ["Competência", date(dps("dCompet"))],
    ["DPS / série", [dps("nDPS"), dps("serie")].filter(Boolean).join(" / ")],
  ]);

  function party(label: string, type: "prest" | "toma", x: number) {
    const isIssuer = dps("tpEmit") === (type === "prest" ? "1" : "2");
    const get = (name: string) => (isIssuer && nf("emit/" + name)) || dps(type + "/" + name);
    const id = documentNumber(get("CNPJ") || get("CPF") || get("NIF"));
    write(label, x, 242, 251, 11, bold, green);
    write(get("xNome"), x, 260, 251, 10.5, bold, text, 2);
    write(
      [id, get("IM") && "IM " + get("IM")].filter(Boolean).join("   ·   "),
      x,
      293,
      251,
      9,
      font,
      muted,
    );
  }
  party("Prestador", "prest", 32);
  party("Tomador", "toma", 310);
  band(308, 1);
  write("Serviço prestado", 32, 331, 531, 11, bold, green);
  write(
    [dps("serv/cServ/cTribNac"), nf("xTribNac")].filter(Boolean).join("  ·  "),
    32,
    349,
    531,
    9.5,
    bold,
    text,
    2,
  );
  write(dps("serv/cServ/xDescServ"), 32, 382, 531, 9.5, font, text, 11);
  row(530, [
    ["Local da prestação", nf("xLocPrestacao")],
    ["Município de incidência", nf("xLocIncid")],
    ["Código municipal do serviço", dps("serv/cServ/cTribMun")],
  ]);

  band(563, 1);
  write("Valores e tributos", 32, 585, 531, 11, bold, green);
  const retention = dps("valores/trib/tribMun/tpRetISSQN");
  const rate = nf("valores/pAliqAplic");
  const regime = dps("prest/regTrib/opSimpNac");
  const simpleRate = dps("valores/trib/totTrib/pTotTribSN");
  row(605, [
    ["Base do ISSQN", money(nf("valores/vBC"))],
    ["Alíquota aplicada", rate && rate.replace(".", ",") + "%"],
    ["ISSQN", money(nf("valores/vISSQN"))],
  ]);
  row(643, [
    [
      "Retenção de ISSQN",
      ["", "Não retido", "Pelo tomador", "Pelo intermediário"][Number(retention)] ?? "",
    ],
    ["Simples Nacional", ["", "Não optante", "MEI", "ME / EPP"][Number(regime)] ?? ""],
    ["Tributos aprox. do Simples", simpleRate && simpleRate.replace(".", ",") + "%"],
  ]);
  row(681, [
    ["Total de retenções", money(nf("valores/vTotalRet"))],
    ["IBS", money(nf("IBSCBS/totCIBS/gIBS/vIBSTot"))],
    ["CBS", money(nf("IBSCBS/totCIBS/gCBS/vCBS"))],
  ]);
  band(714, 52);
  row(733, [
    ["Valor do serviço", money(dps("valores/vServPrest/vServ"))],
    ["Valor líquido", money(nf("valores/vLiq"))],
    ["Total da nota (IBS e CBS)", money(nf("IBSCBS/totCIBS/vTotNF"))],
  ]);
  const watermark =
    state === "cancelled" || state === "replaced"
      ? status.toUpperCase()
      : sandbox
        ? "HOMOLOGAÇÃO"
        : "";
  if (watermark) {
    page.drawText(watermark, {
      x: 117,
      y: 300,
      font: bold,
      size: 52,
      rotate: degrees(32),
      opacity: 0.11,
      color: red,
    });
  }
  write(
    "Resumo para conferência. Não substitui o XML nem o DANFSe oficial.",
    32,
    794,
    531,
    9,
    bold,
    green,
  );
  write(
    "Campos sem valor informado no XML são indicados por um traço. Consulte o XML para os dados completos.",
    32,
    810,
    531,
    8.5,
    font,
    muted,
  );
  return new Uint8Array(await pdf.save());
}

export async function nationalDocument(
  xml: string,
  format: "xml" | "pdf",
  environment: "sandbox" | "production",
  state: string,
  accessKey: string,
): Promise<Response> {
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  if (
    !statuses.has(state) ||
    !/^\d{50}$/.test(accessKey) ||
    (format !== "xml" && format !== "pdf") ||
    (environment !== "sandbox" && environment !== "production")
  )
    return new Response(null, { status: 404, headers });
  try {
    const sandbox = environment === "sandbox";
    const invoice = readInvoice(xml, accessKey, sandbox);
    const name =
      (format === "pdf" ? "resumo-" : "") +
      "nfse-" +
      (sandbox ? "homologacao-" : "") +
      (state === "cancelled" ? "cancelada-" : state === "replaced" ? "substituida-" : "") +
      accessKey +
      "." +
      format;
    return new Response(
      format === "xml" ? xml : await summary(invoice, accessKey, sandbox, state),
      {
        headers: {
          ...headers,
          ...(format === "xml" ? { "Content-Security-Policy": "sandbox; default-src 'none'" } : {}),
          "Content-Type": format === "xml" ? "application/xml; charset=utf-8" : "application/pdf",
          "Content-Disposition": 'attachment; filename="' + name + '"',
        },
      },
    );
  } catch {
    // Never include identifiers, XML, upstream messages or parser details.
    return new Response("Documento indisponível para conferência.", { status: 409, headers });
  }
}
