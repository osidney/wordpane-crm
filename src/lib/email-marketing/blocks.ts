import { z } from "zod";

export const emailCoverImages = {
  Serra: "serra",
  "Boas-vindas": "bemvindo",
  Inverno: "inverno",
  Verão: "verao",
  Outono: "outono",
  Amanhecer: "amanhecer",
} as const;

export const emailCoverAlt = {
  Serra: "Café Serra entre os cafezais da Mantiqueira",
  "Boas-vindas": "Xícara de café com arte de leite",
  Inverno: "Cafeteira italiana em uma paisagem de montanhas",
  Verão: "Café na serra no verão",
  Outono: "Café na serra no outono",
  Amanhecer: "Café na serra ao amanhecer",
} as const;

export function emailCoverUrl(theme: keyof typeof emailCoverImages) {
  return "/email-marketing/" + emailCoverImages[theme] + ".jpg";
}

// Links de destino são fixos para a campanha. Nunca interpolar dados do contato
// em URLs. O servidor também não faz download de imagens fornecidas pelo usuário.
export function validEmailUrl(input: string) {
  if (!/^https:\/\//i.test(input) || /[\s<>"\\]/.test(input)) return false;
  try {
    const url = new URL(input);
    return !url.username && !url.password && !!url.hostname;
  } catch {
    return false;
  }
}
const assetPath =
  /^\/api\/email-marketing\/assets\?id=[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function validEmailImage(input: string) {
  return assetPath.test(input) || validEmailUrl(input);
}
const imageSource = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => !v || validEmailImage(v), "Use uma imagem enviada ou um endereço HTTPS.");
const link = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => !v || validEmailUrl(v), "Informe uma URL HTTPS válida.");
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const align = z.enum(["left", "center", "right"]);
const size = z.number().int().min(10).max(32);
const short = z.string().max(100);
const note = z.string().max(240);
const alt = z.string().max(240);

export const emailBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("logo"), text: short, note, src: imageSource.optional() }),
  z.object({
    type: z.literal("image"),
    text: z.string().max(52),
    note: z.string().max(32),
    alt,
    theme: z.enum(["Serra", "Boas-vindas", "Inverno", "Verão", "Outono", "Amanhecer"]),
    src: imageSource.optional(),
    href: link.optional(),
  }),
  z.object({ type: z.literal("title"), text: z.string().max(250), color, align, size }),
  z.object({ type: z.literal("text"), text: z.string().max(4000), color, align, size }),
  z.object({
    type: z.literal("button"),
    text: short,
    href: link,
    color,
    align,
    radius: z.number().int().min(0).max(34),
  }),
  z.object({ type: z.literal("couple"), text: note, note }),
  z.object({ type: z.literal("offer"), text: short, note }),
  z.object({ type: z.literal("line"), color }),
  z.object({ type: z.literal("space"), size: z.number().int().min(10).max(96) }),
  z.object({ type: z.literal("social"), text: note, href: link.optional() }),
  z.object({
    type: z.literal("product"),
    text: short,
    note,
    src: imageSource.optional(),
    alt: alt.optional(),
    href: link.optional(),
  }),
]);
export const MAX_EMAIL_BLOCKS = 60;
export const emailBlocksSchema = z.array(emailBlockSchema).max(MAX_EMAIL_BLOCKS);
export type EmailBlock = z.infer<typeof emailBlockSchema>;
export type EmailBlockType = EmailBlock["type"];

// Modelos de partida. Links ficam vazios até o remetente escolher o destino.
export const defaultEmailBlocks = {
  logo: { type: "logo", text: "serra.", note: "CAFÉS ESPECIAIS" },
  image: {
    type: "image",
    text: "De Minas,\npara sua xícara.",
    note: "SELEÇÃO DE JUNHO",
    theme: "Serra",
    alt: emailCoverAlt.Serra,
    src: "",
    href: "",
  },
  title: { type: "title", text: "Olá, {{primeiro_nome}}!", color: "#163e34", align: "left", size: 21 },
  text: {
    type: "text",
    text: "Neste mês, seu clube traz dois cafés da Mantiqueira. Descubra as notas de caramelo, chocolate e frutas amarelas da nova seleção.",
    color: "#41564f",
    size: 15,
    align: "left",
  },
  button: {
    type: "button",
    text: "Assinar o clube",
    href: "",
    color: "#104e3b",
    align: "center",
    radius: 8,
  },
  couple: { type: "couple", text: "Frete grátis", note: "Torra fresca" },
  offer: { type: "offer", text: "BOASVINDAS", note: "10% na primeira assinatura" },
  line: { type: "line", color: "#d9dedb" },
  space: { type: "space", size: 24 },
  social: { type: "social", text: "Instagram   ·   YouTube   ·   WhatsApp", href: "" },
  product: {
    type: "product",
    text: "Kit Mantiqueira",
    note: "Dois pacotes de 250 g  ·  R$ 89,00",
    src: "",
    alt: "Café Serra",
    href: "",
  },
} satisfies { [T in EmailBlockType]: Extract<EmailBlock, { type: T }> };

