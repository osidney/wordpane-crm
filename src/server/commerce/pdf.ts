import { signedBy } from "@/lib/contract-signature";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getSql } from "@/lib/db";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { stateLabels, type Contract } from "@/lib/commerce";

export async function generateContractPdf(
  id: string,
  body: string,
  hash: string,
  status: string,
  proof?: string,
) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const glyphs = new Set(font.getCharacterSet());
  pdf.setTitle("Contrato " + id);
  function start() {
    const page = pdf.addPage([595, 842]);
    page.drawRectangle({
      x: 0,
      y: 768,
      width: 595,
      height: 74,
      color: rgb(0.05, 0.2, 0.16),
    });
    page.drawText("Contrato de serviço", {
      x: 42,
      y: 797,
      font: bold,
      size: 18,
      color: rgb(1, 1, 1),
    });
    page.drawText(status, {
      x: 425,
      y: 798,
      font,
      size: 11,
      color: rgb(1, 1, 1),
    });
    page.drawText("SHA-256   " + hash, { x: 42, y: 30, font, size: 8 });
    page.drawText(String(pdf.getPageCount()), {
      x: 535,
      y: 30,
      font: bold,
      size: 10,
    });
    return page;
  }
  let page = start(),
    y = 738;
  function line(s: string) {
    if (y < 60) {
      page = start();
      y = 738;
    }
    if (s)
      page.drawText(s, {
        x: 42,
        y,
        font,
        size: 11,
        color: rgb(0.07, 0.14, 0.11),
      });
    y -= s ? 16 : 8;
  }
  for (const paragraph of (body + (proof ? "\n\n" + proof : ""))
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .split("\n")) {
    let row = "";
    for (const word of paragraph.replaceAll("\t", "  ").split(/(?<= )/)) {
      const safe = Array.from(word, (c) =>
        glyphs.has(c.codePointAt(0)!)
          ? c
          : "[U+" + c.codePointAt(0)!.toString(16).toUpperCase() + "]",
      ).join("");
      if (row && font.widthOfTextAtSize(row + safe, 11) > 510) {
        line(row);
        row = "";
      }
      let length = font.widthOfTextAtSize(row, 11);
      for (const c of safe) {
        const w = font.widthOfTextAtSize(c, 11);
        if (length + w > 510) {
          line(row);
          row = "";
          length = 0;
        }
        row += c;
        length += w;
      }
    }
    line(row);
  }
  return pdf.save();
}
export async function contractFile(
  org: string,
  id: string,
  contactId?: string,
) {
  const [row] = await getSql()<
    {
      body: string;
      body_hash: string;
      state: Contract["state"];
      evidence: EncryptedValue | null;
      accepted_at: Date | null;
    }[]
  >`select body,body_hash,state,evidence,accepted_at from commerce_contract where organization_id=${org} and id=${id} and (${contactId ?? null}::text is null or contact_id=${contactId ?? null}) and body_hash<>''`;
  if (!row) return new Response(null, { status: 404 });
  const body = decryptSecret(JSON.parse(row.body));
  if (createHash("sha256").update(body).digest("hex") !== row.body_hash)
    return new Response(null, { status: 409 });
  let proof = "";
  if (row.evidence && row.accepted_at) {
    const p = JSON.parse(decryptSecret(row.evidence));
    let signer;
    try {
      signer = signedBy(p, id, row.body_hash);
    } catch {
      return new Response(null, { status: 409 });
    }
    proof =
      "Aceite pelo portal em " +
      new Date(row.accepted_at).toISOString() +
      " (UTC)\n" +
      (signer
        ? "Assinatura eletrônica por nome digitado: " +
          signer +
          "\nConta do portal: "
        : "") +
      p.name +
      " · " +
      p.email +
      "\nCiência registrada sobre o contrato e as condições de permanência e cancelamento.";
    if (!contactId)
      proof +=
        "\nConta: " +
        p.id +
        "\nIP registrado: " +
        p.ip +
        "\nNavegador: " +
        p.agent;
  }
  const bytes = await generateContractPdf(
    id,
    body,
    row.body_hash,
    stateLabels[row.state],
    proof,
  );
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="contrato-' + id + '.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
