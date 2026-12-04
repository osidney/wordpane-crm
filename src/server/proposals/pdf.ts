import type { ProposalLogo } from "./logo";
import { issuerLines } from "@/lib/proposal-issuer";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import {
  brl,
  fields,
  localDate,
  paymentMethods,
  type Document,
} from "@/lib/proposals";

const width = 595.28,
  height = 841.89,
  margin = 42,
  inner = width - 2 * margin;
const ink = rgb(0.09, 0.16, 0.14),
  muted = rgb(0.27, 0.35, 0.32),
  accent = rgb(0.04, 0.32, 0.23);
const tint = rgb(0.93, 0.97, 0.95),
  rule = rgb(0.82, 0.87, 0.84),
  paper = rgb(1, 1, 1);

export async function generateProposalPdf(doc: Document, logo?: ProposalLogo) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(doc.title);
  pdf.setAuthor(doc.issuer);
  pdf.setSubject("Proposta comercial");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const printable = (value: string) =>
    Array.from(value.normalize("NFC").replaceAll("\t", "  "))
      .map((char) => (supported.has(char.codePointAt(0)!) ? char : "?"))
      .join("");
  const image = logo?.png ? await pdf.embedPng(logo.png) : null;
  const number = doc.id.slice(0, 8).toUpperCase();
  let page: PDFPage,
    y = 0;
  function newPage() {
    page = pdf.addPage([width, height]);
    page.drawRectangle({x: 0, y: height - 51, width, height: 2, color: accent});
    const label = "PROPOSTA  /  " + number;
    let textX = margin;
    if (image) {
      const size = image.scaleToFit(logo?.wordmark ? 142 : 85, 30);
      page.drawImage(image, { x: margin, y: height - 25 - size.height / 2, ...size });
      textX += size.width + 12;
    } else if (logo) {
      const hex = /^#[0-9a-f]{6}$/i.test(logo.accent) ? logo.accent.slice(1) : "136947";
      const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
      page.drawRectangle({x: margin, y: height - 39, width: 28, height: 28, color: rgb(r, g, b)});
      const initial = printable(logo.initial);
      page.drawText(initial, {x: margin + (28 - bold.widthOfTextAtSize(initial, 14)) / 2, y: height - 30,
        size: 14, font: bold, color: r * .299 + g * .587 + b * .114 > .55 ? ink : paper});
      textX += 39;
    }
    let brand = printable(logo?.wordmark ? (doc.issuerProfile || logo.name === doc.issuer ? "" : doc.issuer) : logo?.name || doc.issuer);
    const maxBrandWidth = width - margin - bold.widthOfTextAtSize(label, 9) - 24 - textX;
    while (brand && bold.widthOfTextAtSize(brand, 13) > maxBrandWidth) brand = brand.slice(0, -1);
    page.drawText(brand, { x: textX, y: height - 30, font: bold, size: 13, color: ink });
    page.drawText(label, { x: width - margin - bold.widthOfTextAtSize(label, 9), y: height - 29,
      font: bold, size: 9, color: accent });
    y = height - 80;
  }
  function room(space: number) {
    if (y - space < 48) newPage();
  }
  function wrap(
    raw: string,
    font: PDFFont,
    size: number,
    maxWidth: number,
  ): string[] {
    const lines: string[] = [];
    for (const paragraph of raw.split(/\r?\n/)) {
      let line = "";
      for (const word of printable(paragraph).split(/\s+/)) {
        const candidate = line ? line + " " + word : word;
        if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
          line = candidate;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        for (const char of word) {
          if (line && font.widthOfTextAtSize(line + char, size) > maxWidth) {
            lines.push(line);
            line = "";
          }
          line += char;
        }
      }
      lines.push(line);
    }
    return lines;
  }
  function paragraph(
    text: string,
    font = regular,
    size = 10,
    color = ink,
    maxWidth = inner,
  ) {
    for (const line of wrap(text, font, size, maxWidth)) {
      room(size + 5);
      page.drawText(line, { x: margin, y, font, size, color });
      y -= size + 5;
    }
  }
  function heading(label: string) {
    room(53);
    y -= 9;
    paragraph(label, bold, 13, accent);
    y -= 3;
  }
  function tableHeader() {
    room(49);
    page.drawRectangle({
      x: margin,
      y: y - 9,
      width: inner,
      height: 24,
      color: tint,
    });
    page.drawText("Produto ou serviço", {
      x: margin + 8,
      y,
      font: bold,
      size: 9,
      color: ink,
    });
    right("Qtd.", 341, 9, bold);
    right("Unitário", 433, 9, bold);
    right("Subtotal", width - margin - 8, 9, bold);
    y -= 26;
  }
  function right(value: string, edge: number, size = 10, font = regular) {
    const text = printable(value);
    page.drawText(text, {
      x: edge - font.widthOfTextAtSize(text, size),
      y,
      font,
      size,
      color: ink,
    });
  }
  newPage();
  paragraph(doc.title, bold, 23);
  y -= 4;
  const clientLines = Object.entries(fields).flatMap(([key, label]) => {
    const value = doc.customer[key as keyof typeof fields];
    return value ? [label + " · " + value] : [];
  });
  const parties = [
    ...(doc.issuerProfile ? [{ label: "Empresa emitente", name: doc.issuer, lines: issuerLines(doc.issuerProfile) }] : []),
    { label: "Preparada para", name: doc.customer.name, lines: clientLines },
  ];
  const gap = 16;
  const columnWidth = (inner - gap * (parties.length - 1)) / parties.length;
  const columns = parties.map(party => [
    { text: party.label, font: bold, size: 9, color: accent },
    { text: party.name, font: bold, size: 12, color: ink },
    ...party.lines.map(text => ({ text, font: regular, size: 9, color: muted })),
  ].flatMap(style => wrap(style.text, style.font, style.size, columnWidth - 6)
    .map(text => ({ ...style, text }))));
  room(52);
  const maxRows = Math.max(...columns.map(column => column.length));
  for (let row = 0; row < maxRows; row++) {
    const leading = Math.max(...columns.map(column => (column[row]?.size ?? 0) + 5));
    room(leading);
    columns.forEach((column, index) => {
      const cell = column[row];
      if (cell) page.drawText(cell.text, {
        x: margin + index * (columnWidth + gap), y, font: cell.font, size: cell.size, color: cell.color,
      });
    });
    y -= leading;
  }
  y -= 7;
  room(66);
  y -= 3;
  page!.drawRectangle({
    x: margin,
    y: y - 33,
    width: inner,
    height: 43,
    color: tint,
  });
  const metrics = [
    ["Validade", localDate(doc.validUntil)],
    ["Pagamento", paymentMethods[doc.billingType]],
    ["Vencimento", localDate(doc.dueDate)],
  ];
  metrics.forEach(([label, value], index) => {
    const x = margin + 10 + index * (inner / 3);
    page.drawText(label!, {
      x,
      y: y - 4,
      size: 8.5,
      font: regular,
      color: muted,
    });
    page.drawText(value!, { x, y: y - 20, size: 11, font: bold, color: ink });
  });
  y -= 54;
  if (doc.description) {
    heading("Escopo da proposta");
    paragraph(doc.description);
  }
  heading("Produtos e serviços");
  tableHeader();
  for (const item of doc.items) {
    if (y < 83) {
      newPage();
      tableHeader();
    }
    const colWidth = 267;
    right(String(item.quantity), 341);
    right(brl(item.unitCents), 433);
    right(brl(item.unitCents * item.quantity), width - margin - 8, 10, bold);
    const fragments = [{ value: item.name, font: bold, size: 10, color: ink }];
    if (item.description)
      fragments.push({
        value: item.description,
        font: regular,
        size: 9,
        color: muted,
      });
    for (const fragment of fragments) {
      for (const line of wrap(
        fragment.value,
        fragment.font,
        fragment.size,
        colWidth,
      )) {
        if (y < 62) {
          newPage();
          tableHeader();
        }
        page!.drawText(line, {
          x: margin + 8,
          y,
          font: fragment.font,
          size: fragment.size,
          color: fragment.color,
        });
        y -= fragment.size + 4;
      }
    }
    page!.drawLine({
      start: { x: margin, y: y + 2 },
      end: { x: width - margin, y: y + 2 },
      color: rule,
      thickness: 0.55,
    });
    y -= 13;
  }
  room(54);
  page!.drawRectangle({
    x: margin,
    y: y - 23,
    width: inner,
    height: 34,
    color: tint,
  });
  y -= 10;
  page!.drawText("Total da proposta", {
    x: margin + 10,
    y,
    font: bold,
    size: 11,
    color: accent,
  });
  right(brl(doc.totalCents), width - margin - 10, 15, bold);
  y -= 37;
  if (doc.deliveryTerms) {
    heading("Prazos de entrega");
    paragraph(doc.deliveryTerms);
  }
  if (doc.terms) {
    heading("Condições e observações");
    paragraph(doc.terms);
  }
  if (doc.status === "accepted") {
    heading("Aceite");
    paragraph("Proposta aceita pelo cliente.");
  }
  const pages = pdf.getPages();
  pages.forEach((sheet, index) => {
    sheet.drawLine({
      start: { x: margin, y: 37 },
      end: { x: width - margin, y: 37 },
      color: rule,
      thickness: 0.6,
    });
    sheet.drawText("Proposta comercial · " + number, {
      x: margin,
      y: 23,
      size: 8,
      font: regular,
      color: muted,
    });
    const label = index + 1 + " / " + pages.length;
    sheet.drawText(label, {
      x: width - margin - regular.widthOfTextAtSize(label, 8),
      y: 23,
      size: 8,
      font: regular,
      color: muted,
    });
  });
  return pdf.save();
}
