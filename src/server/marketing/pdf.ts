import { providerNames } from "@/lib/marketing";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Snapshot } from "./reports";
export async function marketingPdf(s: Snapshot) {
  const pdf = await PDFDocument.create(),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold),
    regular = await pdf.embedFont(StandardFonts.Helvetica);
  const ink = rgb(0.07, 0.17, 0.14),
    gray = rgb(0.3, 0.39, 0.36),
    soft = rgb(0.94, 0.97, 0.95),
    white = rgb(1, 1, 1);
  const hex = /^#[\da-f]{6}$/i.test(s.accent) ? s.accent : "#007847";
  const accent = rgb(
    ...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
      number,
      number,
      number,
    ]),
  );
  const cash = (n: number) =>
    n.toLocaleString("pt-BR", { style: "currency", currency: s.currency });
  const date = (x: string) => x.split("-").reverse().join("/");
  let page = pdf.addPage([595, 842]),
    y = 0;
  const text = (
    str: string,
    x: number,
    top: number,
    size = 10,
    strong = false,
    color = ink,
    width = 510,
  ) => {
    const font = strong ? bold : regular;
    let value = str
      .normalize("NFC")
      .replace(/[^\x20-\x7e\xa0-\xff–·…]/g, " ")
      .trim();
    if (font.widthOfTextAtSize(value, size) > width) {
      while (value.length && font.widthOfTextAtSize(value + "…", size) > width)
        value = value.slice(0, -1);
      value += "…";
    }
    page.drawText(value, { x, y: 842 - top, size, font, color });
  };
  const box = (x: number, t: number, w: number, h: number, color = soft) =>
    page.drawRectangle({ x, y: 842 - t - h, width: w, height: h, color });
  function base() {
    box(0, 0, 595, 105, ink);
    box(0, 105, 595, 5, accent);
    text(s.name, 32, 36, 13, true, white);
    text("Desempenho de marketing", 32, 77, 22, true, white);
    text(date(s.start) + " – " + date(s.end), 413, 76, 11, false, white);
    text(
      "Gerado em " +
        new Date(s.created).toLocaleDateString("pt-BR", { timeZone: "UTC" }) +
        "   ·   Valores em " +
        s.currency,
      32,
      814,
      9,
      false,
      gray,
    );
    text("Página " + pdf.getPageCount(), 500, 814, 9, false, gray);
  }
  function table() {
    box(32, y, 531, 28);
    ["Campanha", "Investido", "Leads", "Vendas", "Receita", "ROAS"].forEach(
      (v, i) => text(v, [40, 211, 316, 357, 404, 515][i]!, y + 18, 9, true),
    );
    y += 28;
  }
  base();
  const a = s.totals;
  const roas = (s: number, r: number) =>
    s ? (r / s).toFixed(2).replace(".", ",") + "x" : "–";
  const cards = [
    ["Investimento", cash(a.spend)],
    ["Leads", String(a.leads)],
    ["Vendas", String(a.sales)],
    ["Receita atribuída", cash(a.revenue)],
    ["Recebido vinculado", a.paid ? cash(a.paid) : "Sem registro"],
    ["Retorno sobre anúncios", roas(a.spend, a.revenue)],
  ];
  cards.forEach(([k, v], i) => {
    const x = 32 + (i % 3) * 180,
      t = 135 + Math.floor(i / 3) * 72;
    box(x, t, 171, 64);
    box(x, t, 3, 64, accent);
    text(k!, x + 12, t + 21, 10, false, gray);
    text(v!, x + 12, t + 46, 15, true, ink, 154);
  });
  const diff = (x: number, prev: number) =>
    prev
      ? ((x / prev - 1) * 100).toFixed(1).replace(".", ",") + "%"
      : "sem base";
  text(
    s.comparable
      ? "Variação frente ao período anterior   ·   Investimento " +
          diff(a.spend, s.previous.spend) +
          "   ·   Leads " +
          diff(a.leads, s.previous.leads) +
          "   ·   Vendas " +
          diff(a.sales, s.previous.sales)
      : "Comparação indisponível. Histórico insuficiente nos dois períodos.",
    32,
    304,
    10,
    false,
    gray,
  );
  text("Resultados por campanha", 32, 341, 15, true);
  y = 359;
  table();
  for (const c of s.campaigns) {
    if (y > 748) {
      page = pdf.addPage([595, 842]);
      base();
      y = 135;
      table();
    }
    text(c.name, 40, y + 16, 10, true, ink, 162);
    text(providerNames[c.provider], 40, y + 31, 9, false, gray);
    [
      cash(c.spend),
      String(c.leads),
      String(c.sales),
      cash(c.revenue),
      roas(c.spend, c.revenue),
    ].forEach((x, i) =>
      text(
        x,
        [211, 316, 357, 404, 515][i]!,
        y + 23,
        9,
        false,
        ink,
        [100, 39, 43, 105, 45][i],
      ),
    );
    box(32, y + 40, 531, 1);
    y += 41;
  }
  if (y > 714) {
    page = pdf.addPage([595, 842]);
    base();
    y = 135;
  }
  text("Como ler os números", 32, y + 26, 11, true);
  text(
    "Vendas dos leads do período com vínculo identificado. ROAS = receita atribuída / investimento.",
    32,
    y + 44,
    10,
    false,
    gray,
  );
  text(
    "Somente recebimentos vinculados são somados. Valores ausentes podem tornar os totais parciais.",
    32,
    y + 60,
    10,
    false,
    gray,
  );
  return pdf.save();
}