function block<T extends EmailBlockType>(
  type: T,
  values: Partial<Omit<Extract<EmailBlock, { type: T }>, "type">> = {},
): EmailBlock {
  return { ...defaultEmailBlocks[type], ...values };
}
export const seedEmail = (): EmailBlock[] => [
  block("logo"),
  block("image"),
  block("title"),
  block("text"),
  block("button"),
];
export const emailTemplates = [
  { name: "Seleção do mês", kind: "Newsletter", color: "#ece4d5", blocks: seedEmail() },
  {
    name: "Boas-vindas ao clube",
    kind: "Relacionamento",
    color: "#f5dfdb",
    blocks: [
      block("logo"),
      block("image", {
        theme: "Boas-vindas",
        text: "Boas-vindas\nao clube!",
        note: "A SUA PRIMEIRA CAIXA",
        alt: "Xícara de café com arte de leite",
      }),
      block("title", { text: "Que bom ter você por aqui.", align: "center" }),
      block("offer"),
      block("button", { text: "Usar meu cupom", color: "#99412c" }),
    ],
  },
  {
    name: "Guia de preparo",
    kind: "Conteúdo",
    color: "#dce7eb",
    blocks: [
      block("logo"),
      block("image", {
        text: "Café para\ndias de frio.",
        note: "GUIA DE PREPARO",
        theme: "Inverno",
        alt: "Cafeteira italiana em uma paisagem de montanhas",
      }),
      block("title", { text: "O segredo da cafeteira italiana" }),
      block("text", {
        text: "Da moagem ao primeiro gole, confira os cuidados para preparar um café encorpado em casa.",
      }),
      block("button", { text: "Ver o guia", color: "#163b5f" }),
    ],
  },
  {
    name: "Benefício exclusivo",
    kind: "Promoção",
    color: "#dcebe3",
    blocks: [
      block("logo"),
      block("title", { text: "Um presente para você", align: "center" }),
      block("text", {
        text: "Escolha um café para renovar o estoque e ganhe desconto com o cupom abaixo.",
        align: "center",
      }),
      block("offer", { text: "SERRA15", note: "15% em cafés selecionados" }),
      block("button", { text: "Aproveitar desconto" }),
      block("social"),
    ],
  },
  {
    name: "Lançamento de produto",
    kind: "Vendas",
    color: "#f8ead5",
    blocks: [
      block("logo"),
      block("title", { text: "Chegou a nova safra", align: "center" }),
      block("product"),
      block("couple"),
      block("button", { text: "Escolher meu kit" }),
    ],
  },
  {
    name: "Volte para a Serra",
    kind: "Reativação",
    color: "#e4e1f1",
    blocks: [
      block("logo"),
      block("title", { text: "Sentimos sua falta!", align: "center" }),
      block("image", {
        theme: "Amanhecer",
        note: "EDIÇÃO LIMITADA",
        text: "Novos cafés,\nnovas histórias.",
      }),
      block("button", { text: "Voltar ao clube", color: "#612858" }),
    ],
  },
];
export function validateEmailContent(blocks: EmailBlock[]): string | null {
  const result = emailBlocksSchema.safeParse(blocks);
  if (!result.success) return "Revise os blocos do e-mail e use endereços HTTPS nos links e imagens.";
  if (!result.data.some((b) => !["space", "line", "logo"].includes(b.type)))
    return "Inclua conteúdo no e-mail antes de enviar.";
  for (const [i, b] of result.data.entries()) {
    if (b.type === "button" && !b.href) return `Preencha o link do botão no bloco ${i + 1}.`;
    if ("text" in b && b.type !== "image" && !b.text.trim()) return `Preencha o texto do bloco ${i + 1}.`;
    if (b.type === "couple" && !b.note.trim()) return `Preencha a segunda coluna no bloco ${i + 1}.`;
  }
  return null;
}

