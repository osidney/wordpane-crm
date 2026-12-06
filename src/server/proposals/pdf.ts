import type { ProposalLogo } from "./logo";
import { issuerLines } from "@/lib/proposal-issuer";
import {
  PDFDocument,
  StandardFonts,
  clip,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  type PDFFont,
  type RGB,
} from "pdf-lib";
import { brl, fields, localDate, paymentMethods, type Document } from "@/lib/proposals";

const width = 595.28;
const height = 841.89;
const margin = 42;
const rightEdge = width - margin;
const inner = rightEdge - margin;
const bottom = 56;
const ink = rgb(0.08, 0.18, 0.15);
const muted = rgb(0.28, 0.36, 0.33);
const paper = rgb(1, 1, 1);
const pine = rgb(0.06, 0.15, 0.13);
const defaultAccent = rgb(0.02, 0.48, 0.29);

function mix(base: RGB, paint: RGB, ratio: number) {
  return rgb(
    base.red + (paint.red - base.red) * ratio,
    base.green + (paint.green - base.green) * ratio,
    base.blue + (paint.blue - base.blue) * ratio,
  );
}

function brandColor(value?: string) {
  if (!value || !/^#[a-f\d]{6}$/i.test(value)) return defaultAccent;
  return rgb(
    parseInt(value.slice(1, 3), 16) / 255,
    parseInt(value.slice(3, 5), 16) / 255,
    parseInt(value.slice(5, 7), 16) / 255,
  );
}

export async function generateProposalPdf(doc: Document, logo?: ProposalLogo) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(doc.title);
  pdf.setAuthor(doc.issuer);
  pdf.setSubject("Proposta comercial");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const chars = new Set(regular.getCharacterSet());
  const printable = (value: string) =>
    Array.from(value.normalize("NFC").replaceAll("\t", "  "), char =>
      chars.has(char.codePointAt(0)!) ? char : "?").join("");
  const image = logo?.png ? await pdf.embedPng(logo.png).catch(() => null) : null;
  const accent = brandColor(logo?.accent);
  const band = mix(pine, accent, 0.29);
  const light = mix(paper, accent, 0.07);
  const rule = mix(rgb(0.87, 0.9, 0.88), accent, 0.07);
  const number = doc.id.slice(0, 8).toUpperCase();

  let page = pdf.addPage([width, height]);
  let y = 0;

  function text(value: string, x: number, baseline: number, size: number, font = regular, color = ink) {
    page.drawText(printable(value), { x, y: baseline, size, font, color });
  }

  function alignRight(value: string, edge: number, baseline: number, size: number, font = regular, color = ink) {
    text(value, edge - font.widthOfTextAtSize(printable(value), size), baseline, size, font, color);
  }

  function line(from: number, to: number, baseline: number) {
    page.drawLine({ start: { x: from, y: baseline }, end: { x: to, y: baseline }, thickness: 0.65, color: rule });
  }

  function wrap(value: string, font: PDFFont, size: number, maxWidth: number): string[] {
    return value.split(/\r?\n/).flatMap(paragraph => {
      const lines: string[] = [];
      let current = "";
      for (const word of printable(paragraph).trim().split(/\s+/)) {
        const candidate = current ? current + " " + word : word;
        if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
          current = candidate;
          continue;
        }
        if (current) lines.push(current);
        current = "";
        for (const char of word) {
          if (current && font.widthOfTextAtSize(current + char, size) > maxWidth) {
            lines.push(current);
            current = "";
          }
          current += char;
        }
      }
      lines.push(current);
      return lines;
    });
  }

  function pageHeader() {
    let brandX = margin;
    if (image) {
      const size = image.scaleToFit(logo?.wordmark ? 132 : 72, 32);
      page.drawImage(image, { x: margin, y: height - 48 - size.height / 2, ...size });
      brandX += size.width + 12;
    } else if (logo) {
      const initial = printable(logo.initial);
      page.drawRectangle({ x: margin, y: height - 62, width: 28, height: 28, color: band });
      text(initial, margin + (28 - bold.widthOfTextAtSize(initial, 14)) / 2, height - 53, 14, bold, paper);
      brandX += 40;
    }
    if (!image || !logo?.wordmark) {
      const [brand = ""] = wrap(logo?.name || doc.issuer, bold, 12, rightEdge - brandX - 145);
      text(brand, brandX, height - 52, 12, bold);
    }
    alignRight("Proposta comercial", rightEdge, height - 45, 10, bold);
    alignRight(number, rightEdge, height - 60, 9, regular, muted);
    line(margin, rightEdge, height - 75);
    y = height - 96;
  }

  function addPage() {
    page = pdf.addPage([width, height]);
    pageHeader();
  }

  function ensureSpace(space: number) {
    if (y - space < bottom) addPage();
  }

  function heading(label: string) {
    ensureSpace(47);
    y -= 19;
    text(label, margin, y, 12, bold);
    y -= 7;
  }

  function bodySection(label: string, value: string) {
    if (!value) return;
    heading(label);
    for (const row of wrap(value, regular, 10, inner)) {
      ensureSpace(15);
      y -= 13;
      text(row, margin, y, 10);
      y -= 2;
    }
  }

  function cover() {
    const fontSize = 32;
    const leading = 35;
    const inset = 22;
    const title = doc.title.replace(/\s+/g, " ");
    const textWidth = inner - 2 * inset;
    let lines = wrap(title, bold, fontSize, textWidth);
    if (lines.length === 2) {
      for (const ratio of [0.88, 0.76, 0.64]) {
        const balanced = wrap(title, bold, fontSize, textWidth * ratio);
        if (balanced.length !== 2) break;
        lines = balanced;
      }
    }
    const bandHeight = 47 + lines.length * leading;
    page.drawRectangle({ x: margin, y: y - bandHeight, width: inner, height: bandHeight, color: band });
    page.pushOperators(pushGraphicsState(), rectangle(margin, y - bandHeight, inner, bandHeight), clip(), endPath());
    for (const radius of [29, 57, 85, 113, 141, 169, 197]) {
      page.drawCircle({
        x: rightEdge - 52, y: y - 14, size: radius,
        borderColor: mix(band, paper, 0.15), borderWidth: 0.55,
      });
    }
    page.pushOperators(popGraphicsState());
    lines.forEach((value, index) =>
      text(value, margin + inset, y - 43 - index * leading, fontSize, bold, paper));
    y -= bandHeight + 27;
  }

  function parties() {
    const customer = Object.entries(fields).flatMap(([key, label]) => {
      const value = doc.customer[key as keyof typeof fields];
      return value ? [label + " · " + value] : [];
    });
    const sections = [
      { label: "Empresa emitente", name: doc.issuer, details: issuerLines(doc.issuerProfile) },
      { label: "Preparada para", name: doc.customer.name, details: customer },
    ];
    const columnWidth = inner / 2;
    const columns = sections.map(section => [
      { value: section.label, font: regular, size: 9, color: muted, leading: 15 },
      { value: section.name, font: bold, size: 12, color: ink, leading: 17 },
      ...section.details.map(value => ({ value, font: regular, size: 9, color: muted, leading: 13 })),
    ].flatMap(style => wrap(style.value, style.font, style.size, columnWidth - 22)
      .map(value => ({ ...style, value }))));
    const rowCount = Math.max(...columns.map(column => column.length));
    for (let index = 0; index < rowCount; index++) {
      const cells = columns.map(column => column[index]);
      const leading = Math.max(...cells.map(cell => cell?.leading ?? 0));
      ensureSpace(leading);
      cells.forEach((cell, column) => {
        if (cell) text(cell.value, margin + column * columnWidth, y, cell.size, cell.font, cell.color);
      });
      y -= leading;
    }
    y -= 5;
  }

  function paymentTerms() {
    ensureSpace(50);
    page.drawRectangle({ x: margin, y: y - 48, width: inner, height: 48, color: light });
    const terms = [
      { label: "Validade da proposta", value: localDate(doc.validUntil) },
      { label: "Forma de pagamento", value: paymentMethods[doc.billingType] },
      { label: "Vencimento da cobrança", value: localDate(doc.dueDate) },
    ];
    terms.forEach(({ label, value }, index) => {
      const x = margin + index * inner / terms.length;
      if (index > 0) {
        page.drawLine({ start: { x, y: y - 11 }, end: { x, y: y - 37 }, thickness: 0.65, color: rule });
      }
      text(label, x + 13, y - 17, 9, regular, muted);
      text(value, x + 13, y - 34, 11, bold);
    });
    y -= 52;
  }

  const itemTextX = margin + 12;
  const quantityX = margin + 301;
  const unitX = margin + 396;
  const subtotalX = rightEdge - 12;
  const itemTextWidth = quantityX - itemTextX - 48;
  const totalHeight = 51;

  function tableHeader(continuation = false) {
    if (continuation) {
      text("Produtos e serviços (continuação)", margin, y, 11, bold);
      y -= 12;
    }
    page.drawRectangle({ x: margin, y: y - 25, width: inner, height: 25, color: light });
    text("Produto ou serviço", itemTextX, y - 16, 9, bold);
    alignRight("Qtd.", quantityX, y - 16, 9, bold);
    alignRight("Unitário", unitX, y - 16, 9, bold);
    alignRight("Subtotal", subtotalX, y - 16, 9, bold);
    y -= 28;
  }

  pageHeader();
  cover();
  parties();
  paymentTerms();
  bodySection("Escopo da proposta", doc.description);

  for (const [index, item] of doc.items.entries()) {
    const name = wrap(item.name, bold, 10, itemTextWidth);
    const description = item.description ? wrap(item.description, regular, 9, itemTextWidth) : [];
    const parts = [
      ...name.map(value => ({ value, font: bold, size: 10, color: ink, leading: 14 })),
      ...description.map(value => ({ value, font: regular, size: 9, color: muted, leading: 13 })),
    ];
    const isLast = index === doc.items.length - 1;
    const rowHeight = parts.reduce((size, part) => size + part.leading, 16);
    const minimum = rowHeight <= 95 ? rowHeight + (isLast ? totalHeight : 0) : 34;
    if (index === 0) {
      ensureSpace(54 + minimum);
      heading("Produtos e serviços");
      tableHeader();
    } else if (y - minimum < bottom) {
      addPage();
      tableHeader(true);
    }
    y -= 13;
    alignRight(String(item.quantity), quantityX, y, 10);
    alignRight(brl(item.unitCents), unitX, y, 10);
    alignRight(brl(item.unitCents * item.quantity), subtotalX, y, 10, bold);
    for (const part of parts) {
      if (y - part.leading < bottom) {
        addPage();
        tableHeader(true);
        y -= 14;
        text(name[0] ?? "Item", itemTextX, y, 9, bold, muted);
        y -= 14;
      }
      text(part.value, itemTextX, y, part.size, part.font, part.color);
      y -= part.leading;
    }
    line(margin, rightEdge, y + 4);
    y -= 2;
  }

  ensureSpace(totalHeight);
  const totalWidth = 250;
  page.drawRectangle({ x: rightEdge - totalWidth, y: y - 45, width: totalWidth, height: 38, color: band });
  text("Total da proposta", rightEdge - totalWidth + 13, y - 30, 10, bold, paper);
  alignRight(brl(doc.totalCents), subtotalX, y - 31, 16, bold, paper);
  y -= totalHeight;

  bodySection("Prazos de entrega", doc.deliveryTerms);
  bodySection("Condições e observações", doc.terms);
  if (doc.status === "accepted") bodySection("Aceite", "Proposta aceita pelo cliente.");

  const pages = pdf.getPages();
  pages.forEach((sheet, index) => {
    page = sheet;
    line(margin, rightEdge, 40);
    text("Proposta comercial · " + number, margin, 26, 8.5, regular, muted);
    alignRight(index + 1 + " / " + pages.length, rightEdge, 26, 8.5, regular, muted);
  });
  return pdf.save();
}