export function personalize(text: string, name: string, company?: string) {
  const clean = (s: string) => s.trim().replace(/\s+/g, " ");
  const full = clean(name) || "cliente";
  const fields: Record<string, string> = {
    primeiro_nome: full.split(" ")[0] || "cliente",
    nome: full,
    empresa: clean(company ?? "") || "sua empresa",
  };
  return text.replace(/{{\s*(primeiro_nome|nome|empresa)\s*}}/g, (_, key: string) => fields[key]!);
}

export function emailLinkLabels(blocks: EmailBlock[]) {
  const targets = new Map<string, string>();
  for (const b of blocks) {
    if ("href" in b && b.href && validEmailUrl(b.href) && !targets.has(b.href)) {
      targets.set(b.href, b.text.trim() || b.href);
    }
  }
  return Array.from(targets, ([url, name]) => ({ name, url }));
}
export function emailLinks(blocks: EmailBlock[]) {
  return emailLinkLabels(blocks).map((link) => link.url);
}

export function buttonTextColor(hex: string) {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const luminance = 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
  return luminance > 0.18 ? "#101917" : "#ffffff";
}

type RenderOptions = {
  name: string;
  company?: string;
  sender: string;
  preheader: string;
  baseUrl: string;
  unsubscribeUrl: string;
  preferencesUrl?: string;
  trackingPixel?: string;
  track?: (url: string, index: number) => string;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
function systemLink(value: string) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("Endereço de campanha inválido.");
  return url.href;
}

// HTML de e-mail sem estilos, atributos ou marcação livres. A versão em texto e
// a versão HTML usam o mesmo mapa de links e a mesma personalização.
export function renderEmail(input: EmailBlock[], options: RenderOptions): { html: string; text: string } {
  const blocks = emailBlocksSchema.parse(input);
  const reason = validateEmailContent(blocks);
  if (reason) throw new Error(reason);
  const personalizeText = (s: string) => personalize(s, options.name, options.company);
  const htmlText = (s: string) => escapeHtml(personalizeText(s)).replace(/\r?\n/g, "<br>");
  const source = (src: string) => escapeHtml(systemLink(new URL(src, options.baseUrl).href));
  const links = new Map(
    emailLinks(blocks).map((url, index) => [url, systemLink(options.track?.(url, index) ?? url)]),
  );
  const unsubscribe = systemLink(options.unsubscribeUrl);
  const preferences = options.preferencesUrl ? systemLink(options.preferencesUrl) : null;
  const table = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';
  const plain: string[] = [];
  const rows = blocks
    .map((b) => {
      const title = "text" in b ? htmlText(b.text) : "";
      const sub = "note" in b ? htmlText(b.note) : "";
      const link = "href" in b && b.href ? links.get(b.href) : undefined;
      const anchor = (content: string, style = "color:inherit;text-decoration:none") =>
        link ? `<a href="${escapeHtml(link)}" style="${style}">${content}</a>` : content;
      const line = [
        "note" in b && b.type === "image" ? personalizeText(b.note) : "",
        "text" in b ? personalizeText(b.text) : "",
        "note" in b && b.type !== "image" ? personalizeText(b.note) : "",
        b.type === "image" && !title ? personalizeText(b.alt) : "",
        link,
      ]
        .filter(Boolean)
        .join("\n");
      if (line) plain.push(line);
      const row = (content: string, style: string) => `<tr><td style="${style}">${content}</td></tr>`;
      const panel = (content: string) =>
        row(
          `<table ${table} style="background-color:#ffefd4"><tr>${content}</tr></table>`,
          "padding:10px 7%;font-size:14px",
        );
      switch (b.type) {
        case "logo":
          if (b.src)
            return row(
              `<img src="${source(b.src)}" alt="${escapeHtml(personalizeText(b.text))}" width="168" style="max-width:70%;height:auto">`,
              "text-align:center;padding:18px 7%",
            );
          return row(
            `<strong style="font:700 27px Georgia,serif;letter-spacing:-1px">${title}</strong>${sub ? ` &nbsp; <span style="border-left:1px solid #b5b9a8;padding-left:10px;font-size:10px;letter-spacing:1.65px">${sub}</span>` : ""}`,
            "background-color:#fffdf8;padding:20px 12px;text-align:center;color:#114231",
          );
        case "image": {
          const url = source(b.src || emailCoverUrl(b.theme));
          const alt = escapeHtml(personalizeText(b.alt));
          if (!title && !sub)
            return row(
              anchor(
                `<img src="${url}" alt="${alt}" width="580" style="display:block;width:100%;height:auto;border:0">`,
              ),
              "padding:0",
            );
          // A cor clara preserva a legibilidade quando o cliente bloqueia imagens.
          const caption = `<span style="font-size:11px;font-weight:bold;letter-spacing:2px">${sub}</span><br><span style="font:bold 34px/1.02 Georgia,serif;letter-spacing:-1.2px">${title}</span>`;
          return `<tr><td background="${url}" bgcolor="#fff2d7" height="225" style="background-size:cover;background-position:center;color:#103b30;vertical-align:top"><div role="img" aria-label="${alt}" style="padding:24px 37% 24px 7%">${anchor(caption, "color:#103b30;text-decoration:none")}</div></td></tr>`;
        }
        case "title":
        case "text":
          return row(
            title,
            `padding:${b.type === "title" ? "24px 7% 0" : "12px 7% 16px"};font-weight:${b.type === "title" ? "700" : "normal"};line-height:${b.type === "title" ? "1.25" : "1.62"};color:${b.color};text-align:${b.align};font-size:${b.size}px`,
          );
        case "button":
          return row(
            anchor(
              title,
              `display:inline-block;background-color:${b.color};border-radius:${b.radius}px;padding:13px 23px;color:${buttonTextColor(b.color)};text-decoration:none;font-weight:bold;font-size:15px`,
            ),
            `padding:16px 7% 24px;text-align:${b.align}`,
          );
        case "space":
          return row("&nbsp;", `height:${b.size}px;font-size:1px;line-height:${b.size}px`);
        case "line":
          return row(
            `<div style="border-top:1px solid ${b.color};font-size:1px;line-height:1px">&nbsp;</div>`,
            "padding:12px 7%",
          );
        case "social":
          return row(
            anchor(title, "color:#225543;text-decoration:underline"),
            "text-align:center;color:#647871;padding:15px;font-size:13px",
          );
        case "couple":
        case "offer":
          return panel(
            `<td width="50%" align="center" style="padding:16px;font-weight:${b.type === "offer" ? "bold" : "normal"}">${title}</td><td width="50%" align="center" style="padding:16px">${sub}</td>`,
          );
        case "product":
          return panel(
            `<td style="width:32%;padding:12px">${anchor(`<img src="${source(b.src || emailCoverUrl("Serra"))}" width="130" style="width:100%;height:auto;display:block;border:0" alt="${escapeHtml(personalizeText(b.alt || b.text))}">`)}</td><td style="padding:12px">${anchor(`<strong>${title}</strong><br>${sub}`, "color:#103b30;text-decoration:none")}</td>`,
          );
      }
    })
    .join("");
  plain.push(
    [options.sender, preferences && "Preferências: " + preferences, "Cancelar inscrição: " + unsubscribe]
      .filter(Boolean)
      .join("\n"),
  );
  const footer = `<tr><td align="center" style="border-top:1px solid #ebeee9;padding:18px;font:12px/1.65 Arial,sans-serif;color:#50635e"><strong>${escapeHtml(options.sender)}</strong><br>${preferences ? `<a href="${escapeHtml(preferences)}" style="color:#50635e">Preferências</a> · ` : ""}<a href="${escapeHtml(unsubscribe)}" style="color:#50635e">Cancelar inscrição</a></td></tr>`;
  const pixel = options.trackingPixel
    ? `<img src="${escapeHtml(systemLink(options.trackingPixel))}" alt="" width="1" height="1" style="border:0">`
    : "";
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background-color:#f4f7f8"><div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${htmlText(options.preheader)}</div><table ${table}><tr><td align="center" style="padding:18px 8px"><table ${table} align="center" style="max-width:580px;table-layout:fixed;background-color:#fff;font-family:Arial,sans-serif;color:#173d34;overflow-wrap:anywhere;word-wrap:break-word">${rows}${footer}</table>${pixel}</td></tr></table></body></html>`;
  return { html, text: plain.join("\n\n") };
}
